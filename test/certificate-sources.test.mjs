import test from 'node:test';import assert from 'node:assert/strict';
import {lookupCertificates} from '../lib/certificate-sources.mjs';
import {inspectDomainAssets} from '../lib/domain-checks.mjs';
test('unavailable crt.sh switches to an independent CT index, expands DNS names and paginates',async()=>{
 const calls=[];
 const data=await lookupCertificates('example.com',{request:async url=>{
  calls.push(url.href);if(url.hostname==='crt.sh')throw Object.assign(Error('slow'),{name:'TimeoutError'});
  assert.equal(url.searchParams.get('domain'),'example.com');assert.equal(url.searchParams.get('expand'),'dns_names');
  return Response.json(url.searchParams.has('after')?[]:[{id:'first',dns_names:['www.example.com','mail.example.com','external.example.net']}]);
 }});
 assert.equal(data.source,'CertSpotter');assert.equal(data.limited,false);assert.equal(calls.length,3);assert.equal(data.lookups[0].reason,'timeout');
 const result=await inspectDomainAssets('www.example.com',{certificates:async()=>data,resolver:{resolveCname:async()=>[],resolve4:async()=>['8.8.8.8'],resolve6:async()=>[]}});
 assert.equal(result.status,'completed');assert.equal(result.source,'CertSpotter');assert.ok(result.items.some(i=>i.key==='mail.example.com'));assert.ok(!result.items.some(i=>i.key==='external.example.net'));
});
test('primary success avoids the fallback, including a verified empty result',async()=>{
 for(const rows of [[],[{name_value:'www.example.com'}]]){let calls=0;const result=await lookupCertificates('example.com',{request:async()=>{calls++;return Response.json(rows);}});assert.equal(calls,1);assert.equal(result.source,'crt.sh');assert.deepEqual(result.rows,rows);}
});
test('invalid success pages, HTTP failures and invalid fallback schema cannot become a clean empty inventory',async()=>{
 for(const primary of [()=>new Response('<html>upstream error</html>'),()=>new Response('failure',{status:503}),()=>Response.json({error:'invalid'})]){
  await assert.rejects(lookupCertificates('example.com',{request:async url=>url.hostname==='crt.sh'?primary():Response.json([{not_dns_names:[]}])}),error=>error.lookups.length===2&&error.lookups.every(v=>v.status==='unavailable'));
 }
});
test('oversized primary responses fall back and outer cancellation never triggers another provider',async()=>{
 const data=await lookupCertificates('example.com',{request:async url=>url.hostname==='crt.sh'?new Response('x'.repeat(512*1024+1)):Response.json([])});assert.equal(data.source,'CertSpotter');assert.equal(data.lookups[0].reason,'response_too_large');
 const controller=new AbortController();let calls=0;
 await assert.rejects(lookupCertificates('example.com',{signal:controller.signal,request:async()=>{calls++;controller.abort();throw Error('cancelled');}}));assert.equal(calls,1);
});
test('fallback pagination is bounded and the retained metadata identifies its lookup limit',async()=>{
 let calls=0;const data=await lookupCertificates('example.com',{request:async url=>{calls++;return url.hostname==='crt.sh'?new Response('',{status:503}):Response.json([{id:String(calls),dns_names:['www.example.com']}]);}});
 assert.equal(calls,3);assert.equal(data.limited,true);
});
