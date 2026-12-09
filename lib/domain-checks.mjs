import { Resolver } from 'node:dns/promises';
import { getDomain, parse as domainInfo } from 'tldts';
import { isIP } from 'node:net';
import { lookupCertificates } from './certificate-sources.mjs';

export function domainFor(host) {
 const parsed=domainInfo(host,{allowPrivateDomains:true});
 return isIP(host.replace(/^\[|\]$/g,''))?null:parsed.isPrivate?host:getDomain(host) || host;
}
const absent=error=>['ENODATA','ENOTFOUND'].includes(error?.code);
async function lookup(run){try{return {status:'fulfilled',value:await run()};}catch(error){return {status:absent(error)?'fulfilled':'rejected',value:[]};}}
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
