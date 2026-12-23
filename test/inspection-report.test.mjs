import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectAdditional} from '../lib/additional-inspection.mjs';
import {inspectionReport} from '../lib/inspection-report.mjs';
import {scopeReport} from '../lib/scope-report.mjs';
import {customerReportHtml} from '../lib/customer-report.mjs';
import {reportHtml} from '../lib/pdf.mjs';
import {completeReport} from '../lib/scan-outcome.mjs';
import {scopeFixture} from '../test-support/scope-sample.mjs';
function healthy(){
 const scan=scopeFixture();scan.assessment.companyHearing.securityMeasures=['UTM・ファイアウォール'];
 Object.assign(scan.assessment.systemHearing,{manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり',vendorContact:'つく',serverLocation:'レンタルサーバー'});
 return scan;
}
async function inspect(scenario){
 const now=Date.now(),address={address:'8.8.8.8',family:4};
 const row={url:'https://example.com/',assessment:{actor:{uid:'fixture'},inspection:{consented:true,authorized:true,dedicated:scenario==='port',authorizationMethod:'declaration',grant:{url:'https://example.com/',host:'example.com',method:'declaration',declaredBy:'fixture',issuedAt:now,expires:now+600000,...address}}}};
 return inspectAdditional(row,{resolve:async()=>address,limit:async(u,d,m,run)=>run(address),connect:async(a,port)=>port===22?'open':'closed',head:async url=>({status:scenario==='redirects'?302:scenario==='admin'&&url.pathname==='/admin/'?200:scenario==='file'&&url.pathname==='/.env'?200:404,headers:{}})});
}
test('finished inspections with unconfirmed paths or public admin candidates never become an all-clear',async()=>{
 for(const scenario of ['redirects','admin']){
  const inspection=await inspect(scenario);assert.equal(inspection.status,'completed');
  const scan=healthy();scan.result.extendedChecks={inspection};scan.result.issues=inspection.issues;
  const v=scopeReport(scan),item=v.items.find(i=>i.key==='inspection');assert.equal(item.status,'unknown');assert.equal(v.score,92);assert.equal(v.forced,false);
  assert.equal(item.detail,scenario==='admin'?'公開候補あり（要確認）':'公開の有無は未確認');
  assert.equal(completeReport(scan,scan.result).score,92);
  for(const html of [customerReportHtml(scan),reportHtml(scan)])assert.ok(!html.includes('確認した範囲で公開なし'));
 }
});
test('TCP 22 findings remain in technical details without becoming file exposure or forced verdicts',async()=>{
 const inspection=await inspect('port');assert.ok(inspection.issues.some(i=>i.id==='public-port-22'));
 const scan=healthy();scan.result.extendedChecks={inspection};scan.result.issues=inspection.issues;
 const v=scopeReport(scan);assert.equal(v.items.find(i=>i.key==='inspection').status,'good');assert.equal(v.score,97);assert.equal(v.label,'安心');assert.equal(v.forced,false);
 for(const html of [customerReportHtml(scan),reportHtml(scan)])assert.ok(html.includes('TCP 22への接続が外部から成立しました'));
 assert.equal(completeReport(scan,scan.result).score,97);
});
test('HEAD file candidates stay unconfirmed without a forced verdict and retain their evidence',async()=>{
 const inspection=await inspect('file');assert.ok(inspection.issues.some(i=>i.category==='公開ファイル'&&i.confidence==='可能性あり'));
 const scan=healthy();scan.result.extendedChecks={inspection};scan.result.issues=inspection.issues;
 for(const state of ['completed','partial']){
  inspection.status=state;const v=scopeReport(scan);assert.equal(v.items.find(i=>i.key==='inspection').status,'unknown');assert.equal(v.score,92);assert.equal(v.label,'安心');assert.equal(v.forced,false);
  assert.equal(v.items.find(i=>i.key==='inspection').detail,'公開候補あり（要確認）');
  assert.equal(completeReport(scan,scan.result).score,92);
  for(const html of [customerReportHtml(scan),reportHtml(scan)]){assert.ok(html.includes('公開候補あり（要確認）'));assert.ok(html.includes('本文のダウンロードは未実施'));assert.ok(!html.includes('課題あり</strong>・公開あり'));}
 }
});
test('only explicitly confirmed file findings force action, even when candidate or partial results coexist',()=>{
 const scan=healthy();scan.result.extendedChecks={inspection:{status:'partial',items:[{key:'/admin/',status:'要確認'}]}};
 for(const confidence of [undefined,'可能性あり','可能性が高い','未確認','確定','confirmed']){
  scan.result.issues=[{id:'file-fixture',category:'公開ファイル',confidence}];const confirmed=['確定','confirmed'].includes(confidence);const v=scopeReport(scan);
  assert.equal(v.forced,confirmed);assert.equal(v.items.find(i=>i.key==='inspection').status,confirmed?'bad':'unknown');assert.equal(v.score,confirmed?87:92);
 }
});
test('empty or failed inspection data are unknown, while confirmed negative paths are evaluated independently of TCP',()=>{
 for(const inspection of [undefined,{status:'completed'},{status:'completed',items:[]},{status:'skipped',items:[{key:'permission',status:'未実施'}]},{status:'partial',items:[{key:'/.env',status:'未検出'},{key:'/admin/',status:'未確認'}]}])assert.equal(inspectionReport({extendedChecks:{inspection}}).status,'unknown');
 const inspection={status:'partial',items:[{key:'/.env',status:'未検出'},{key:'/admin/',status:'アクセス制限'},{key:'port-22',status:'未確認'}]};
 assert.equal(inspectionReport({extendedChecks:{inspection}}).status,'good');
 assert.equal(inspectionReport({extendedChecks:{inspection}},{external:false}).status,'unknown');
});
