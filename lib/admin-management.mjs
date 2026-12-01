import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { firestore } from './firebase.mjs';
import { idPattern } from './assessment.mjs';
const day=86400000;
const coll=(db,name)=>db.collection(`seqmo_${name}`);
export function pageRows(rows,{q='',state='',page=1}={},fields=['name','referral']) {
  const term=String(q).normalize('NFKC').toLocaleLowerCase('ja').trim().slice(0,100);
  const filtered=rows.filter(row=>(!state || (state==='active' ? !row.archivedAt : state==='archived' ? !!row.archivedAt : row.state===state || row.status===state)) && (!term || fields.some(key=>String(key.split('.').reduce((value,part)=>value?.[part],row) || '').normalize('NFKC').toLocaleLowerCase('ja').includes(term))));
  const pages=Math.max(1,Math.ceil(filtered.length/25));
  const current=Math.min(pages,Math.max(1,Number.parseInt(page,10)||1));
  return {rows:filtered.slice((current-1)*25,current*25),total:filtered.length,page:current,pages};
}
export async function manageEntity(kind,id,body,actor,db=firestore(),now=Date.now()) {
  if (!['companies','systems'].includes(kind) || !idPattern.test(id || '')) throw Error('対象を確認してください。');
  return db.runTransaction(async tx=>{
    const ref=coll(db,kind).doc(id),row=(await tx.get(ref)).data();
    if (!row || row.deleting) throw Error('対象が見つからないか、削除処理中です。');
    const companyId=kind==='companies' ? id : row.companyId;
    const config=(await tx.get(coll(db,'settings').doc('phase1'))).data() || {};
    if(kind==='systems') {
      const parent=(await tx.get(coll(db,'companies').doc(companyId))).data();
      if(!parent || parent.deleting)throw Error('企業が見つからないか、削除処理中です。');
    }
    let change,action;
    if(body.action==='archive') {
      if(row.archivedAt)return;
      change={archivedAt:now};action='アーカイブ';
      if(kind==='companies' && config.archivedRetentionDays>0)change.deleteAfter=now+config.archivedRetentionDays*day;
    } else if(body.action==='restore') {
      change={archivedAt:FieldValue.delete(),deleteAfter:FieldValue.delete()};action='アーカイブ解除・削除予約取消';
    } else if(body.action==='delete' && kind==='companies') {
      if(body.confirmName!==row.name || !row.archivedAt)throw Error('先にアーカイブし、企業名を正確に入力してください。');
      if(row.deleteAfter)return;
      change={deleteAfter:now+day};action='企業削除予約';
    } else throw Error('操作を確認してください。');
    tx.update(ref,{...change,updatedAt:now});
    tx.create(coll(db,'auditLogs').doc(randomUUID()),{companyId,entityId:id,actor,action,at:now});
  });
}
// A persistent parent marker blocks new children before any data is removed.
// Each pass is bounded and repeatable after worker interruption.
export async function purgeCompany(id,db=firestore(),now=Date.now()) {
  const ref=coll(db,'companies').doc(id);
  const locked=await db.runTransaction(async tx=>{
    const row=(await tx.get(ref)).data();
    if(!row || !row.archivedAt || !(row.deleteAfter<=now))return false;
    tx.update(ref,{deleting:true});return true;
  });
  if(!locked)return false;
  const scans=await coll(db,'scans').where('companyId','==',id).get();
  const consultations=await coll(db,'consultations').where('companyId','==',id).get();
  const scanIds=new Set(scans.docs.map(d=>d.id));
  const consultationIds=new Set(consultations.docs.map(d=>d.id));
  // Legacy delivery records do not carry companyId. Match their source IDs too.
  const deliveries=await coll(db,'deliveries').get();
  const receipts=await coll(db,'receipts').get();
  const cache=await coll(db,'cache').get();
  const related=[...deliveries.docs.filter(d=>d.data().companyId===id || scanIds.has(d.data().body?.scanId) || scanIds.has(d.id.split(':')[0]) || consultationIds.has(d.id)),...receipts.docs.filter(d=>scanIds.has(d.data().scanId) || scanIds.has(d.id.split(':')[0])),...cache.docs.filter(d=>scanIds.has(d.data().id))];
  related.push(...(await coll(db,'systems').where('companyId','==',id).get()).docs);
  related.push(...(await coll(db,'auditLogs').get()).docs.filter(d=>d.data().companyId===id || scanIds.has(d.data().entityId) || consultationIds.has(d.data().entityId)));
  const limits=await coll(db,'limits').get();
  related.push(...limits.docs.filter(d=>[...scanIds].some(scanId=>d.id===`consult-${scanId}` || d.id===`email-${scanId}`)));

  // Keep scans and consultations until the final pass so legacy references remain discoverable.
  const children=[...related,...consultations.docs,...scans.docs];
  for(const child of children.slice(0,200))await db.runTransaction(async tx=>{tx.delete(child.ref);});
  if(children.length>200)return false;
  await db.runTransaction(async tx=>{tx.delete(ref);});
  return true;
}
export async function cleanupCompanies(db=firestore(),now=Date.now()) {
  const due=await coll(db,'companies').where('deleteAfter','<=',now).limit(5).get();
  for(const row of due.docs)await purgeCompany(row.id,db,now);
}
