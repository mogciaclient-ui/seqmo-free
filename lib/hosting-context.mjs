import { parse } from 'parse5';
const specificationApi='https://support.heteml.jp/api/v2/help_center/ja/articles/360042135594.json';
const specificationSource='https://support.heteml.jp/hc/ja/articles/360042135594';
const apacheSource='https://httpd.apache.org/';
const text=node=>node.nodeName==='#text'?node.value:(node.childNodes || []).map(text).join(' ');
function nodes(root,predicate){const out=[],queue=[root];while(queue.length){const node=queue.pop();if(predicate(node))out.push(node);queue.push(...(node.childNodes || []));}return out;}
export function parseHetemlSpecification(html) {
 const result={},conflicts=new Set();
 for(const row of nodes(parse(html),node=>node.tagName==='tr')) {
  const cells=(row.childNodes || []).filter(node=>['td','th'].includes(node.tagName)).map(node=>text(node).replace(/\s+/g,' ').trim());
  const family=/^(users|ftp)XXX$/i.exec(cells[0] || '')?.[1]?.toLowerCase(),series=/^Apache\s+(\d+\.\d+)\.xx$/i.exec(cells[1] || '')?.[1];
  if(!family || !series)continue;
  if(result[family] && result[family]!==series)conflicts.add(family);
  result[family]=series;
 }
 for(const family of conflicts)delete result[family];
 return result;
}
export function parseApacheSeries(html) {
 const result={};
 for(const node of nodes(parse(html),n=>/^h[123]$/.test(n.tagName || ''))) {
  const heading=text(node).replace(/\s+/g,' ').trim();
  const current=/^Apache httpd (\d+\.\d+)\.\d+ Released \d{4}-\d{2}-\d{2}\b/.exec(heading);
  const ended=/^Apache httpd (\d+\.\d+) End-of-Life\b/.exec(heading);
  if(current)result[current[1]]='supported';
  if(ended)result[ended[1]]='ended';
 }
 return result;
}
async function readFixed(url,request,signal) {
 const response=await request(url,{redirect:'error',signal,headers:{Accept:url===specificationApi?'application/json':'text/html'}});
 if(!response.ok)throw Error('Official provider reference unavailable');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try {while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>384*1024)throw Error('Official reference size limit');chunks.push(value);}}finally{await reader.cancel();}
 return new TextDecoder().decode(Buffer.concat(chunks));
}
export async function enrichHostingContext(techs,infrastructure,{request=fetch,signal,deadline=Date.now()+3500}={}) {
 const apache=techs.find(t=>t.key==='apache-http-server'&&!t.version);
 const owner=infrastructure.items?.find(i=>i.key==='ipOwner'&&i.status==='確認済み')?.value || '';
 const ptr=infrastructure.items?.find(i=>i.key==='ptr'&&i.status==='確認済み')?.value || '';
 const host=ptr.split('、').find(name=>/^(?:users|ftp)\d+(?:\.(?:vip|phy))?\.heteml\.jp$/.test(name));
 const family=/^(users|ftp)\d+/.exec(host || '')?.[1];
 if(!apache || !/^HETEML(?:-|$)/i.test(owner) || !family || deadline<=Date.now())return techs;
 const stop=AbortSignal.timeout(Math.max(1,Math.min(3500,deadline-Date.now()))),combined=signal?AbortSignal.any([signal,stop]):stop;
 const results=await Promise.allSettled([readFixed(specificationApi,request,combined),readFixed(apacheSource,request,combined)]);
 if(results[0].status!=='fulfilled')return techs;
 try {
  const article=JSON.parse(results[0].value).article;
  if(article?.id!==360042135594 || article.draft===true || typeof article.body!=='string')return techs;
  const series=parseHetemlSpecification(article.body)[family];if(!series)return techs;
  const support=results[1].status==='fulfilled'?parseApacheSeries(results[1].value)[series] || 'unknown':'unknown';
  const context={providerKey:'heteml',providerName:'ヘテムル',serverHost:host,serverFamily:family,versionSeries:series,seriesSupport:support,confidence:'possible',checkedAt:new Date().toISOString(),sources:[{title:'ヘテムル WEBサーバーの公式仕様',url:specificationSource},...(support!=='unknown'?[{title:'Apache HTTP Server 公式の系列情報',url:apacheSource}]:[])],evidence:'公開IPの逆引きと正引きの一致、およびIP登録ネットワークを事業者の公開仕様と照合した推定です。対象サーバーの詳細版・修正適用・契約は未確認です。'};
  return techs.map(t=>t===apache?{...t,providerContext:context}:t);
 }catch{return techs;}
}

// Keep infrastructure and technology views consistent without claiming a contract.
export function hostingInfrastructure(infrastructure,techs) {
 const context=techs.find(t=>t.key==='apache-http-server')?.providerContext;
 if(!context)return infrastructure;
 const items=infrastructure.items.map(item=>item.key==='webServer'?{...item,value:`Apache ${context.versionSeries}系列（事業者の仕様から推定・詳細版は未確認）`,evidence:context.evidence,sources:context.sources}:item);
 items.push({key:'hostingProvider',label:'ホスティング事業者の手がかり',value:context.providerName,status:'推定',evidence:context.evidence,sources:context.sources});
 return {...infrastructure,items};
}
