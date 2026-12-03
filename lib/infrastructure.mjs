import ipaddr from 'ipaddr.js';
import { getDomain } from 'tldts';
import { Resolver } from 'node:dns/promises';
import { publicAddress, isPublic } from './target.mjs';

const item = (key,label,value,status='確認済み',evidence='') => ({key,label,value,status,evidence});
const providers = [ [/cloudflare/i,'Cloudflare'],[/awsdns|amazonaws|aws/i,'AWS'],[/google|googledomains/i,'Google'],[/azure|outlook|microsoft/i,'Microsoft'],[/sakura/i,'さくらインターネット'],[/xserver/i,'エックスサーバー'],[/vercel/i,'Vercel'],[/supabase/i,'Supabase'] ];
const identify = values => [...new Set(providers.filter(([pattern]) => values.some(v => pattern.test(v))).map(([,name]) => name))].join('・');
export function networkContains(network, ip) {
  try {
    const start = ipaddr.process(network.startAddress), end = ipaddr.process(network.endAddress), address = ipaddr.process(ip);
    if (start.kind() !== address.kind() || end.kind() !== address.kind()) return false;
    const number = value => value.toByteArray().reduce((sum,byte) => sum * 256n + BigInt(byte),0n);
    return number(start) <= number(address) && number(address) <= number(end);
  } catch {return false;}
}
export async function boundedJson(url, request = fetch) {
  const response = await request(url,{redirect:'error',signal:AbortSignal.timeout(2500),headers:{Accept:'application/json'}});
  if (!response.ok) throw Error('公開情報を取得できませんでした。');
  const reader = response.body.getReader();
  let text = '', size = 0;
  const decoder = new TextDecoder();
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 256 * 1024) throw Error('公開情報の応答上限');
      text += decoder.decode(value,{stream:true});
    }
    return JSON.parse(text + decoder.decode());
  } finally { await reader.cancel(); }
}
const rdapPaths = new Map([
  ['rdap.arin.net','/registry/ip/'], ['rdap.db.ripe.net','/ip/'], ['rdap.apnic.net','/ip/'],
  ...['jpnic','idnic','krnic','twnic'].map(name=>[`${name}.rdap.apnic.net`,'/ip/']),
]);
function rdapResource(url) {
  const prefix=rdapPaths.get(url.hostname);
  if(url.protocol!=='https:' || url.port || url.username || url.password || url.search || url.hash || !prefix || !url.pathname.startsWith(prefix))throw Error('RDAP referral outside allowed registries');
  const address=ipaddr.process(decodeURIComponent(url.pathname.slice(prefix.length)));
  if(!isPublic(address.toString()))throw Error('RDAP resource is not public');
  return address.toNormalizedString();
}
export async function boundedRdapJson(value, request=fetch) {
  const start=new URL(value),resource=rdapResource(start);
  return boundedJson(start,async (url,options)=>{
    let current=new URL(url);const seen=new Set();
    for(let hop=0;hop<=2;hop++) {
      if(rdapResource(current)!==resource || seen.has(current.href))throw Error('Invalid RDAP referral');
      seen.add(current.href);
      const response=await request(current,{...options,redirect:'manual'});
      if(![301,302,303,307,308].includes(response.status))return response;
      await response.body?.cancel();
      const location=response.headers.get('location');
      if(!location || hop===2)throw Error('RDAP referral limit');
      current=new URL(location,current);
    }
    throw Error('RDAP referral unavailable');
  });
}
export async function inspectInfrastructure(host, { resolver = new Resolver({timeout:1200,tries:1}), resolveAddress = publicAddress, json = boundedJson, rdapJson = json === boundedJson ? boundedRdapJson : json } = {}) {
  const items = [], tasks = [];
  let address;
  try { address = await resolveAddress(host); if (!isPublic(address.address)) throw Error('非公開IP'); }
  catch { return {items:[item('ip','DNSで確認した公開IP','','未確認','名前解決または公開宛先の確認ができませんでした。')],tasks:[{key:'dns',state:'error'}]}; }
  items.push(item('ip','DNSで確認した公開IP',address.address,'確認済み','DNSによる名前解決。CDN・プロキシのIPの場合があります。'));
  const queries = [['ns','DNS管理環境','resolveNs'],['mx','メール環境','resolveMx'],['cname','別名・CDNの手がかり','resolveCname']];
  const domain = getDomain(host, { allowPrivateDomains: true });
  const absent = error => ['ENODATA', 'ENOTFOUND'].includes(error?.code);
  const records = await Promise.all(queries.map(async ([key,label,method]) => {
    let queriedHost = host;
    try {
      let rows;
      try { rows = await resolver[method](host); }
      catch (error) { if (!absent(error)) throw error; rows = []; }
      // NS/MX on a website subdomain are often absent. Query its registration
      // domain separately and retain the scope; a parent MX is not the site's MX.
      if (!rows.length && key !== 'cname' && domain && domain !== host) {
        queriedHost = domain;
        try { rows = await resolver[method](domain); }
        catch (error) { if (!absent(error)) throw error; rows = []; }
      }
      const values = rows.slice(0,12).map(r => typeof r === 'string' ? r : r.exchange);
      tasks.push({key,state:'completed'});
      const scope = queriedHost === host ? '対象ホスト' : '登録ドメイン';
      const evidence = `${scope} ${queriedHost} の公開DNS ${key.toUpperCase()}。${queriedHost !== host ? `${host} にはレコードなし。登録ドメインの情報であり、対象ホスト固有の設定ではありません。` : ''}`;
      return item(key,label,values.length ? values.join('、') : `${key.toUpperCase()}レコードなし`,'確認済み',
        evidence + (values.length ? identify(values) ? `名称からの事業者推定：${identify(values)}。契約先・管理権限は未確認。` : '契約先・管理権限は未確認。' : 'メールやCDNを利用していないと判断したものではありません。'));
    } catch {
      tasks.push({key,state:'error'});
      return item(key,label,'','未確認',`${queriedHost} の公開DNS ${key.toUpperCase()} の取得に失敗しました。時間をおいて再確認してください。`);
    }
  }));
  items.push(...records);
  // Reverse names are used only as provider evidence after forward confirmation.
  // Never connect to a name obtained from PTR, or infer hosting from ASN alone.
  try {
    const names=(await resolver.reverse(address.address)).filter(name=>/^(?:users|ftp)\d+(?:\.(?:vip|phy))?\.heteml\.jp$/i.test(name)).slice(0,4);
    const verified=[];
    for(const name of names) {
      const rows=await resolver[address.family===6?'resolve6':'resolve4'](name);
      if(rows.length && rows.every(isPublic) && rows.some(ip=>ipaddr.process(ip).toNormalizedString()===ipaddr.process(address.address).toNormalizedString()))verified.push(name.toLowerCase());
    }
    if(verified.length) {items.push(item('ptr','公開IPの逆引き・正引き照合',verified.join('、'),'確認済み','公開IPの逆引き名を正引きし、同じ公開IPに戻ることを確認しました。契約先や実機のソフトウェア版を確定する情報ではありません。'));tasks.push({key:'ptr',state:'completed'});}
    else tasks.push({key:'ptr',state:'skipped'});
  } catch {tasks.push({key:'ptr',state:'skipped'});}

  try {
    const data = await json(`https://stat.ripe.net/data/network-info/data.json?resource=${encodeURIComponent(address.address)}`);
    const asns = data?.data?.asns;
    if (!Array.isArray(asns) || !asns.length || asns.some(v => !/^\d+$/.test(String(v)))) throw Error('ASN不明');
    items.push(item('asn','所属ネットワーク（ASN）',asns.slice(0,4).map(v => `AS${v}`).join('、'),'確認済み','RIPEstatの公開経路情報。実際の契約ホスティングとは限りません。'));
    tasks.push({key:'asn',state:'completed'});
  } catch { items.push(item('asn','所属ネットワーク（ASN）','','未確認')); tasks.push({key:'asn',state:'error'}); }
  // Follow only allowlisted registry referrals for this exact public IP.
  const registries = ['https://rdap.arin.net/registry/ip/','https://rdap.db.ripe.net/ip/','https://rdap.apnic.net/ip/'];
  let rdap;
  for(const base of registries) {
    try {
      const value=await rdapJson(base + encodeURIComponent(address.address));
      if(value?.objectClassName === 'ip network' && networkContains(value,address.address) && String(value.name || value.handle || '').trim()) {rdap={value};break;}
    } catch {} // A failed registry can be retried via the other fixed entry points.
  }
  if (rdap) {
    const value = rdap.value;
    items.push(item('ipOwner','IP登録ネットワーク',String(value.name || value.handle || '').slice(0,200),'確認済み','公開IP RDAP。IPの登録名であり、契約サービス・オリジンサーバーを確定する情報ではありません。'));
    if (/^[A-Z]{2}$/.test(value.country || '')) items.push(item('location','IP登録国（所在地の参考）',value.country,'推定','IP RDAPの国情報。サーバー所在地・実際のデータ保管場所は未確認。'));
    tasks.push({key:'rdap',state:'completed'});
  } else { items.push(item('ipOwner','IP登録ネットワーク','','未確認')); tasks.push({key:'rdap',state:'error'}); }
  const reasons={origin:'公開IPが元のサーバーか、中継サーバーかは公開DNSだけでは確定できません。',os:'OSの名前・詳細版は公開応答に明示されていません。Webサーバーの種類からOSを推測していません。',shared:'他の契約者とサーバーを共有しているか、内部の分離設定は外部から確認できません。',hosting:'公開IPの登録先と実際の契約先は一致するとは限りません。契約書や管理画面は診断対象外です。'};
  for (const [key,label] of [['origin','オリジンサーバー'],['os','OS・バージョン'],['shared','共有環境の可能性'],['hosting','契約ホスティングサービス']]) items.push(item(key,label,'','未確認',reasons[key]));
  return {items,tasks};
}
export function infrastructureHeaders(infrastructure, headers) {
  const server = typeof headers?.server === 'string' ? headers.server : '';
  // Keep only an explicit product/version, never raw response headers.
  const match = /\b(Apache|nginx|Microsoft-IIS|LiteSpeed|Caddy)(?:\/([\d.]+))?/i.exec(server);
  infrastructure.items.push(item('webServer','Webサーバー',match ? `${match[1]} ${match[2] || '版は未確認'}` : '',match ? '推定' : '未確認','HTTP Serverヘッダーの明示情報。プロキシの応答の場合があります。'));
  const os = /\((Ubuntu|Debian|FreeBSD|Win32|Win64)(?:[ /]([\d.]+))?\)/i.exec(server);
  if (os) {
    const row = infrastructure.items.find(item => item.key === 'os');
    if (row) Object.assign(row,item('os','OS・バージョン',`${os[1]} ${os[2] || '版は未確認'}`,'推定','HTTP Serverヘッダーに明示。実際の稼働OS・更新状況は未検証。'));
  }
  const cdn = headers?.['cf-ray'] || /cloudflare/i.test(server) ? 'Cloudflare' : headers?.['x-vercel-id'] ? 'Vercel' : headers?.['x-amz-cf-id'] ? 'Amazon CloudFront' : '';
  infrastructure.items.push(item('cdn','CDN・プロキシ',cdn,cdn ? '推定' : '未確認',cdn?'HTTP応答の配信サービスの手がかり。オリジンは未確認。':'公開応答に対応する中継サービスの明示がありません。手がかりがないことは、不使用の証明ではありません。'));
  return infrastructure;
}
