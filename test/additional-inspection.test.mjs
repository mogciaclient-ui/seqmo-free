import test from 'node:test';import assert from 'node:assert/strict';
import {inspectAdditional,inspectionPaths,inspectionPorts} from '../lib/additional-inspection.mjs';
import {createInspectionPermission,verifyInspectionPermission,createDeclaredInspectionPermission} from '../lib/inspection-permission.mjs';
import {customerReportHtml} from '../lib/customer-report.mjs';
import {reportCheckpoint} from '../lib/scan-outcome.mjs';
const address={address:'8.8.8.8',family:4};
function row(){const now=Date.now();return {url:'https://example.com/',assessment:{inspection:{consented:true,dedicated:false,dnsToken:'public-proof',grant:{url:'https://example.com/',host:'example.com',...address,verifiedAt:now,expires:now+600000}}}};}
function deps(changes={}){return {resolve:async()=>address,proof:async()=>[['public-proof']],limit:async(url,deadline,method,run)=>run(address,100),head:async()=>({status:404,headers:{}}),connect:async()=>{throw Error('must not connect on shared host');},...changes};}
test('extra inspection never contacts a target without consent, fresh exact-host permission and a fresh DNS proof',async()=>{
 for(const mutate of [r=>r.assessment.inspection.consented=false,r=>r.assessment.inspection.grant.expires=1,r=>r.assessment.inspection.grant.host='other.example',r=>r.assessment.inspection.grant.address='127.0.0.1']){
  let calls=0;const r=row();mutate(r);const output=await inspectAdditional(r,deps({resolve:async()=>{calls++;return address;}}));assert.equal(output.status,'skipped');assert.equal(calls,0);
 }
 let calls=0;const output=await inspectAdditional(row(),deps({proof:async()=>[],resolve:async()=>{calls++;return address;}}));assert.equal(output.status,'skipped');assert.equal(calls,0);
});
test('DNS changes before execution and rebinding between requests cannot direct probes elsewhere',async()=>{
 let calls=0;const changed=await inspectAdditional(row(),deps({resolve:async()=>({address:'1.1.1.1',family:4}),head:async()=>{calls++;}}));assert.equal(changed.status,'skipped');assert.equal(calls,0);
 const rebinding=await inspectAdditional(row(),deps({limit:async(u,d,m,run)=>run({address:'127.0.0.1',family:4},100),head:async()=>{calls++;}}));assert.equal(calls,0);assert.equal(rebinding.status,'partial');
});
test('shared hosts skip ports, HEAD does not follow redirects or interpret generic HTTP 200 as leaked files',async()=>{
 const visited=[];const result=await inspectAdditional(row(),deps({head:async url=>{visited.push(url.href);return {status:200,headers:{},body:'private body must never be stored'};}}));
 assert.equal(result.status,'completed');
 assert.equal(visited.length,inspectionPaths.length+1);assert.ok(visited.every(v=>v.startsWith('https://example.com/')));assert.equal(result.issues.length,0);assert.equal(result.items.find(v=>v.key==='/.env').status,'未確認');assert.ok(!JSON.stringify(result).includes('private body'));
 const redirect=await inspectAdditional(row(),deps({head:async()=>({status:302,headers:{location:'http://127.0.0.1/private'}})}));assert.equal(redirect.issues.length,0);
});
test('definite TCP acceptance, refusal and timeout are distinct; file success remains only a candidate',async()=>{
 const r=row();r.assessment.inspection.dedicated=true;
 const result=await inspectAdditional(r,deps({connect:async(a,p)=>p===3389?'open':p===22?'closed':'unchecked',head:async u=>({status:u.pathname==='/.env'?200:404,headers:{}})}));
 assert.equal(result.items.find(v=>v.key==='port-3389').status,'要確認');assert.equal(result.items.find(v=>v.key==='port-22').status,'接続拒否');assert.equal(result.items.find(v=>v.key==='port-21').status,'未確認');
 assert.ok(result.issues.some(v=>v.id==='public-port-3389'));assert.ok(result.issues.some(v=>v.confidence==='可能性あり'));assert.equal(result.items.length,inspectionPorts.length+inspectionPaths.length);
});
test('known CDN proxies skip TCP checks even when dedicated-server consent was selected',async()=>{
 const r=row();r.assessment.inspection.dedicated=true;let connects=0;
 const result=await inspectAdditional(r,deps({proxy:true,connect:async()=>{connects++;return 'open';}}));assert.equal(connects,0);assert.match(result.items[0].detail,/CDN/);
});
test('domain proof capabilities are hashed, expire, bind URL exactly and require real matching DNS TXT records',async()=>{
 const rows=new Map(),db={collection:()=>({doc:id=>({set:async value=>rows.set(id,value),get:async()=>({data:()=>rows.get(id)}),update:async change=>rows.set(id,{...rows.get(id),...change})})})};
 const challenge=await createInspectionPermission('https://example.com/',{database:db,now:1000});
 assert.ok(!JSON.stringify([...rows.values()]).includes(challenge.secret));
 const options={database:db,now:1100,resolve:async()=>address,resolver:{resolveTxt:async()=>[[challenge.recordValue]]}};
 const grant=await verifyInspectionPermission(challenge,'https://example.com/',options);assert.equal(grant.address,address.address);
 await assert.rejects(verifyInspectionPermission({...challenge,secret:'a'.repeat(64)},'https://example.com/',options));
 await assert.rejects(verifyInspectionPermission(challenge,'https://other.example/',options));
 await assert.rejects(verifyInspectionPermission(challenge,'https://example.com/',{...options,now:challenge.expires+1}));
 await assert.rejects(verifyInspectionPermission(challenge,'https://example.com/',{...options,resolver:{resolveTxt:async()=>[['wrong']]}}));
});
test('raw public-check results survive checkpoints but are not rendered in customer Web or PDF',()=>{
 const result={score:90,issues:[],good:[],extendedChecks:{assets:{items:[{label:'<script>bad</script>',status:'要確認',detail:'<img src=x>',cname:'<iframe>',addresses:['<b>']}],scope:'公開DNS'}}};
 assert.deepEqual(reportCheckpoint(result).extendedChecks,result.extendedChecks);
 for(const print of [false,true]){const html=customerReportHtml({url:'https://example.com/',result},{print});assert.ok(!html.includes('公開情報と公開チェックの確認結果'));assert.ok(!html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>bad'))}
});

test('declared permission requires explicit consent and records an operator declaration, never DNS verification',async()=>{
 const actor={uid:'anonymous:operator'},options={resolve:async()=>address};
 for(const input of [{authorized:false,consented:true},{authorized:true,consented:false},{}])await assert.rejects(createDeclaredInspectionPermission('https://example.com/',input,actor,options));
 await assert.rejects(createDeclaredInspectionPermission('https://example.com/',{authorized:true,consented:true},{},options));
 await assert.rejects(createDeclaredInspectionPermission('http://127.0.0.1/',{authorized:true,consented:true},actor,options));
 const grant=await createDeclaredInspectionPermission('https://example.com/',{authorized:true,consented:true},actor,options);
 assert.equal(grant.method,'declaration');assert.equal(grant.verifiedAt,undefined);assert.equal(grant.dnsToken,undefined);assert.equal(grant.declaredBy,actor.uid);
 const r={url:grant.url,assessment:{actor,inspection:{authorizationMethod:'declaration',authorized:true,consented:true,grant}}};let proofCalls=0;
 const result=await inspectAdditional(r,deps({proof:async()=>{proofCalls++;throw Error('Must not query TXT');}}));
 assert.equal(proofCalls,0);assert.equal(result.status,'completed');assert.equal(result.permissionMethod,'declaration');assert.match(result.scope,/申告/);assert.match(result.scope,/DNSによる権限確認は未実施/);
});
test('declared scans keep exact target, expiry, IP pinning and operator binding',async()=>{
 const actor={uid:'anonymous:operator'},grant=await createDeclaredInspectionPermission('https://example.com/',{authorized:true,consented:true},actor,{resolve:async()=>address});
 const base={url:grant.url,assessment:{actor,inspection:{authorizationMethod:'declaration',authorized:true,consented:true,grant}}};
 for(const mutate of [r=>r.assessment.actor.uid='other',r=>r.assessment.inspection.authorized=false,r=>r.assessment.inspection.consented=false,r=>r.assessment.inspection.grant.expires=1,r=>r.assessment.inspection.grant.host='other.example',r=>r.assessment.inspection.authorizationMethod='dns']){
  const r=structuredClone(base);mutate(r);let calls=0;const result=await inspectAdditional(r,deps({head:async()=>{calls++;}}));assert.equal(result.status,'skipped');assert.equal(calls,0);
 }
 const changed=await inspectAdditional(base,deps({resolve:async()=>({address:'1.1.1.1',family:4})}));assert.equal(changed.status,'skipped');
});
test('declared TCP findings never claim technical DNS ownership verification',async()=>{
 const actor={uid:'anonymous:operator'},grant=await createDeclaredInspectionPermission('https://example.com/',{authorized:true,consented:true},actor,{resolve:async()=>address});
 const r={url:grant.url,assessment:{actor,inspection:{authorizationMethod:'declaration',authorized:true,consented:true,dedicated:true,grant}}};
 const result=await inspectAdditional(r,deps({connect:async()=> 'open'}));assert.ok(result.issues.length);assert.ok(result.issues.every(i=>!i.evidence.includes('DNS権限確認済み')));assert.ok(result.issues.every(i=>i.evidence.includes('申告')));
});

test('IP rotation after declared permission explains CDN limits without claiming DNS verification',async()=>{
 const actor={uid:'anonymous:operator'},grant=await createDeclaredInspectionPermission('https://example.com/',{authorized:true,consented:true},actor,{resolve:async()=>address});
 const target={url:grant.url,assessment:{actor,inspection:{authorizationMethod:'declaration',authorized:true,consented:true,grant}}};let requests=0;
 const output=await inspectAdditional(target,deps({resolve:async()=>({address:'1.1.1.1',family:4}),head:async()=>{requests++;}}));
 assert.equal(output.status,'skipped');assert.equal(requests,0);assert.match(output.items[0].detail,/CDN・共有配信基盤/);assert.match(output.items[0].detail,/DNSによる権限確認を行ったという意味ではありません/);
});

test('customer Web and PDF omit the public-check log entirely without changing saved data',()=>{
 const result={score:90,coverage:true,issues:[],good:[],extendedChecks:{inspection:{items:[
  {key:'unknown',label:'HIDDEN_INCONCLUSIVE_PATH',status:'未確認',detail:'HIDDEN_INCONCLUSIVE_DETAIL'},
  {key:'finding',label:'VISIBLE_EXPOSURE',status:'要確認',detail:'成功応答があり、管理者による確認が必要です。'},
  {key:'skipped',label:'VISIBLE_SKIP',status:'未実施',detail:'VISIBLE_SKIP_REASON'},
  {key:'excluded',label:'HIDDEN_NOT_APPLICABLE',status:'対象外',detail:'HIDDEN_NOT_APPLICABLE_REASON'},
  {key:'missing',label:'VISIBLE_NOT_FOUND',status:'未検出',detail:'404応答でした。'},
 ]}}};const before=structuredClone(result);
 for(const print of [false,true]){
  const html=customerReportHtml({url:'https://example.com',result},{print});
  for(const hidden of ['HIDDEN_INCONCLUSIVE_PATH','HIDDEN_INCONCLUSIVE_DETAIL','VISIBLE_SKIP','VISIBLE_SKIP_REASON','HIDDEN_NOT_APPLICABLE','HIDDEN_NOT_APPLICABLE_REASON'])assert.ok(!html.includes(hidden));
  for(const hidden of ['VISIBLE_EXPOSURE','VISIBLE_NOT_FOUND','設定ファイル・管理画面の公開チェック'])assert.ok(!html.includes(hidden));
 }
 assert.deepEqual(result,before);
 const onlyUnknown={...result,extendedChecks:{inspection:{items:result.extendedChecks.inspection.items.filter(item=>['未確認','未実施','対象外'].includes(item.status))}}};
 assert.ok(!customerReportHtml({result:onlyUnknown}).includes('公開情報と公開チェックの確認結果'));
});
