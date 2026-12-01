import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { executeAssessment } from '../lib/assessment-runner.mjs';
import { emptyScanResult, completeReport, LeaseLostError, reportCheckpoint } from '../lib/scan-outcome.mjs';
import { enqueue, updateScan, recoverInterruptedScan, settleScanFailure, claimScan } from '../lib/db.mjs';
import { hearingOnlyResult } from '../lib/assessment.mjs';
import { retryMetadata } from '../lib/scan-retry.mjs';
import { memoryFirestore } from '../test-support/memory-firestore.mjs';
const config={critical:35,high:24,medium:11,low:4,info:0,highScoreCap:59,dangerLevel:4,cautionLevel:3};
const row=()=>({id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',url:'https://example.com/',host:'example.com',companyId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',systemId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',config,state:'running',lease:'owner',leaseUntil:Date.now()+120000,expires:Date.now()+86400000,assessment:{mode:'external',authorized:true,scope:{url:'https://example.com/'},actor:{uid:'staff'},company:{name:'テスト'},system:{name:'システム',purpose:'顧客管理'},companyHearing:{},systemHearing:{}}});
const checkpoint=()=>({...emptyScanResult(),observations:['公開宛先を確認'],issues:[{id:'certificate',category:'通信',level:'high',confidence:'確定',title:'証明書エラー',fix:'証明書を確認',evidence:'検証済みのエラーコード'}],tasks:[{key:'dns',state:'completed'},{key:'transport',state:'running'},{key:'settings',state:'queued'}]});
const saveChanges=()=>{const changes=[];return {changes,update:async change=>{changes.push(structuredClone(change));return true;}};};

test('unexpected scanner error publishes only the last saved checkpoint, without raw error data',async()=>{
 const store=saveChanges();
 const result=await executeAssessment(row(),{...store,scan:async(r,c,progress)=>{await progress(1,1,0,checkpoint());throw Error('secret-token /internal/path');},analyze:async()=>({status:'unavailable'})});
 assert.equal(result.completion.status,'partial');assert.equal(result.completion.reason,'error');assert.equal(result.issues[0].id,'certificate');assert.equal(result.evaluation.technical,'要対応');
 assert.ok(!JSON.stringify(store.changes).includes('secret-token'));assert.ok(store.changes.some(change=>change.checkpoint));assert.equal(store.changes.at(-1).state,'completed');
});
test('hung scanner is bounded and late checkpoints cannot overwrite the completed partial report',async()=>{
 const store=saveChanges();let lateError;
 const result=await executeAssessment(row(),{...store,scanTimeoutMs:5,scan:async(r,c,progress)=>{await progress(1,1,0,checkpoint());await delay(30);try{await progress(3,0,0,emptyScanResult());}catch(error){lateError=error;}return emptyScanResult();},analyze:async()=>({status:'unavailable'})});
 assert.equal(result.completion.reason,'timeout');assert.equal(result.tasks.find(task=>task.key==='transport').state,'timeout');assert.equal(result.tasks.find(task=>task.key==='settings').state,'skipped');const count=store.changes.length;await delay(40);assert.equal(store.changes.length,count);assert.ok(lateError instanceof LeaseLostError);
});
test('AI timeout retains technical findings and an AI adapter cannot mutate the stored score or severity',async()=>{
 const store=saveChanges();
 const result=await executeAssessment(row(),{...store,analysisTimeoutMs:5,scan:async()=>({...checkpoint(),coverage:true}),analyze:async result=>{result.score=0;result.issues[0].level='info';await new Promise(()=>{});}});
 assert.equal(result.score,59);assert.equal(result.issues[0].level,'high');assert.equal(result.analysis.status,'unavailable');assert.equal(result.tasks.find(task=>task.key==='analysis').state,'timeout');assert.equal(result.completion.stage,'analysis');assert.equal(result.completion.status,'partial');
});
test('loss of storage or lease aborts processing instead of writing a fallback over a newer owner',async()=>{
 let analyzed=false;
 await assert.rejects(executeAssessment(row(),{scan:async(r,c,progress)=>{await progress(1,1,0,checkpoint());return checkpoint();},update:async()=>false,analyze:async()=>{analyzed=true;}}),LeaseLostError);assert.equal(analyzed,false);
});
test('checkpoint schema excludes HTML, headers and exception objects',()=>{
 const saved=reportCheckpoint({...checkpoint(),body:'secret',headers:{cookie:'secret'},exception:new Error('secret')});
 assert.equal(saved.body,undefined);assert.equal(saved.headers,undefined);assert.equal(saved.exception,undefined);
});
test('lease recovery publishes the saved result and never overwrites a heartbeat, cancellation or completion',async()=>{
 const current={...row(),leaseUntil:100,checkpoint:checkpoint()};const database=memoryFirestore({[`seqmo_scans/${current.id}`]:current});
 assert.equal(await recoverInterruptedScan(current.id,database,101),true);
 const restored=database.rows.get(`seqmo_scans/${current.id}`);assert.equal(restored.state,'completed');assert.equal(restored.result.completion.reason,'interrupted');assert.equal(restored.result.issues.length,1);assert.equal(restored.checkpoint,undefined);
 for(const state of ['running','cancelled','completed']){
   const fresh={...row(),state,leaseUntil:200,checkpoint:checkpoint()},db=memoryFirestore({[`seqmo_scans/${fresh.id}`]:fresh});
   assert.equal(await recoverInterruptedScan(fresh.id,db,101),false);assert.equal(db.rows.get(`seqmo_scans/${fresh.id}`).state,state);
 }
});
test('worker failure preserves a checkpoint, while a timeout without observations has its own terminal state',async()=>{
 const r=row(),db=memoryFirestore({[`seqmo_scans/${r.id}`]:{...r,checkpoint:checkpoint()}});
 assert.equal(await settleScanFailure(r,{kind:'error'},db),true);assert.equal(db.rows.get(`seqmo_scans/${r.id}`).result.issues.length,1);
 const blank=memoryFirestore({[`seqmo_scans/${r.id}`]:r});await settleScanFailure(r,{kind:'timeout'},blank);assert.equal(blank.rows.get(`seqmo_scans/${r.id}`).state,'timed_out');assert.equal(blank.rows.get(`seqmo_scans/${r.id}`).result,null);
 const blocked=memoryFirestore({[`seqmo_scans/${r.id}`]:{...r,checkpoint:checkpoint()}});await settleScanFailure(r,{kind:'error',blocked:true},blocked);assert.equal(blocked.rows.get(`seqmo_scans/${r.id}`).result,null);
});
test('a stale owner cannot write, and a live checkpoint extends its lease',async()=>{
 const r=row(),db=memoryFirestore({[`seqmo_scans/${r.id}`]:r});
 assert.equal(await updateScan({...r,lease:'old'},{result:null},db),false);
 assert.equal(await updateScan(r,{checkpoint:checkpoint()},db),true);assert.ok(db.rows.get(`seqmo_scans/${r.id}`).leaseUntil>=r.leaseUntil);
 const expired=memoryFirestore({[`seqmo_scans/${r.id}`]:{...r,leaseUntil:1}});assert.equal(await updateScan(r,{state:'completed',result:checkpoint()},expired),false);
});
test('retry requires fresh permission, preserves original answers and rejects completed ordinary jobs',()=>{
 const r={...row(),state:'failed'},input={key:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',authorized:true};
 assert.throws(()=>retryMetadata(r,{...input,authorized:false},{uid:'staff'}),/許可/);
 assert.throws(()=>retryMetadata({...r,state:'completed',result:{}},input,{uid:'staff'}),/失敗/);
 const metadata=retryMetadata(r,input,{uid:'new-staff'},123);assert.equal(metadata.assessment.authorizedAt,123);assert.equal(metadata.assessment.actor.uid,'new-staff');assert.deepEqual(metadata.assessment.systemHearing,r.assessment.systemHearing);assert.equal(r.assessment.actor.uid,'staff');
});
test('double retry creates only one new queue entry and the original report remains unchanged',async()=>{
 const original={...row(),state:'completed',result:completeReport(row(),checkpoint(),{reason:'error'})};
 const db=memoryFirestore({[`seqmo_scans/${original.id}`]:original,[`seqmo_companies/${original.companyId}`]:{id:original.companyId},[`seqmo_systems/${original.systemId}`]:{id:original.systemId,companyId:original.companyId}});
 const metadata=retryMetadata(original,{key:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',authorized:true},{uid:'staff'});
 const invoke=()=>enqueue(original.url,original.host,'test',metadata,db);
 const [a,b]=await Promise.all([invoke(),invoke()]);assert.equal(a.id,b.id);assert.notEqual(a.id,original.id);assert.deepEqual(db.rows.get(`seqmo_scans/${original.id}`),original);
 assert.equal([...db.rows.keys()].filter(key=>key.startsWith('seqmo_scans/')).length,2);
 const claimed=await claimScan(db);assert.equal(claimed.id,a.id);assert.equal(await claimScan(db),null);
});

test('timeout before any observation fails distinctly without manufacturing a complete report',async()=>{
 const store=saveChanges();
 await assert.rejects(executeAssessment(row(),{...store,scanTimeoutMs:5,scan:async()=>new Promise(()=>{}),analyze:async()=>({status:'ready'})}),{name:'ScanTimeoutError'});
 assert.ok(!store.changes.some(change=>change.state === 'completed'));
});
test('interrupted recovery cannot resurrect an expired result or replace a different worker owner',async()=>{
 const r=row();
 const expired=memoryFirestore({[`seqmo_scans/${r.id}`]:{...r,expires:1,leaseUntil:1,checkpoint:checkpoint()}});
 assert.equal(await recoverInterruptedScan(r.id,expired),false);
 const replaced=memoryFirestore({[`seqmo_scans/${r.id}`]:{...r,lease:'replacement',checkpoint:checkpoint()}});
 assert.equal(await settleScanFailure(r,{kind:'error'},replaced),false);
});

test('a process killed during AI work recovers with the correct phase and the saved technical report',async()=>{
 const r={...row(),phase:'analysis',leaseUntil:1,checkpoint:{...checkpoint(),tasks:[{key:'dns',state:'completed'},{key:'analysis',state:'running'}]}};
 const db=memoryFirestore({[`seqmo_scans/${r.id}`]:r});await recoverInterruptedScan(r.id,db);
 const recovered=db.rows.get(`seqmo_scans/${r.id}`);assert.equal(recovered.result.completion.stage,'analysis');assert.equal(recovered.result.tasks.find(task=>task.key==='analysis').state,'interrupted');assert.equal(recovered.result.issues.length,1);
});

test('a hearing-only report remains recoverable when the process dies during AI work',async()=>{
 const r=row();r.assessment.mode='hearing';r.phase='analysis';r.leaseUntil=1;
 r.checkpoint=completeReport(r,{...hearingOnlyResult('外部診断は対象外です。'),tasks:[{key:'technical',state:'not_applicable'},{key:'analysis',state:'running'}]});
 const db=memoryFirestore({[`seqmo_scans/${r.id}`]:r});await recoverInterruptedScan(r.id,db);
 const result=db.rows.get(`seqmo_scans/${r.id}`);assert.equal(result.state,'completed');assert.equal(result.result.score,null);assert.equal(result.result.evaluation.technical,'未確認');assert.equal(result.result.completion.status,'partial');
});
