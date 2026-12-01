import ipaddr from 'ipaddr.js';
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
export async function inspectInfrastructure(host, { resolver = new Resolver({timeout:1200,tries:1}), resolveAddress = publicAddress, json = boundedJson } = {}) {
  const items = [], tasks = [];
  let address;
  try { address = await resolveAddress(host); if (!isPublic(address.address)) throw Error('非公開IP'); }
  catch { return {items:[item('ip','DNSで確認した公開IP','','未確認','名前解決または公開宛先の確認ができませんでした。')],tasks:[{key:'dns',state:'error'}]}; }
  items.push(item('ip','DNSで確認した公開IP',address.address,'確認済み','DNSによる名前解決。CDN・プロキシのIPの場合があります。'));
  const queries = [['ns','DNS管理環境','resolveNs'],['mx','メール環境','resolveMx'],['cname','別名・CDNの手がかり','resolveCname']];
  const records = await Promise.all(queries.map(async ([key,label,method]) => {
    try {
      const rows = await resolver[method](host);
      const values = rows.slice(0,12).map(r => typeof r === 'string' ? r : r.exchange);
      tasks.push({key,state:'completed'});
      return item(key,label,values.join('、'),values.length ? '確認済み' : '未確認',`対象ホストの公開DNS ${key.toUpperCase()}。${identify(values) ? `名称からの事業者推定：${identify(values)}` : '契約先・管理権限は未確認。'}`);
    } catch { tasks.push({key,state:'error'}); return item(key,label,'','未確認','対象ホストのレコードは取得できませんでした。登録ドメイン側の設定は別途確認が必要です。'); }
  }));
  items.push(...records);
  try {
    const data = await json(`https://stat.ripe.net/data/network-info/data.json?resource=${encodeURIComponent(address.address)}`);
    const asns = data?.data?.asns;
    if (!Array.isArray(asns) || !asns.length || asns.some(v => !/^\d+$/.test(String(v)))) throw Error('ASN不明');
    items.push(item('asn','所属ネットワーク（ASN）',asns.slice(0,4).map(v => `AS${v}`).join('、'),'確認済み','RIPEstatの公開経路情報。実際の契約ホスティングとは限りません。'));
    tasks.push({key:'asn',state:'completed'});
  } catch { items.push(item('asn','所属ネットワーク（ASN）','','未確認')); tasks.push({key:'asn',state:'error'}); }
  // RDAP referrals are never followed; query only fixed registry endpoints.
  const registries = ['https://rdap.arin.net/registry/ip/','https://rdap.db.ripe.net/ip/','https://rdap.apnic.net/ip/'];
  const rdaps = await Promise.allSettled(registries.map(base => json(base + encodeURIComponent(address.address))));
  const rdap = rdaps.find(r => r.status === 'fulfilled' && r.value?.objectClassName === 'ip network' && networkContains(r.value,address.address));
  if (rdap) {
    const value = rdap.value;
    items.push(item('ipOwner','IP登録ネットワーク',String(value.name || value.handle || '').slice(0,200),'確認済み','公開IP RDAP。IPの登録名であり、契約サービス・オリジンサーバーを確定する情報ではありません。'));
    if (/^[A-Z]{2}$/.test(value.country || '')) items.push(item('location','IP登録国（所在地の参考）',value.country,'推定','IP RDAPの国情報。サーバー所在地・実際のデータ保管場所は未確認。'));
    tasks.push({key:'rdap',state:'completed'});
  } else { items.push(item('ipOwner','IP登録ネットワーク','','未確認')); tasks.push({key:'rdap',state:'error'}); }
  for (const [key,label] of [['origin','オリジンサーバー'],['os','OS・バージョン'],['shared','共有環境の可能性'],['hosting','契約ホスティングサービス']]) items.push(item(key,label,'','未確認','公開ネットワーク情報だけでは確定できません。'));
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
  infrastructure.items.push(item('cdn','CDN・プロキシ',cdn,cdn ? '推定' : '未確認','HTTP応答の配信サービスの手がかり。オリジンは未確認。'));
  return infrastructure;
}
