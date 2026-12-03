import { parse } from 'parse5';

// Only providers with a verified official announcement adapter are queried.
const catalog = {
  lolipop: {name:'ロリポップ！',origin:'https://lolipop.jp',index:'/info/',article:/^\/info\/(news|obsta|mainte)\/\d+\/?$/},
  heteml: {name:'ヘテムル',origin:'https://www.heteml.jp',aliases:['https://heteml.jp'],index:'/info/',article:/^\/info\/detail\/id\/\d+\/?$/},
  muumuu: {name:'ムームードメイン',origin:'https://muumuu-domain.com',index:'/information/news',article:/^\/information\/(news|maintenances)\/\d+\/?$/},
};
const attr=(node,key)=>node.attrs?.find(row=>row.name===key)?.value || '';
const children=node=>node.childNodes || [];
function walk(node,predicate,out=[]) {if(predicate(node))out.push(node);for(const child of children(node))walk(child,predicate,out);return out;}
function text(node) {return ['script','style','nav','header','footer'].includes(node.tagName) ? '' : node.nodeName==='#text' ? node.value : children(node).map(text).join(' ');}
const clean=value=>value.replace(/\s+/g,' ').trim();
const hostMatches=(value,domain)=>value.split(/[、,\s]+/).some(host=>host.toLowerCase()===domain || host.toLowerCase().endsWith('.'+domain));
export function inferProviders(result) {
  const items=result.infrastructure?.items || [], get=key=>items.find(row=>row.key===key && row.status!=='未確認')?.value || '';
  const providers=[];
  if(hostMatches(get('mx'),'lolipop.jp') || hostMatches(get('cname'),'lolipop.jp')) {
    const roles=[];
    if(hostMatches(get('mx'),'lolipop.jp'))roles.push({role:'mail',label:'メール',confidence:'可能性が高い',reason:'公開DNSのメール受信先がロリポップ！のホスト名です。'});
    if(hostMatches(get('cname'),'lolipop.jp'))roles.push({role:'web',label:'Webホスティング',confidence:'可能性が高い',reason:'公開DNSの別名がロリポップ！のホスト名を参照しています。'});
    else if(roles.length && /\bAS7506\b/.test(get('asn')))roles.push({role:'web',label:'Webホスティング',confidence:'可能性あり',reason:'メールの受信先と公開IPの所属ネットワークを合わせた推定です。同じネットワークの別サービスの可能性もあります。'});
    providers.push({key:'lolipop',name:catalog.lolipop.name,roles});
  }
  if(hostMatches(get('ns'),'muumuu-domain.com'))providers.push({key:'muumuu',name:catalog.muumuu.name,roles:[{role:'dns',label:'DNS',confidence:'可能性が高い',reason:'公開DNSのネームサーバーがムームードメインのホスト名です。ドメインの契約先までは確定しません。'}]});
  const hetemlRoles=[];
  if(hostMatches(get('ns'),'heteml.jp'))hetemlRoles.push({role:'dns',label:'DNS',confidence:'可能性が高い',reason:'公開DNSのネームサーバーがヘテムルのホスト名です。'});
  if(hostMatches(get('mx'),'hetemail.jp'))hetemlRoles.push({role:'mail',label:'メール',confidence:'可能性が高い',reason:'公開DNSのメール受信先がhetemail.jpです。'});
  if(/^HETEML(?:-|$)/i.test(get('ipOwner')) || hostMatches(get('ptr'),'heteml.jp'))hetemlRoles.push({role:'web',label:'Webホスティング',confidence:hostMatches(get('ptr'),'heteml.jp')?'可能性が高い':'可能性あり',reason:'IP登録情報または逆引き・正引き照合からの推定です。対象契約と実機構成は未確認です。'});
  if(hetemlRoles.length)providers.push({key:'heteml',name:catalog.heteml.name,roles:hetemlRoles});
  return providers;
}
export function officialAnnouncementUrl(key,value) {
  const provider=catalog[key];if(!provider)return null;
  try {const url=new URL(value,provider.origin);if(provider.aliases?.includes(url.origin))url.hostname=new URL(provider.origin).hostname;return url.origin===provider.origin && !url.username && !url.password && !url.search && !url.hash && (url.pathname.replace(/\/$/,'')===provider.index.replace(/\/$/,'') || provider.article.test(url.pathname)) ? url : null;}catch{return null;}
}
export function decodeOfficialBody(bytes,contentType='') {
  const head=new TextDecoder('latin1').decode(bytes.subarray(0,4096));
  const raw=(contentType.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] || head.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] || 'utf-8').toLowerCase();
  const encodings={'utf-8':'utf-8',utf8:'utf-8','euc-jp':'euc-jp','shift_jis':'shift_jis','shift-jis':'shift_jis',sjis:'shift_jis','windows-31j':'shift_jis'};
  return new TextDecoder(encodings[raw] || 'utf-8').decode(bytes);
}
async function readOfficial(key,value,{request=fetch,signal}={}) {
  let url=officialAnnouncementUrl(key,value);if(!url)throw Error('公式URLの対象外');
  const stop=AbortSignal.timeout(4500), combined=signal ? AbortSignal.any([signal,stop]) : stop;
  for(let redirect=0;redirect<3;redirect++) {
    combined.throwIfAborted();
    const response=await request(url,{redirect:'manual',signal:combined,headers:{Accept:'text/html'}});
    if(response.status>=300 && response.status<400) {await response.body?.cancel();url=officialAnnouncementUrl(key,new URL(response.headers.get('location'),url).href);if(!url)throw Error('公式URL以外への転送');continue;}
    if(!response.ok || !/text\/html/i.test(response.headers.get('content-type') || ''))throw Error('公式情報の取得失敗');
    const reader=response.body.getReader(),chunks=[];let size=0;
    try {while(true){const {value,done}=await reader.read();if(done)break;combined.throwIfAborted();size+=value.byteLength;if(size>768*1024)throw Error('公式ページの上限');chunks.push(value);}return decodeOfficialBody(Buffer.concat(chunks),response.headers.get('content-type') || '');}
    finally{await reader.cancel();}
  }
  throw Error('転送の上限');
}
function dateOf(value) {
  const match=/(20\d{2})[-/年]?(\d{2})[-/月]?(\d{2})/.exec(value);if(!match)return '';
  const date=`${match[1]}-${match[2]}-${match[3]}`;return Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date ? date : '';
}
export function parseAnnouncementIndex(key,html,now=Date.now()) {
  const root=parse(html),seen=new Set(),rows=[];
  for(const link of walk(root,node=>node.tagName==='a')) {
    const url=officialAnnouncementUrl(key,attr(link,'href'));if(!url || !catalog[key].article.test(url.pathname) || seen.has(url.href))continue;
    let container=link;
    for(let depth=0;depth<5 && container;depth++,container=container.parentNode) {
      const dates=walk(container,node=>node.tagName==='time');
      const published=dateOf(dates.map(node=>attr(node,'datetime') || text(node)).join(' ')) || dateOf(text(container));
      if(!published)continue;
      const days=(now-Date.parse(published+'T00:00:00+09:00'))/86400000;
      if(days<0 || days>90)break;
      let title=clean(text(link)).replace(/^20\d{2}[-/]\d{2}[-/]\d{2}\s*/,'').replace(/^インフォメーション\s*/,'');
      if(title.length>5 && title.length<240){rows.push({url:url.href,title,published});seen.add(url.href);}break;
    }
  }
  return rows;
}
function relevance(row,provider,techs) {
  const title=row.title,has=name=>techs.some(tech=>tech.key===name),web=provider.roles.some(role=>role.role==='web');
  if(/キャンペーン|クーポン|出展|取次店規約|Google Workspace|デプロイナウ|AIホームページ/.test(title))return 0;
  if(/プラグイン|WP Rocket|baserCMS/.test(title))return 0;
  if(/Movable Type/i.test(title) && !has('movabletype'))return 0;
  if(/nginx/i.test(title) && !has('nginx'))return 0;
  if(/WordPress|PHP|Apache/i.test(title) && !web)return 0;
  if(/WordPress/i.test(title) && !has('wordpress'))return 0;
  if(/Apache/i.test(title) && !has('apache-http-server'))return 0;
  if(provider.key==='muumuu' && /サーバー|WPホスティング|PHP|WordPress/i.test(title))return 0;
  if(/不正アクセス|漏えい|漏洩/.test(title))return 12;
  if(/メール/.test(title) && provider.roles.some(role=>role.role==='mail'))return 10;
  if(/PHP/.test(title) && has('php'))return 9;
  if(/WordPress/.test(title) && has('wordpress'))return 8;
  if(/DNS|ドメイン|メンテナンス/.test(title))return 5;
  if(/セキュリティ|障害|仕様変更|提供終了|料金|維持調整費/.test(title))return 3;
  return 0;
}
export function parseAnnouncementArticle(html) {
  const root=parse(html);
  const body=walk(root,node=>attr(node,'itemprop')==='articleBody')[0];
  let article=body;
  for(let parent=body?.parentNode,depth=0;parent && depth<4;parent=parent.parentNode,depth++)if(/schema.org\/Article$/.test(attr(parent,'itemtype'))){article=parent;break;}
  article=article || walk(root,node=>attr(node,'class').split(/\s+/).includes('entrybody'))[0] || walk(root,node=>node.tagName==='article')[0] || walk(root,node=>node.tagName==='main')[0];
  if(!article)return null;
  const full=clean(text(article));
  // Include the latest update, which may say an incident has already recovered.
  const excerpt=full.length>1800 ? full.slice(0,1200)+' … '+full.slice(-600) : full;
  return {excerpt,...(/(?:古いバージョンのPHP|サポートが終了しているバージョン)[^。]{0,220}(?:修正|パッチ)[^。]{0,100}適用(?:いたしました|したうえで)/.test(full)?{mitigation:{technologyKey:'php',status:'provider_reports_patch',applicability:'事業者による修正適用の公表です。このサイトでの適用は未確認です。'}}:{}),status:/復旧いたしました|復旧しました|対応完了|メンテナンス.*完了/.test(full) ? '対応・復旧の記載あり' : '個別の対象・現在の状態は公式発表を確認'};
}
function relatedOfficialArticles(key,html) {
  const root=parse(html),links=[];
  for(const node of walk(root,n=>n.tagName==='a')) {
    const title=clean(text(node)),url=officialAnnouncementUrl(key,attr(node,'href'));
    if(url && catalog[key].article.test(url.pathname) && /前回.*PHP|PHP.*脆弱性.*対応/.test(title))links.push({url:url.href,title});
  }
  return links.slice(0,1);
}
export function providerPatchSources(result,key) {
  const providers=result.analysis?.providers || [];
  return (result.analysis?.sources || []).filter(source=>source.kind==='provider_announcement' && source.mitigation?.technologyKey===key && source.mitigation.status==='provider_reports_patch' && providers.some(p=>p.key===source.providerKey && (p.roles || []).some(r=>r.role==='web')) && officialAnnouncementUrl(source.providerKey,source.url));
}
export async function researchProviders(result,{request=fetch,signal,now=Date.now()}={}) {
  const providers=inferProviders(result),checkedAt=new Date(now).toISOString();
  const records=await Promise.all(providers.map(async provider=>{
    const scope=AbortSignal.timeout(11000),stop=signal ? AbortSignal.any([signal,scope]) : scope;
    try {
      const html=await readOfficial(provider.key,catalog[provider.key].origin+catalog[provider.key].index,{request,signal:stop});
      const candidates=parseAnnouncementIndex(provider.key,html,now).map(row=>({...row,relevance:relevance(row,provider,result.techs || [])})).filter(row=>row.relevance>0).sort((a,b)=>(b.relevance-(now-Date.parse(b.published))/604800000)-(a.relevance-(now-Date.parse(a.published))/604800000) || b.published.localeCompare(a.published)).slice(0,['lolipop','heteml'].includes(provider.key)?4:2);
      const selected=candidates.slice(0,['lolipop','heteml'].includes(provider.key)?4:2);
      const loaded=await Promise.allSettled(selected.map(async row=>{
        const body=await readOfficial(provider.key,row.url,{request,signal:stop});const article=parseAnnouncementArticle(body);
        if(!article?.excerpt)throw Error('本文を確認できませんでした。');
        return {...row,...article,...(provider.key==='heteml'?{related:relatedOfficialArticles(provider.key,body)}:{}),status:/障害|メンテナンス|ご利用中のお客様へ/.test(row.title) ? article.status : /対応完了|完了/.test(row.title) ? '対応完了の発表' : '公式発表あり',providerKey:provider.key,providerName:provider.name,applicability:'サービス利用は推定です。対象の契約・サーバー・被害の有無は未確認です。'};
      }));
      const news=loaded.filter(row=>row.status==='fulfilled').map(row=>row.value);
      let incomplete=loaded.some(row=>row.status==='rejected');
      if(provider.key==='heteml' && (result.techs || []).some(t=>t.key==='php') && provider.roles.some(role=>role.role==='web')) {
        const link=news.flatMap(row=>row.related || []).find(row=>!news.some(n=>n.url===row.url));
        if(link)try {
          const body=await readOfficial(provider.key,link.url,{request,signal:stop}),article=parseAnnouncementArticle(body),root=parse(body);
          const container=walk(root,node=>attr(node,'id')==='info')[0];
          const published=container?dateOf(text(container)):'';
          const days=published?(now-Date.parse(published+'T00:00:00+09:00'))/86400000:Infinity;
          if(article?.excerpt && days>=0 && days<=90)news.push({...link,...article,published,providerKey:provider.key,providerName:provider.name,applicability:'サービス利用と当該サイトへの修正適用は未確認です。'});
        }catch{incomplete=true;}
      }
      for(const row of news)delete row.related;
      return {provider:{...provider,lookupStatus:news.length?incomplete?'partial':'checked':candidates.length?'unavailable':'no_recent_match'},news};
    }catch{return {provider:{...provider,lookupStatus:'unavailable'},news:[]};}
  }));
  return {providers:records.map(row=>row.provider),announcements:records.flatMap(row=>row.news),checkedAt};
}
