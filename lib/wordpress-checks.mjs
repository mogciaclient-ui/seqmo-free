import { parse } from 'parse5';
export function wordpressAssets(html,base){
 const pending=[parse(html || '')],found=new Map();
 while(pending.length){const node=pending.pop();pending.push(...(node.childNodes || []));
  if(!['script','link'].includes(node.tagName))continue;
  const raw=node.attrs?.find(a=>a.name===(node.tagName==='script'?'src':'href'))?.value;
  try{
   const url=new URL(raw,base);if(url.hostname!==base.hostname)continue;
   const match=/\/wp-content\/(plugins|themes)\/([a-z0-9][a-z0-9-]{0,99})\//i.exec(url.pathname),version=url.searchParams.get('ver');
   if(match&&/^\d+(?:\.\d+){1,3}$/.test(version || ''))found.set(`${match[1]}:${match[2]}`,{type:match[1],slug:match[2].toLowerCase(),version});
  }catch{}
 }
 return [...found.values()].slice(0,8);
}
export function olderVersion(observed,latest){
 if(![observed,latest].every(v=>/^\d+(?:\.\d+){1,3}$/.test(v)))return null;
 const a=observed.split('.').map(Number),b=latest.split('.').map(Number);
 for(let i=0;i<Math.max(a.length,b.length);i++){if((a[i]||0)!==(b[i]||0))return (a[i]||0)<(b[i]||0);}
 return false;
}
async function official(asset,signal){
 const url=new URL(`https://api.wordpress.org/${asset.type}/info/1.2/`);
 url.searchParams.set('action',asset.type==='plugins'?'plugin_information':'theme_information');url.searchParams.set('request[slug]',asset.slug);
 for(const field of ['sections','versions','screenshots','ratings','reviews','banners','icons'])url.searchParams.set(`request[fields][${field}]`,'0');
 const response=await fetch(url,{redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(2500)]):AbortSignal.timeout(2500)});
 if(!response.ok)throw Error('official');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>256*1024)throw Error('large');chunks.push(value);}}finally{await reader.cancel();}
 return JSON.parse(Buffer.concat(chunks).toString());
}
export async function inspectWordpressAssets(html,base,{signal,lookup=official}={}){
 const assets=wordpressAssets(html,base),items=[];
 for(const asset of assets){
  signal?.throwIfAborted();
  let latest;try{const data=await lookup(asset,signal);if(data.slug===asset.slug&&typeof data.version==='string')latest=data.version;}catch{}
  const older=olderVersion(asset.version,latest || '');
  items.push({key:`${asset.type}-${asset.slug}`,label:`WordPress ${asset.type==='plugins'?'プラグイン':'テーマ'}：${asset.slug}`,status:older===null?'未確認':older?'要確認':'参考情報',detail:older===null?'公式配布元の版を取得または比較できませんでした。有料・独自の部品や非公開の版は確認できません。':`公開素材のURLには ${asset.version}、公式配布元には ${latest} の表記があります。${older?'公式配布元に新しい版があります。':'公開素材の表記は公式の最新より古くありません。'}URLのverはキャッシュ用の値の場合もあるため、実際のインストール版と更新状況を管理画面で確認してください。`,source:`https://wordpress.org/${asset.type}/${asset.slug}/`});
 }
 return {status:items.some(i=>i.status==='未確認')?'partial':assets.length?'completed':'not_applicable',items,scope:'公開ページの同じホストの素材URLから分かる最大8部品を公式配布元と照合。版の手がかりの比較であり、実際のインストール版や脆弱性の確定ではありません。検出されない部品を未使用とは判定しません。'};
}
