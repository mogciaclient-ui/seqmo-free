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
