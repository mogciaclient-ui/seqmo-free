import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { withRequestLimit } from './network-budget.mjs';
import { publicAddress,isPublic } from './target.mjs';

export const inspectionPorts=[21,22,23,445,1433,3306,3389,5432,5900,6379,9200,27017];
export const inspectionPaths=['/.env','/.git/HEAD','/.svn/entries','/backup.zip','/backup.sql','/database.sql','/dump.sql','/config.php.bak','/wp-config.php.bak','/wp-config.php~','/phpinfo.php','/server-status','/wp-admin/','/wp-login.php','/admin/','/administrator/','/phpmyadmin/','/xmlrpc.php','/wp-json/wp/v2/users','/.env.local','/config.yml','/web.config.bak','/vpn/index.html','/remote/login','/dana-na/auth/url_default/welcome.cgi'];
function headRequest(url,address,timeout,signal){
 return new Promise((resolve,reject)=>{
  const req=(url.protocol==='https:'?https:http).request(url,{method:'HEAD',agent:false,lookup:(_host,options,cb)=>options.all?cb(null,[address]):cb(null,address.address,address.family),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout),maxHeaderSize:16384,headers:{'User-Agent':'seQmo/1.0 (authorized configuration inspection)'}},res=>{
   const headers={};for(const name of ['content-type','content-length','etag','last-modified'])if(typeof res.headers[name]==='string')headers[name]=res.headers[name].slice(0,200);
   res.destroy();resolve({status:res.statusCode,headers});
  });req.on('error',reject);req.end();
 });
}
function connectPort(address,port,timeout,signal){
 return new Promise(resolve=>{
  if(signal?.aborted)return resolve('unchecked');
  const socket=net.createConnection({host:address.address,family:address.family,port});
  const finish=status=>{signal?.removeEventListener('abort',abort);socket.destroy();resolve(status);};
  const abort=()=>finish('unchecked');signal?.addEventListener('abort',abort,{once:true});
  socket.setTimeout(timeout,()=>finish('unchecked'));
  socket.once('connect',()=>finish('open'));
  socket.once('error',error=>finish(error.code==='ECONNREFUSED'?'closed':'unchecked'));
 });
}
function allowed(grant,url,now){const issued=grant?.issuedAt ?? grant?.verifiedAt;return grant&&grant.url===url.href&&grant.host===url.hostname&&Number.isFinite(grant.expires)&&grant.expires>now&&Number.isFinite(issued)&&issued<=now&&now-issued<=10*60000&&isPublic(grant.address);}
export async function inspectAdditional(row,{signal,deadline=Date.now()+50000,resolve=publicAddress,limit=withRequestLimit,head=headRequest,connect=connectPort,now=Date.now(),proof,proxy=false}={}){
 const url=new URL(row.url),permission=row.assessment?.inspection,grant=permission?.grant,items=[],issues=[];
 let collectionErrors=0;
 if(!permission?.consented||!allowed(grant,url,now))return {status:'skipped',reason:'permission',items:[{key:'permission',label:'設定ファイル・管理画面の公開チェック',status:'未実施',detail:'対象の管理権限または検査の同意を確認できませんでした。通常の公開情報診断のみを実施しています。'}],issues};
 const method=grant.method || 'dns';
 if(!['dns','declaration'].includes(method)||(permission.authorizationMethod && permission.authorizationMethod!==method))return {status:'skipped',reason:'permission',items:[{key:'permission',label:'設定ファイル・管理画面の公開チェック',status:'未実施',detail:'設定ファイル・管理画面の公開チェックの許可確認方法が一致しません。'}],issues};
 if(method==='declaration'){
  if(permission.authorized!==true||!grant.declaredBy||grant.declaredBy!==row.assessment.actor?.uid)return {status:'skipped',reason:'permission',items:[{key:'permission',label:'設定ファイル・管理画面の公開チェック',status:'未実施',detail:'管理者からの検査許可についての申告を確認できませんでした。'}],issues};
 }else{
  // DNS mode still rechecks proof at execution, including legacy queued scans.
  const resolver=new (await import('node:dns/promises')).Resolver({timeout:1500,tries:1});
  if(!permission.dnsToken)return {status:'skipped',reason:'permission',items:[{key:'permission',label:'設定ファイル・管理画面の公開チェック',status:'未実施',detail:'権限確認の情報がありません。'}],issues};
  let records;try{records=await (proof || (host=>resolver.resolveTxt(`_seqmo-verification.${host}`)))(url.hostname);}catch{records=[];}
  if(!records.some(parts=>parts.join('')===permission.dnsToken))return {status:'skipped',reason:'permission',items:[{key:'permission',label:'設定ファイル・管理画面の公開チェック',status:'未実施',detail:'実行時に管理権限を再確認できませんでした。権限確認をやり直してください。'}],issues};
 }
 const address=await resolve(url.hostname);
 if(address.address!==grant.address||address.family!==grant.family)return {status:'skipped',reason:proxy?'cdn':'address_changed',items:[{key:'address',label:'設定ファイル・管理画面の公開チェック',status:'未実施',detail:'設定ファイル・管理画面の公開チェックの受付時と実行時でDNSの接続先IPが異なったため、検査を見送りました。CDN・共有配信基盤では通常のIP切り替えでも発生します。DNSによる権限確認を行ったという意味ではありません。通常の公開情報診断は実施しています。'}],issues};
 const run=async(method,operation)=>{
  signal?.throwIfAborted();
  if(Date.now()>=deadline||!allowed(grant,url,Date.now()))throw Error('deadline');
  return limit(url,deadline,method,async current=>{
   if(current.address!==grant.address||current.family!==grant.family||!isPublic(current.address))throw Error('address');
   return operation(current,Math.min(1500,deadline-Date.now()));
  },{signal});
 };
 if(permission.dedicated===true&&!proxy){
  for(const port of inspectionPorts){
   let status='unchecked';try{status=await run('TCP_CONNECT',(a,timeout)=>connect(a,port,timeout,signal));}catch{}
   if(status==='unchecked')collectionErrors++;
   items.push({key:`port-${port}`,label:`TCP ${port}`,status:status==='open'?'要確認':status==='closed'?'接続拒否':'未確認',detail:status==='open'?'TCP接続が成立しました。ログイン・データ送信・サービスの特定はしていません。公開の必要性と接続元制限を確認してください。':status==='closed'?'接続先がTCP接続を明示的に拒否しました。':'タイムアウト等で接続可否を確認できませんでした。閉じているとは判定していません。'});
   if(status==='open')issues.push({id:`public-port-${port}`,category:'公開サービス',level:[23,445,1433,3306,3389,5432,5900,6379,9200,27017].includes(port)?'medium':'low',confidence:'確定',title:`TCP ${port}への接続が外部から成立しました`,what:'外部からのTCP接続が成立しました。',impact:'管理用やデータ保管用のサービスの場合、不必要な公開が攻撃の入口になるおそれがあります。認証の有無や実際のサービスは未確認です。',fix:'この入口を外部公開する必要性と、接続元の制限・認証設定を管理者に確認してください。',evidence:`${method==='dns'?'DNS権限確認済み':'管理者からの検査許可についての申告を記録した'}対象ホストでTCP ${port}への接続成立。サービスへのデータ送信・認証試行は未実施。`});
  }
 }else items.push({key:'ports',label:'外部から接続できる入口',status:'対象外',detail:proxy?'CDN・中継サービスの手がかりがあるため、その共有設備のポート検査は実施していません。':'専用サーバーとしての管理権限が確認されていないため、ポート検査は実施していません。共有サーバーは対象外です。'});
 // HEAD only. Never download secrets, database dumps or account lists.
 let baseline;
 try{baseline=await run('HEAD',(a,timeout)=>head(new URL(`/seqmo-missing-${randomBytes(12).toString('hex')}`,url),a,timeout,signal));}catch{}
 for(const path of inspectionPaths){
  let response;try{response=await run('HEAD',(a,timeout)=>head(new URL(path,url),a,timeout,signal));}catch{collectionErrors++;}
  const status=response?.status,missing=status===404||status===410,blocked=status===401||status===403;
  const distinct=baseline&&[404,410].includes(baseline.status);
  const possible=status>=200&&status<300&&distinct;
  const state=missing?'未検出':blocked?'アクセス制限':possible?'要確認':'未確認';
  const detail=missing?'指定場所は見つからないという応答でした。別の場所にあるファイルは未確認です。':blocked?'この場所へのアクセスは拒否されました。保護の範囲全体は未確認です。':possible?'存在しない場所は404/410でしたが、この場所は成功応答でした。本文は取得せず、ファイル・管理画面・利用者情報の実在や内容は未確認です。':status>=300&&status<400?'転送応答でした。認証情報や外部サイトへの転送は追跡していません。':status>=200&&status<300?'成功応答ですが、存在しない場所にも同様に応答する可能性があり公開とは判定できません。':'HEAD応答から存在やアクセス制限を判断できませんでした。';
  items.push({key:path,label:path,status:state,detail});
  if(possible&&(/\/(?:\.env(?:\.local)?|\.git\/HEAD|\.svn\/entries)$/.test(path)||/\.(?:zip|sql|bak)$|~$/.test(path)))issues.push({id:`exposure-${inspectionPaths.indexOf(path)}`,category:'公開ファイル',level:'medium',confidence:'可能性あり',title:'設定やバックアップの場所が成功応答を返しています',what:'内部用ファイルの公開候補があります。',impact:'実際に内部用ファイルが置かれている場合、設定や保存情報が第三者から読まれるおそれがあります。本文は未取得で、公開は未確定です。',fix:'報告した場所が実際のファイルかを管理者が確認し、内部用ファイルを公開領域の外へ移してください。',evidence:`HEAD ${path} → ${status}。存在しない比較用の場所は${baseline.status}。本文のダウンロードは未実施。`});
 }
 const exposures=issues.filter(i=>i.category==='公開ファイル');
 if(exposures.length>1){const combined={...exposures[0],id:'public-files-candidates',evidence:exposures.map(i=>i.evidence).join(' ')};for(let i=issues.length-1;i>=0;i--)if(issues[i].category==='公開ファイル')issues.splice(i,1);issues.push(combined);}
 return {status:collectionErrors?'partial':'completed',permissionMethod:method,items,issues,scope:`${method==='dns'?'DNSによる管理権限確認':'管理者からの検査許可についての申告（DNSによる権限確認は未実施）'}と同意のある単一ホストのみ。ポートはTCP接続だけ、ファイル・管理画面・WordPressの公開APIはHEADだけを確認。ログイン・不正入力・ファイル本文や利用者一覧の取得はしていません。`};
}
