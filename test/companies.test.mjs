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
test('invalid parent or missing respondent produces no partial registration or audit event',async()=>{
  const db=memoryDatabase();
  const input={name:'A',purpose:'顧客管理',usageType:'自社開発システム',companyId:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',respondent:'回答者'};
  await assert.rejects(save(db,'systems',null,input),/企業が見つかりません/);
  await assert.rejects(save(db,'companies',null,{name:'企業'}),/回答者/);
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
