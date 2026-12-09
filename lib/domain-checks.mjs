import { Resolver } from 'node:dns/promises';
import { getDomain, parse as domainInfo } from 'tldts';
import { isIP } from 'node:net';
import { lookupCertificates } from './certificate-sources.mjs';
import { checkMail } from './mail-checks.mjs';

export function domainFor(host) {
 const parsed=domainInfo(host,{allowPrivateDomains:true});
 return isIP(host.replace(/^\[|\]$/g,''))?null:parsed.isPrivate?host:getDomain(host) || host;
}
const absent=error=>['ENODATA','ENOTFOUND'].includes(error?.code);
async function lookup(run){try{return {status:'fulfilled',value:await run()};}catch(error){return {status:absent(error)?'fulfilled':'rejected',value:[]};}}
const txt=record=>record.status==='fulfilled'?record.value.map(parts=>parts.join('')):[];
export async function inspectMailDomain(host,{get,deadline,signal,resolver=new Resolver({timeout:900,tries:1})}={}) {
 const domain=domainFor(host);if(!domain)return {status:'not_applicable',items:[],issues:[],good:[],observations:[],limitations:[]};
 signal?.throwIfAborted();
 const names=[domain,`_dmarc.${domain}`,domain,`_mta-sts.${domain}`,`_smtp._tls.${domain}`];
 const records=await Promise.all(names.map((name,i)=>lookup(()=>i===2?resolver.resolveMx(name):resolver.resolveTxt(name))));
 signal?.throwIfAborted();
 const [spf,dmarc,mx,sts,rpt]=records,issues=[],good=[],observations=[],limitations=[],items=[];
 const add=(id,category,level,title,impact,fix,evidence,confidence='確定')=>issues.push({id,category:'メール',level,title,what:title,impact,fix,evidence,confidence});
 checkMail({spf,dmarc,mx,caa:{status:'fulfilled',value:[]}}, {add,good,observations,limitations},true);
  for(const [key,label,record,pattern] of [['spf','メールの送信元認証（SPF）',spf,/^v=spf1(?:\s|$)/i],['dmarc','なりすましメールの扱い（DMARC）',dmarc,/^v=DMARC1(?:;|$)/i],['tlsrpt','メール暗号化の障害報告（TLS-RPT）',rpt,/^v=TLSRPTv1\s*;/i]]){
  const found=txt(record).filter(v=>pattern.test(v));
  items.push({key,label,status:record.status!=='fulfilled'?'未確認':found.length===1?'確認済み':found.length>1?'要確認':'未設定',detail:record.status!=='fulfilled'?'DNSの取得を完了できませんでした。':found.length?`${domain} の公開DNSで${found.length}件確認。実際のメール送受信は未検証です。`:`${domain} の公開DNSに設定が見つかりませんでした。未設定だけでは被害やメール利用の有無は判断できません。`});
  if(record.status==='fulfilled'&&!found.length&&['spf','dmarc'].includes(key))add(`mail-${key}-missing`,'メール','low',`${label}の設定が見つかりません`, 'メールを送信していないドメインでも、第三者によるなりすましに利用されるおそれがあります。','DNS管理者に送信サービスの有無を確認してください。送信しない場合は SPF「v=spf1 -all」と DMARC「v=DMARC1; p=reject」を設定し、送信する場合は正規の送信サービスのSPF・DKIMを確認してDMARCを設定してください。',`${domain} の公開DNSに該当レコードなし。送信の有無は未確認。`);
 }
 const stsRecords=txt(sts).filter(v=>/^v=STSv1\s*;/i.test(v));
 let policyUnavailable=false;
 let status=sts.status!=='fulfilled'?'未確認':stsRecords.length?'要確認':'未設定',detail=sts.status!=='fulfilled'?'MTA-STSの公開DNSを取得できませんでした。':`MTA-STSの設定が見つかりませんでした。他の暗号化方式や実際の配送時の暗号化は未確認です。`;
 if(stsRecords.length===1 && /;\s*id=[A-Za-z0-9]{1,32}(?:\s*;|\s*$)/.test(stsRecords[0])&&get){
  try{
   const response=await get(new URL(`https://mta-sts.${domain}/.well-known/mta-sts.txt`),deadline);
   if(response.status!==200||response.truncated||!/^text\/plain(?:;|$)/i.test(response.headers['content-type'] || ''))throw Error('policy');
   const fields=response.body.split(/\r?\n/).filter(v=>v.trim()).map(v=>/^([a-z_]+):\s*(\S.*)$/.exec(v));
   const values=key=>fields.filter(v=>v?.[1]===key).map(v=>v[2].trim());
   const mode=values('mode'),age=values('max_age'),mxPatterns=values('mx');
   if(fields.some(v=>!v)||values('version').length!==1||values('version')[0]!=='STSv1'||mode.length!==1||!['enforce','testing','none'].includes(mode[0])||age.length!==1||!/^\d{1,10}$/.test(age[0])||Number(age[0])>31557600||mode[0]!=='none'&&!mxPatterns.length||mxPatterns.some(v=>! /^(?:\*\.)?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(v)))throw Error('policy');
   status='確認済み';detail=`MTA-STSポリシーのモードは ${mode[0]}、有効期間は ${Number(age[0])}秒です。${mode[0]==='enforce'&&Number(age[0])>0?'対応する送信サーバーに暗号化を要求する方針です。':'暗号化を強制する有効な方針ではありません。'}実際の配送通信は未検証です。`;
  }catch(error){policyUnavailable=error.message!=='policy';detail='MTA-STSのDNS設定はありますが、HTTPSのポリシーを取得または検証できませんでした。暗号化を強制できているとは判定していません。';}
 }else if(stsRecords.length)detail='MTA-STSのDNS設定が複数あるか、形式を確認できませんでした。';
 items.push({key:'mta-sts',label:'メールサーバー間の暗号化方針（MTA-STS）',status,detail});
 return {domain,status:records.some(r=>r.status==='rejected')||policyUnavailable?'partial':'completed',items,issues,good,observations,limitations};
}

