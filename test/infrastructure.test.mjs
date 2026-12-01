import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectInfrastructure,infrastructureHeaders,boundedJson,networkContains} from '../lib/infrastructure.mjs';
const resolver={resolveNs:async()=>['ns1.example.com'],resolveMx:async()=>[{exchange:'mail.example.com'}],resolveCname:async()=>['example.cdn.cloudflare.net']};
const resolveAddress=async()=>({address:'8.8.8.8',family:4});
const json=async url=>url.includes('stat.ripe') ? {data:{asns:[15169]}} : {objectClassName:'ip network',startAddress:'8.8.8.0',endAddress:'8.8.8.255',name:'TEST-NETWORK',country:'US'};
test('infrastructure records DNS, public IP, ASN and RDAP without identifying a CDN IP as the origin',async()=>{
  const result=await inspectInfrastructure('example.com',{resolver,resolveAddress,json});
  infrastructureHeaders(result,{'server':'cloudflare','cf-ray':'secret-value'});
  assert.equal(result.items.find(v=>v.key==='ip').value,'8.8.8.8');
  assert.equal(result.items.find(v=>v.key==='asn').value,'AS15169');
  assert.equal(result.items.find(v=>v.key==='cdn').value,'Cloudflare');
  assert.equal(result.items.find(v=>v.key==='origin').status,'未確認');
  assert.equal(result.items.find(v=>v.key==='hosting').status,'未確認');
  assert.equal(result.items.find(v=>v.key==='location').status,'推定');
  assert.ok(!JSON.stringify(result).includes('secret-value'));
});
test('RDAP range must actually contain the selected address, including IPv6',async()=>{
  assert.equal(networkContains({startAddress:'2001:4860::',endAddress:'2001:4860:ffff:ffff:ffff:ffff:ffff:ffff'},'2001:4860:4860::8888'),true);
  assert.equal(networkContains({startAddress:'9.0.0.0',endAddress:'9.255.255.255'},'8.8.8.8'),false);
  const result=await inspectInfrastructure('example.com',{resolver,resolveAddress,json:async()=>({objectClassName:'ip network',startAddress:'9.0.0.0',endAddress:'9.255.255.255',name:'wrong'})});
  assert.equal(result.items.find(v=>v.key==='ipOwner').status,'未確認');
});
test('partial DNS and registry failure yields unknowns, never an invented provider or zero-risk claim',async()=>{
  const fail=async()=>{throw Error('timeout');};
  const result=await inspectInfrastructure('example.com',{resolver:{resolveNs:fail,resolveMx:fail,resolveCname:fail},resolveAddress,json:fail});
  assert.equal(result.items.find(v=>v.key==='ip').status,'確認済み');
  assert.equal(result.items.find(v=>v.key==='mx').status,'未確認');
  assert.ok(result.tasks.some(t=>t.state==='error'));
});
test('private resolutions trigger no registry or DNS lookups',async()=>{
  let called=false;const fail=async()=>{called=true;};
  const result=await inspectInfrastructure('example.com',{resolver:{resolveNs:fail},resolveAddress:async()=>({address:'127.0.0.1'}),json:fail});
  assert.equal(called,false);assert.equal(result.items[0].status,'未確認');
});
test('public metadata requests disallow referrals, bound response sizes, and reject errors',async()=>{
  assert.deepEqual(await boundedJson('https://metadata.example',async(url,options)=>{assert.equal(options.redirect,'error');return Response.json({ok:true});}),{ok:true});
  await assert.rejects(boundedJson('https://metadata.example',async()=>new Response('x'.repeat(262145))));
  await assert.rejects(boundedJson('https://metadata.example',async()=>new Response('',{status:503})));
});
