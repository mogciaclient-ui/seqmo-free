import test from 'node:test';
import assert from 'node:assert/strict';
import { pageRows,manageEntity,purgeCompany,cleanupCompanies } from '../lib/admin-management.mjs';
import { enqueue } from '../lib/db.mjs';
import { saveEntity } from '../lib/companies.mjs';
import { memoryFirestore } from '../test-support/memory-firestore.mjs';
const company='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',system='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',scan='cccccccc-cccc-4ccc-8ccc-cccccccccccc',id=`${scan}:${system}`,actor={uid:'staff'};
const seed=()=>({[`seqmo_companies/${company}`]:{id:company,name:'企業Ａ',updatedAt:1},[`seqmo_systems/${system}`]:{id:system,companyId:company},[`seqmo_scans/${scan}`]:{id:scan,companyId:company},[`seqmo_consultations/${id}`]:{id,companyId:company,scan,kind:'review',company:'企業Ａ',channel:'メール'},[`seqmo_deliveries/${id}`]:{id,kind:'consult',body:{scanId:scan},state:'pending',attempts:0,nextConsultAt:1,deleteAt:new Date(9999999999999)}});
test('search includes old records beyond 200, normalizes full width, filters and paginates deterministically',()=>{
 const rows=Array.from({length:260},(_,i)=>({name:`企業${i}`,referral:i===259?'ＡＢＣ':'',archivedAt:i<30?1:undefined}));
 assert.equal(pageRows(rows,{q:'abc'}).rows[0].name,'企業259');
 assert.equal(pageRows(rows,{state:'archived',page:2}).rows.length,5);
 assert.equal(pageRows(rows,{state:'active',page:999}).page,10);
 assert.equal(pageRows(rows,{q:'存在しない',page:-1}).page,1);
});
test('archive defaults to keeping data and retention applies only to future archives; restore cancels deletion',async()=>{
 const db=memoryFirestore(seed());await manageEntity('companies',company,{action:'archive'},actor,db,100);
 assert.equal(db.rows.get(`seqmo_companies/${company}`).deleteAfter,undefined);
 db.rows.set('seqmo_settings/phase1',{archivedRetentionDays:30});
 await manageEntity('companies',company,{action:'archive'},actor,db,200);
 assert.equal(db.rows.get(`seqmo_companies/${company}`).deleteAfter,undefined);
 await manageEntity('companies',company,{action:'restore'},actor,db,300);
 await manageEntity('companies',company,{action:'archive'},actor,db,400);
 assert.equal(db.rows.get(`seqmo_companies/${company}`).deleteAfter,400+30*86400000);
 await manageEntity('companies',company,{action:'restore'},actor,db,500);
 assert.equal(db.rows.get(`seqmo_companies/${company}`).deleteAfter,undefined);
});
test('deletion needs archive and exact name, provides 24 hours and deletes snapshots, notifications and legacy pointers',async()=>{
 const db=memoryFirestore({...seed(),'seqmo_companies/other':{id:'other',name:'保持'},'seqmo_cache/x':{id:scan},'seqmo_receipts/x':{scanId:scan}});
 await assert.rejects(manageEntity('companies',company,{action:'delete',confirmName:'企業Ａ'},actor,db,100));
 await manageEntity('companies',company,{action:'archive'},actor,db,100);
 await assert.rejects(manageEntity('companies',company,{action:'delete',confirmName:'誤り'},actor,db,100));
 await manageEntity('companies',company,{action:'delete',confirmName:'企業Ａ'},actor,db,100);
 assert.equal(await purgeCompany(company,db,101),false);
 await cleanupCompanies(db,100+86400000);
 assert.deepEqual([...db.rows.keys()],['seqmo_companies/other']);
});
test('purge is bounded, survives restart, and refuses edits, restore and new diagnoses after deletion starts',async()=>{
 const rows=seed();rows[`seqmo_companies/${company}`].archivedAt=1;rows[`seqmo_companies/${company}`].deleteAfter=2;
 for(let i=0;i<230;i++)rows[`seqmo_auditLogs/${i}`]={companyId:company,before:{hearing:{secret:'回答'}}};
 const db=memoryFirestore(rows);assert.equal(await purgeCompany(company,db,3),false);
 await assert.rejects(manageEntity('companies',company,{action:'restore'},actor,db,4),/削除処理中/);
 await assert.rejects(saveEntity('companies',company,{name:'X',respondent:'担当'},actor,undefined,db),/削除処理中/);
 assert.equal((await enqueue('','test','test',{companyId:company,systemId:system},db)).status,409);
 assert.equal(await purgeCompany(company,db,4),true);assert.equal(db.rows.size,0);
});
test('archived retention flags survive hearing edits',async()=>{
 const rows=seed();rows[`seqmo_companies/${company}`].archivedAt=1;rows[`seqmo_companies/${company}`].deleteAfter=999;
 const db=memoryFirestore(rows);
 await saveEntity('companies',company,{name:'企業Ａ',respondent:'担当者',hearing:{firewall:'はい'}},actor,undefined,db);
 assert.equal(db.rows.get(`seqmo_companies/${company}`).deleteAfter,999);assert.equal(db.rows.get(`seqmo_companies/${company}`).archivedAt,1);
});
