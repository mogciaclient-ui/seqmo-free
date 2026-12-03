import test from 'node:test';import assert from 'node:assert/strict';
import {parseHetemlSpecification,parseApacheSeries,enrichHostingContext} from '../lib/hosting-context.mjs';
import {technologySupportCheck} from '../lib/technology.mjs';import {advisorySources} from '../lib/analysis-sources.mjs';
const spec='<table><tr><td>usersXXX</td><td>Apache 2.4.xx</td></tr><tr><td>ftpXXX</td><td>Apache 2.2.xx</td></tr></table>';
const apache='<h1>Apache httpd 2.4.71 Released 2026-11-11</h1><h1>Apache httpd 2.2 End-of-Life</h1>';
const techs=()=>[{key:'apache-http-server',name:'Apache HTTP Server',category:'Webサーバー',evidence:['ServerヘッダーにApache']}];
const infrastructure=()=>({items:[{key:'ipOwner',value:'HETEML-JP',status:'確認済み'},{key:'ptr',value:'users289.vip.heteml.jp',status:'確認済み'}]});
const request=async(url,options)=>{assert.equal(options.redirect,'error');return String(url).includes('support.heteml.jp')?Response.json({article:{id:360042135594,body:spec}}):new Response(apache);};
test('official server families and current/EOL branches stay distinct',()=>{
 assert.deepEqual(parseHetemlSpecification(spec),{ftp:'2.2',users:'2.4'});assert.deepEqual(parseApacheSeries(apache),{'2.2':'ended','2.4':'supported'});
 assert.equal(parseHetemlSpecification(spec+'<table><tr><td>usersXXX</td><td>Apache 2.2.xx</td></tr></table>').users,undefined);
 assert.deepEqual(parseApacheSeries('<p>Apache httpd 2.4.71 is mentioned incidentally</p>'),{});
});
test('provider specification adds a reference, never an observed version, lifecycle verdict or CVE match',async()=>{
 const original=techs(),before=structuredClone(original),rows=await enrichHostingContext(original,infrastructure(),{request});const value=rows[0];
 assert.equal(value.version,undefined);assert.equal(value.eol,undefined);assert.equal(value.providerContext.versionSeries,'2.4');assert.equal(value.providerContext.seriesSupport,'supported');assert.equal(technologySupportCheck(value).status,'partial');assert.deepEqual(original,before);
 let called=false;const advisories=await advisorySources(rows,async()=>{called=true;});assert.equal(called,false);assert.deepEqual(advisories.advisories,[]);
});
test('hosting inference needs both verified provider PTR and IP registration, and never replaces observed versions',async()=>{
 for(const data of [{items:[]},{items:[{key:'ipOwner',value:'HETEML-JP',status:'確認済み'}]},{items:[{key:'ptr',value:'users289.vip.heteml.jp',status:'確認済み'}]},{items:[{key:'ptr',value:'users289.vip.heteml.jp.evil.example',status:'確認済み'},{key:'ipOwner',value:'HETEML-JP',status:'確認済み'}]}]){let called=false;const original=techs();assert.equal(await enrichHostingContext(original,data,{request:async()=>{called=true;}}),original);assert.equal(called,false);}
 const observed=[{...techs()[0],version:'2.4.64'}];assert.equal(await enrichHostingContext(observed,infrastructure(),{request:async()=>{throw Error('should not fetch');}}),observed);
});
test('failed or mismatched official documents do not invent a supported series',async()=>{
 const original=techs();assert.equal(await enrichHostingContext(original,infrastructure(),{request:async()=>new Response('',{status:403})}),original);
 assert.equal(await enrichHostingContext(original,infrastructure(),{request:async()=>Response.json({article:{id:123,body:spec}})}),original);
 const rows=await enrichHostingContext(original,infrastructure(),{request:async url=>String(url).includes('support.heteml.jp')?Response.json({article:{id:360042135594,body:spec}}):new Response('',{status:503})});assert.equal(rows[0].providerContext.seriesSupport,'unknown');
 const data=infrastructure();data.items[1].value='ftp123.heteml.jp';const ftp=await enrichHostingContext(original,data,{request});assert.equal(ftp[0].providerContext.versionSeries,'2.2');assert.equal(ftp[0].providerContext.seriesSupport,'ended');assert.equal(ftp[0].eol,undefined);
});

test('infrastructure displays the same provider reference without replacing unknown contract facts',async()=>{
 const {hostingInfrastructure}=await import('../lib/hosting-context.mjs');const data=infrastructure();data.items.push({key:'hosting',status:'未確認',value:''},{key:'webServer',status:'推定',value:'Apache 版は未確認'});const tech=await enrichHostingContext(techs(),data,{request}),before=structuredClone(data),updated=hostingInfrastructure(data,tech);assert.ok(updated.items.find(i=>i.key==='webServer').value.includes('2.4'));assert.equal(updated.items.find(i=>i.key==='hosting').status,'未確認');assert.equal(updated.items.find(i=>i.key==='hostingProvider').value,'ヘテムル');assert.deepEqual(data,before);
});