export function certificateNames(rows,domain,max=12){
 const names=new Set();
 for(const row of Array.isArray(rows)?rows.slice(0,3000):[])for(const raw of String(row.name_value || '').split('\n')){
  const name=raw.trim().toLowerCase();
  if(name.length<=253&&name.endsWith(`.${domain}`)&&name.split('.').every(v=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(v)))names.add(name);
 }
 return [...names].sort().slice(0,max);
}
export async function inspectDomainAssets(host,{signal,resolver=new Resolver({timeout:900,tries:1}),certificates=(domain,signal)=>lookupCertificates(domain,{signal})}={}){
 const domain=domainFor(host);if(!domain)return {status:'not_applicable',items:[]};
 let names=[],status='completed',source,lookups=[],limited=false;
 try{
  const result=await certificates(domain,signal);
  names=certificateNames(Array.isArray(result)?result:result.rows,domain);
  if(!Array.isArray(result)){source=result.source;lookups=result.lookups || [];limited=Boolean(result.limited);}
 }catch(error){signal?.throwIfAborted();status='partial';lookups=error.lookups || [];}
 const items=status==='partial'?[{key:'certificates',label:'公開証明書の記録',status:'未確認',detail:'公開証明書の一覧を取得できませんでした。対象ホストのDNSだけを確認し、他のサブドメインがないとは判定していません。'}]:[{key:'certificates',label:'公開証明書の記録',status:'確認済み',detail:`${source || '公開証明書の検索結果'}から${names.length}個のサブドメイン候補を抽出しました。${limited?'検索の取得上限があるため、残りの記録は未取得です。':''}記録のない資産やワイルドカード配下を網羅するものではありません。`}];
 for(const name of [...new Set([host,...names])].slice(0,13)){
  signal?.throwIfAborted();
  const [cname,ipv4,ipv6]=await Promise.all([lookup(()=>resolver.resolveCname(name)),lookup(()=>resolver.resolve4(name)),lookup(()=>resolver.resolve6(name))]);
  const addresses=[...ipv4.value,...ipv6.value],target=cname.value[0];
  let rowStatus=addresses.length?'確認済み':ipv4.status==='fulfilled'&&ipv6.status==='fulfilled'?'要確認':'未確認';
  let detail=addresses.length?'公開DNSの宛先を確認しました。稼働・用途・放置の有無は未確認です。':'証明書の記録は現在のサイトの存在を示すものではありません。DNSで現在の宛先を確認できませんでした。';
  if(target){
   const [a,aaaa]=await Promise.all([lookup(()=>resolver.resolve4(target)),lookup(()=>resolver.resolve6(target))]);
   if(a.status==='fulfilled'&&aaaa.status==='fulfilled'&&!a.value.length&&!aaaa.value.length){rowStatus='要確認';detail='別名参照（CNAME）の参照先の宛先が見つかりません。解約・移行後の設定が残っていないか確認してください。第三者が取得できるとは判定していません。';}
   else if(a.status==='rejected'||aaaa.status==='rejected'){rowStatus='未確認';detail='CNAME参照先の名前解決を完了できませんでした。解約済みとは判定していません。';}
  }
  if(rowStatus==='未確認')status='partial';
  items.push({key:name,label:name,status:rowStatus,detail,...(target?{cname:target}:{}),addresses:addresses.slice(0,4)});
 }
 return {domain,status,items,...(source?{source}:{}),lookups,scope:'公開証明書の検索結果（CertSpotterは有効な証明書・最大2ページ）から最大12個のサブドメイン候補を抽出し、公開DNSのみ照合しました。候補へのWeb接続やポート検査はしていません。全資産の網羅や未使用・乗っ取り可能性の判定ではありません。'};
}
