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
  assert.equal(result.items.find(v=>v.key==='mx'),undefined);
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

test('missing subdomain records are successful absence checks; NS fallback retains domain scope without MX queries',async()=>{
  const calls=[],missing=()=>{throw Object.assign(Error('no records'),{code:'ENODATA'});};
  const resolver={
    resolveNs:async host=>{calls.push(['ns',host]);return host==='example.com' ? ['ns1.example.net'] : missing();},
    resolveMx:async host=>{calls.push(['mx',host]);return host==='example.com' ? [{exchange:'mail.example.net'}] : missing();},
    resolveCname:async host=>{calls.push(['cname',host]);return missing();},
  };
  const result=await inspectInfrastructure('www.example.com',{resolver,resolveAddress,json});
  assert.equal(result.items.find(r=>r.key==='ns').value,'ns1.example.net');
  assert.match(result.items.find(r=>r.key==='ns').evidence,/登録ドメイン example.com/);
  assert.match(result.items.find(r=>r.key==='ns').evidence,/対象ホスト固有の設定ではありません/);assert.ok(!calls.some(([key])=>key==='mx'));
  assert.equal(result.items.find(r=>r.key==='cname').value,'CNAMEレコードなし');
  assert.equal(result.tasks.filter(r=>r.state==='error').length,0);
  assert.ok(!calls.some(([key,host])=>key==='cname' && host==='example.com'));
});
test('empty domain DNS and NXDOMAIN are recorded as absence, while timeouts remain failures',async()=>{
  const missing=async()=>{throw Object.assign(Error('absent'),{code:'ENOTFOUND'});};
  const resolver={resolveNs:missing,resolveMx:async()=>[],resolveCname:async()=>{throw Object.assign(Error('timeout'),{code:'ETIMEOUT'});}};
  const result=await inspectInfrastructure('example.com',{resolver,resolveAddress,json});
  assert.equal(result.items.find(r=>r.key==='ns').value,'NSレコードなし');
  assert.equal(result.items.find(r=>r.key==='mx'),undefined);
  assert.equal(result.tasks.find(r=>r.key==='mx'),undefined);
  assert.equal(result.tasks.find(r=>r.key==='cname').state,'error');
});
test('a timeout on the target host is not hidden by querying the parent domain',async()=>{
  const calls=[],resolver=Object.fromEntries(['resolveNs','resolveMx','resolveCname'].map(method=>[method,async host=>{calls.push(host);throw Object.assign(Error('timeout'),{code:'ETIMEOUT'});} ]));
  const result=await inspectInfrastructure('www.example.co.jp',{resolver,resolveAddress,json});
  assert.deepEqual(calls,['www.example.co.jp','www.example.co.jp']);
  assert.equal(result.tasks.filter(r=>r.state==='error').length,2);
});

test('official RDAP referrals reach JPNIC for the same IP and share one timeout',async()=>{
 const {boundedRdapJson}=await import('../lib/infrastructure.mjs');const calls=[],signals=[];
 const data={objectClassName:'ip network',startAddress:'157.7.188.0',endAddress:'157.7.189.255',name:'HETEML-JP'};
 const actual=await boundedRdapJson('https://rdap.arin.net/registry/ip/157.7.189.114',async(url,options)=>{
  calls.push(url.href);signals.push(options.signal);assert.equal(options.redirect,'manual');
  if(url.hostname==='rdap.arin.net')return new Response(null,{status:303,headers:{location:'https://rdap.apnic.net/ip/157.7.189.114'}});
  if(url.hostname==='rdap.apnic.net')return new Response(null,{status:301,headers:{location:'https://jpnic.rdap.apnic.net/ip/157.7.189.114'}});
  return Response.json(data);
 });
 assert.deepEqual(actual,data);assert.equal(calls.length,3);assert.ok(signals.every(signal=>signal===signals[0]));
});
test('RDAP refuses untrusted hosts, private or changed resources, credentials, query strings and loops',async()=>{
 const {boundedRdapJson}=await import('../lib/infrastructure.mjs');
 for(const location of ['https://internal.example/ip/8.8.8.8','https://rdap.apnic.net.evil.example/ip/8.8.8.8','http://rdap.apnic.net/ip/8.8.8.8','https://user:secret@rdap.apnic.net/ip/8.8.8.8','https://rdap.apnic.net:444/ip/8.8.8.8','https://rdap.apnic.net/ip/127.0.0.1','https://rdap.apnic.net/ip/9.9.9.9','https://rdap.apnic.net/ip/8.8.8.8?token=x','https://rdap.apnic.net/ip/8.8.8.8#x','https://rdap.arin.net/registry/ip/8.8.8.8']) {
  let calls=0;await assert.rejects(boundedRdapJson('https://rdap.arin.net/registry/ip/8.8.8.8',async()=>{calls++;return new Response(null,{status:302,headers:{location}});}));assert.equal(calls,1,location);
 }
});
test('RDAP redirect depth and response-size limits still apply to registry referrals',async()=>{
 const {boundedRdapJson}=await import('../lib/infrastructure.mjs');let calls=0;
 const hosts=['rdap.db.ripe.net','rdap.apnic.net','jpnic.rdap.apnic.net'];
 await assert.rejects(boundedRdapJson('https://rdap.arin.net/registry/ip/8.8.8.8',async()=>new Response(null,{status:302,headers:{location:`https://${hosts[calls++]}/ip/8.8.8.8`}})));assert.equal(calls,3);
 await assert.rejects(boundedRdapJson('https://rdap.apnic.net/ip/8.8.8.8',async()=>new Response('x'.repeat(262145))));
});
test('infrastructure accepts the final authoritative network and falls back after failed registries',async()=>{
 const calls=[];const result=await inspectInfrastructure('example.com',{resolver,resolveAddress,json,rdapJson:async url=>{calls.push(url);if(calls.length===1)throw Error('timeout');return {objectClassName:'ip network',startAddress:'8.8.8.0',endAddress:'8.8.8.255',name:'NETWORK'};}});
 assert.equal(calls.length,2);assert.equal(result.items.find(i=>i.key==='ipOwner').value,'NETWORK');assert.equal(result.tasks.find(t=>t.key==='rdap').state,'completed');
});
test('provider PTR evidence requires forward-confirmation and never uses an untrusted suffix',async()=>{
 for(const [name,forward,expected] of [['users289.vip.heteml.jp',['8.8.8.8'],true],['users289.vip.heteml.jp',['9.9.9.9'],false],['users289.vip.heteml.jp.evil.example',['8.8.8.8'],false],['users289.vip.heteml.jp',['8.8.8.8','127.0.0.1'],false]]){
  let lookups=0;const r=await inspectInfrastructure('example.com',{resolver:{...resolver,reverse:async()=>[name],resolve4:async()=>{lookups++;return forward;}},resolveAddress,json});assert.equal(Boolean(r.items.find(i=>i.key==='ptr')),expected);if(name.endsWith('evil.example'))assert.equal(lookups,0);
 }
});
