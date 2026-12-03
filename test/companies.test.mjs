import test from 'node:test';
import assert from 'node:assert/strict';
import {saveEntity} from '../lib/companies.mjs';
import {defaultServices} from '../lib/assessment.mjs';
function memoryDatabase() {
  const rows=new Map();
  const ref=(kind,id)=>({path:`${kind}/${id}`,id});
  return {rows,collection:kind=>({doc:id=>ref(kind,id)}),runTransaction:async run=>{
    const changes=[];
    const tx={get:async ref=>({exists:rows.has(ref.path),data:()=>structuredClone(rows.get(ref.path))}),set:(ref,value)=>changes.push([ref.path,value]),create:(ref,value)=>{assert.ok(!rows.has(ref.path));changes.push([ref.path,value]);}};
    const result=await run(tx);
    for(const [path,value] of changes)rows.set(path,structuredClone(value));
    return result;
  }};
}
const actor={uid:'staff',email:'staff@example.com'};
const save=(database,kind,id,input)=>saveEntity(kind,id,input,actor,defaultServices,database);
test('one company stores multiple distinct systems and records original hearing answers on edit',async()=>{
  const db=memoryDatabase();
  const company=await save(db,'companies',null,{name:'テスト企業',respondent:'担当者',hearing:{firewall:'はい'}});
  const input={name:'システムA',purpose:'顧客管理',usageType:'自社開発システム',companyId:company.id,respondent:'回答者',hearing:{backup:'不明'}};
  const a=await save(db,'systems',null,input);
  const b=await save(db,'systems',null,{...input,name:'システムB',hearing:{backup:'はい'}});
  assert.notEqual(a.id,b.id);assert.equal(a.companyId,b.companyId);
  await save(db,'systems',a.id,{...input,hearing:{backup:'いいえ'}});
  assert.equal(db.rows.get(`seqmo_systems/${a.id}`).hearing.backup,'いいえ');
  assert.equal(db.rows.get(`seqmo_systems/${b.id}`).hearing.backup,'はい');
  const log=[...db.rows.values()].find(row=>row.action==='更新');
  assert.equal(log.before.hearing.backup,'不明');assert.equal(log.after.hearing.backup,'いいえ');assert.equal(log.actor.uid,actor.uid);
  assert.equal(log.companyId,company.id);assert.ok(log.after.answeredAt);
});
test('invalid parent or malformed respondent produces no partial registration or audit event',async()=>{
  const db=memoryDatabase();
  const input={name:'A',purpose:'顧客管理',usageType:'自社開発システム',companyId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',respondent:'回答者'};
  await assert.rejects(save(db,'systems',null,input),/企業が見つかりません/);
  await assert.rejects(save(db,'companies',null,{name:'企業',respondent:123}),/回答者/);
  assert.equal(db.rows.size,0);
});
test('system cannot be moved into a different company through an edit',async()=>{
  const db=memoryDatabase();
  const a=await save(db,'companies',null,{name:'A',respondent:'回答者'}),b=await save(db,'companies',null,{name:'B',respondent:'回答者'});
  const input={name:'A',purpose:'顧客管理',usageType:'自社開発システム',companyId:a.id,respondent:'回答者'};
  const system=await save(db,'systems',null,input);
  await assert.rejects(save(db,'systems',system.id,{...input,companyId:b.id}),/所属企業/);
  assert.equal(db.rows.get(`seqmo_systems/${system.id}`).companyId,a.id);
});

test('registration needs no respondent and editing preserves fields removed from the form',async()=>{
 const db=memoryDatabase();
 const company=await save(db,'companies',null,{name:'新規企業'});
 assert.equal(company.respondent,'');
 const original=await save(db,'companies',null,{name:'既存企業',respondent:'以前の回答者',referral:'以前の紹介元',note:'以前の備考'});
 const updated=await save(db,'companies',original.id,{name:'編集後企業',hearingVersion:3,hearing:{securityReview:'定期的に確認'}});
 assert.equal(updated.respondent,original.respondent);assert.equal(updated.referral,original.referral);assert.equal(updated.note,original.note);
 const system=await save(db,'systems',null,{name:'システム',companyId:company.id,url:'https://example.com/',hearingVersion:3});
 assert.equal(system.respondent,'');assert.equal(system.companyId,company.id);
});

test('a system can be registered with URL and purpose without a name',async()=>{
 const db=memoryDatabase(),company=await save(db,'companies',null,{name:'企業'});
 const system=await save(db,'systems',null,{companyId:company.id,url:'https://example.com/',hearingVersion:3,hearing:{systemType:'HP'}});
 assert.equal(system.url,'https://example.com/');assert.equal(system.purpose,'Webサイト');assert.equal(system.name,'example.com');
 const updated=await save(db,'systems',system.id,{companyId:company.id,url:'https://example.org/',hearingVersion:3,hearing:{systemType:'EC'}});
 assert.equal(updated.name,system.name);assert.equal(updated.purpose,'ECサイト');
});

test('current system registration rejects an empty URL before saving anything',async()=>{
 const db=memoryDatabase(),company=await save(db,'companies',null,{name:'企業'});
 const before=structuredClone([...db.rows]);
 await assert.rejects(save(db,'systems',null,{companyId:company.id,hearingVersion:3,hearing:{systemType:'HP'}}),/公開サイトのURL/);
 assert.deepEqual([...db.rows],before);
});

test('free-text industry is stored and copied into the immutable diagnosis context',async()=>{
 const {assessmentContext,parseCompany}=await import('../lib/assessment.mjs');const db=memoryDatabase();const company=await save(db,'companies',null,{name:'食品企業',industry:'  食品製造・卸売  '});assert.equal(company.industry,'食品製造・卸売');assert.equal(db.rows.get(`seqmo_companies/${company.id}`).industry,'食品製造・卸売');const system=await save(db,'systems',null,{companyId:company.id,url:'https://example.com/',hearingVersion:3,hearing:{systemType:'HP'}});const context=assessmentContext(company,system,{mode:'external',authorized:true},actor);assert.equal(context.company.industry,'食品製造・卸売');await save(db,'companies',company.id,{name:'食品企業',industry:'小売業'});assert.equal(context.company.industry,'食品製造・卸売');assert.equal(parseCompany({name:'未入力企業'}).industry,'');assert.throws(()=>parseCompany({name:'企業',industry:'a'.repeat(201)}));
});
