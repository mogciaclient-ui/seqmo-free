import { parse } from 'parse5';
import { libraryDeclaration } from './technology.mjs';

// Confirm only jQuery scripts linked by the page, on its own HTTPS origin or
// the fixed Google Hosted Libraries jQuery path. Never follow arbitrary CDNs.
// A file name is a hint; a conflicting explicit banner takes precedence.
export async function jqueryAssetDeclarations(html,page,get,deadline,signal) {
  const scripts=[],root=parse(html);let base=page;
  const all=[];const walk=n=>{all.push(n);for(const c of n.childNodes || [])walk(c);};walk(root);
  const attr=(n,key)=>n.attrs?.find(a=>a.name===key)?.value;
  const baseNode=all.find(n=>n.tagName==='base'&&attr(n,'href'));
  try {if(baseNode)base=new URL(attr(baseNode,'href'),page);}catch{}
  for(const node of all.filter(n=>n.tagName==='script')) {
    const type=attr(node,'type')?.trim().toLowerCase();
    if(type&&!['module','text/javascript','application/javascript'].includes(type))continue;
    try {
      const url=new URL(attr(node,'src'),base);
      const hosted=url.origin==='https://ajax.googleapis.com'&&/^\/ajax\/libs\/jquery\/\d{1,3}\.\d{1,4}\.\d{1,4}\/jquery(?:\.min)?\.js$/.test(url.pathname);
      if(attr(node,'src')&&(url.origin===page.origin||hosted)&&url.protocol==='https:'&&!url.search&&!url.hash&&!url.username&&!url.password&&libraryDeclaration(url)&&!scripts.some(s=>s.href===url.href)&&scripts.length<2)scripts.push(url);
    }catch{}
  }
  const declarations=[];
  for(const url of scripts) {
    signal?.throwIfAborted();if(Date.now()>=deadline)break;
    try {
      const response=await get(url,deadline);
      if(response.status!==200 || !/^(?:application|text)\/(?:x-)?(?:javascript|ecmascript)(?:\s*;|$)/i.test(response.headers['content-type'] || ''))continue;
      const banner=/^\s*(?:\uFEFF)?\/\*[!*]?\s*jQuery(?: JavaScript Library)?\s+v?(\d{1,3}\.\d{1,4}\.\d{1,4})(?=\s|\||\*|$)/i.exec(response.body.slice(0,4096));
      if(!banner)continue;
      declarations.push({key:'jquery',name:'jQuery',category:'JSライブラリ',version:banner[1],referenceVersion:libraryDeclaration(url).version,confidence:'likely',evidence:[`公開HTMLから参照された${url.origin===page.origin?'同一サイト':'Google公式配信'}のスクリプト本文のjQuery宣言を確認（実行は未実施）`]});
    }catch {signal?.throwIfAborted();}
  }
  return declarations;
}

// Read only same-origin Next.js assets actually referenced by the public HTML.
// No guessed paths, redirects, query strings, execution, or source-map requests.
export async function nextAssetVersion(html, page, get, deadline, signal) {
  const candidates = [];
  function walk(node) {
    if (node.tagName === 'script') {
      const attr = name => node.attrs?.find(a => a.name === name)?.value;
      const type = attr('type')?.trim().toLowerCase();
      if (!type || ['module', 'text/javascript', 'application/javascript'].includes(type)) {
        try {
          const url = new URL(attr('src'), page);
          if (attr('src') && url.origin === page.origin && url.protocol === 'https:' &&
              !url.username && !url.password && !url.search && !url.hash &&
              /^\/_next\/static\/[\w./-]+\.js$/.test(url.pathname) &&
              !candidates.some(candidate => candidate.href === url.href) && candidates.length < 3) candidates.push(url);
        } catch {}
      }
    }
    for (const child of node.childNodes || []) walk(child);
  }
  walk(parse(html));
  for (const url of candidates) {
    signal?.throwIfAborted();
    if (Date.now() >= deadline) break;
    try {
      const response = await get(url, deadline);
      if (response.status !== 200 || !/^(?:application|text)\/(?:javascript|ecmascript)(?:\s*;|$)/i.test(response.headers['content-type'] || '')) continue;
      // The shared GET reader caps each response at 192 KiB; bound fixtures too.
      const body = response.body.slice(0, 192 * 1024);
      const match = /\bwindow\.next\s*=\s*\{\s*version\s*:\s*['"](\d{1,3}\.\d{1,4}\.\d{1,4})['"]\s*[,}]/.exec(body);
      if (match) return {key:'nextjs',name:'Next.js',category:'Webフレームワーク',version:match[1],confidence:'likely',evidence:['公開HTMLから参照された同一サイトのNext.jsスクリプトにwindow.next.versionが明記（実行は未実施）']};
    } catch {
      signal?.throwIfAborted();
      // Optional version enrichment must not discard the public-page findings.
    }
  }
  return null;
}
