// Independent CT indexes. Only bounded public certificate metadata is requested.
const limit=512*1024;
const failure=(kind,status)=>Object.assign(new Error(kind),{kind,...(status?{httpStatus:status}:{})});
function reason(error){return error.kind || (['TimeoutError','AbortError'].includes(error.name)?'timeout':'network_error');}
async function json(url,{request,signal,timeout}){
 const response=await request(url,{redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(timeout)]):AbortSignal.timeout(timeout)});
 if(!response.ok)throw failure('http_error',response.status);
 if(Number(response.headers.get('content-length'))>limit)throw failure('response_too_large');
 if(!response.body)throw failure('invalid_response');
 const reader=response.body.getReader(),decoder=new TextDecoder();let text='',size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw failure('response_too_large');text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}
 finally{await reader.cancel().catch(()=>{});}
 let rows;try{rows=JSON.parse(text);}catch{throw failure('invalid_response');}
 if(!Array.isArray(rows)||rows.some(r=>!r||typeof r!=='object'))throw failure('invalid_response');
 return rows;
}
export async function lookupCertificates(domain,{signal,request=fetch}={}){
 const lookups=[];
 for(const source of ['crt.sh','CertSpotter']){
  signal?.throwIfAborted();
  try{
   let rows=[],limited=false;
   if(source==='crt.sh'){
    const url=new URL('https://crt.sh/');url.searchParams.set('q',`%.${domain}`);url.searchParams.set('output','json');
    rows=await json(url,{request,signal,timeout:4500});
    if(rows.some(r=>typeof r.name_value!=='string'))throw failure('invalid_response');
    limited=rows.length>3000;rows=rows.slice(0,3000);
   }else{
    const until=Date.now()+5000;let after;
    for(let page=0;page<2;page++){
     const timeout=until-Date.now();if(timeout<=0)throw failure('timeout');
     const url=new URL('https://api.certspotter.com/v1/issuances');url.searchParams.set('domain',domain);url.searchParams.set('include_subdomains','true');url.searchParams.set('expand','dns_names');if(after)url.searchParams.set('after',after);
     const batch=await json(url,{request,signal,timeout});
     if(batch.some(r=>!Array.isArray(r.dns_names)||r.dns_names.some(name=>typeof name!=='string')))throw failure('invalid_response');
     rows.push(...batch.map(r=>({name_value:r.dns_names.join('\n')})));
     if(!batch.length){limited=false;break;}
     limited=true;
     const last=batch.at(-1).id;if(typeof last!=='string'||!last||last.length>200)break;after=last;
    }
   }
   lookups.push({source,status:'completed'});
   return {rows,source,limited,lookups};
  }catch(error){signal?.throwIfAborted();lookups.push({source,status:'unavailable',reason:reason(error),...(error.httpStatus?{httpStatus:error.httpStatus}:{})});}
 }
 throw Object.assign(new Error('公開証明書の検索結果を取得できませんでした。'),{lookups});
}
