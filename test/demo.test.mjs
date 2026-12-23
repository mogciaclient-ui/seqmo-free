import test from 'node:test';
import assert from 'node:assert/strict';
import { demoPreset,matchesDemo } from '../lib/demo-preset.mjs';
import { getDemoResult,saveDemoResult } from '../lib/demo.mjs';
import { parseCompany,parseSystem,assessmentContext } from '../lib/assessment.mjs';
import { hearingVersion } from '../lib/assessment-schema.mjs';

function scan(){
 const company={...parseCompany(demoPreset.company),id:'company',hearing:demoPreset.company.hearing};
 const system={...parseSystem({...demoPreset.system,hearingVersion}),id:'system',companyId:'company',hearing:demoPreset.system.hearing};
 return {id:'first',url:demoPreset.system.url,state:'completed',assessment:assessmentContext(company,system,{mode:'external',authorized:true},{uid:'private-actor'}),result:{score:90,issues:[]},cancelToken:'private-token',expires:1};
}
test('demo preset matches real assessment context and rejects other targets or answers',()=>{
 assert.equal(matchesDemo(scan()),true);
 for(const change of [s=>s.url='https://other.example/',s=>s.state='running',s=>s.assessment.systemHearing.information=['決済情報'],s=>s.assessment.companyHearing.securityMeasures=['ウイルス対策ソフト']]){
  const s=structuredClone(scan());change(s);assert.equal(matchesDemo(s),false);
 }
});
test('demo keeps first completed snapshot independent of scan expiry and excludes private metadata',async()=>{
 let stored;
 const ref={get:async()=>({data:()=>stored})};
 const db={collection:()=>({doc:()=>ref}),runTransaction:async callback=>callback({get:async()=>({exists:Boolean(stored),data:()=>stored}),set:(_ref,value)=>{stored=value;}})};
 assert.equal(await getDemoResult(db),null);
 const first=scan();assert.equal(await saveDemoResult(first,db),true);
 const second=scan();second.id='second';second.result.score=10;
 assert.equal(await saveDemoResult(second,db),true);
 const saved=await getDemoResult(db);
 assert.equal(saved.id,'first');assert.equal(saved.result.score,90);
 assert.equal(saved.cancelToken,undefined);assert.equal(saved.expires,undefined);assert.equal(saved.assessment.actor,undefined);
 const invalid=scan();invalid.url='https://other.example/';assert.equal(await saveDemoResult(invalid,db),false);
});

test('reset accepts only a newly started scan and cannot be undone by reopening an older result',async()=>{
 let stored={resetAt:2000};
 const ref={get:async()=>({data:()=>stored})};
 const db={collection:()=>({doc:()=>ref}),runTransaction:async callback=>callback({get:async()=>({data:()=>stored}),set:(_ref,value)=>{stored=value;}})};
 assert.equal(await getDemoResult(db),null);
 const old=scan();old.started=1000;
 assert.equal(await saveDemoResult(old,db),false);assert.equal(await getDemoResult(db),null);
 const fresh=scan();fresh.id='new';fresh.started=3000;
 assert.equal(await saveDemoResult(fresh,db),true);assert.equal((await getDemoResult(db)).id,'new');
 assert.equal(await saveDemoResult(old,db),true);assert.equal((await getDemoResult(db)).id,'new');
});

test('demo replay preserves frozen partner rules, score and priority without retaining permission metadata',async()=>{
 const {scopeReport}=await import('../lib/scope-report.mjs');const {reportRules}=await import('../lib/report-rules.mjs');
 let stored;
 const ref={get:async()=>({data:()=>stored})};
 const db={collection:()=>({doc:()=>ref}),runTransaction:async run=>run({get:async()=>({data:()=>stored}),set:(_ref,value)=>{stored=structuredClone(value);}})};
 const first=scan();first.assessment.companyHearingVersion=4;first.assessment.systemHearingVersion=4;
 first.assessment.reportPartner='support-center';first.assessment.reportRulesSnapshot=structuredClone(reportRules('support-center'));
 first.assessment.reportRulesSnapshot.thresholds={safe:95,caution:70};
 first.assessment.inspection={grant:{token:'private-grant'}};first.result.issues=[{id:'legacy-tls',level:'high'}];
 const original=scopeReport(first);assert.equal(original.priority.key,'network');
 assert.equal(await saveDemoResult(first,db),true);const saved=await getDemoResult(db),replay=scopeReport(saved);
 assert.deepEqual(saved.assessment.reportRulesSnapshot,first.assessment.reportRulesSnapshot);assert.equal(saved.assessment.reportPartner,'support-center');assert.equal(saved.assessment.mode,'external');
 assert.equal(replay.score,original.score);assert.equal(replay.label,original.label);assert.equal(replay.priority.key,original.priority.key);assert.deepEqual(replay.actions,original.actions);
 assert.equal(saved.assessment.actor,undefined);assert.equal(saved.assessment.inspection,undefined);assert.equal(saved.cancelToken,undefined);
 first.assessment.reportRulesSnapshot.thresholds.safe=0;assert.equal(saved.assessment.reportRulesSnapshot.thresholds.safe,95);
});

test('older v4 demo snapshots recover frozen rules read-only from the matching original diagnosis',async()=>{
 const {demoSnapshot}=await import('../lib/demo.mjs');const {scopeReport}=await import('../lib/scope-report.mjs');const {reportRules}=await import('../lib/report-rules.mjs');
 const original=scan();original.id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';original.assessment.companyHearingVersion=4;original.assessment.systemHearingVersion=4;
 original.assessment.reportPartner='support-center';original.assessment.reportRulesSnapshot=structuredClone(reportRules('support-center'));original.result.issues=[{id:'legacy-tls',level:'high'}];
 const saved=demoSnapshot(original);delete saved.assessment.reportRulesSnapshot;delete saved.assessment.reportPartner;delete saved.assessment.mode;
 let source=original;
 const database={collection:name=>({doc:id=>({get:async()=>({data:()=>name==='seqmo_demo'?{scan:saved}:source})})})};
 const replay=await getDemoResult(database);assert.equal(scopeReport(replay).priority.key,'network');assert.deepEqual(replay.assessment.reportRulesSnapshot,original.assessment.reportRulesSnapshot);assert.equal(replay.assessment.actor,undefined);assert.equal(replay.cancelToken,undefined);
 assert.equal(saved.assessment.reportRulesSnapshot,undefined,'read-only recovery must not mutate stored data');
 source=undefined;assert.deepEqual(await getDemoResult(database),saved,'expired originals must not invent partner rules');
});
