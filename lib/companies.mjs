import { randomUUID } from 'node:crypto';
import { firestore } from './firebase.mjs';
import { idPattern, parseCompany, parseSystem, parseAnswers, hearingQuestions, hearingVersion, parseHearingOther, defaultServices } from './assessment.mjs';
const collection = name => firestore().collection(`seqmo_${name}`);
const validId = id => { if (!idPattern.test(id || '')) throw Error('対象IDを確認してください。'); return id; };
export const listCompanies = async () => (await collection('companies').orderBy('updatedAt','desc').get()).docs.map(d => d.data());
export const getCompany = async id => (await collection('companies').doc(validId(id)).get()).data() || null;
export const getSystem = async id => (await collection('systems').doc(validId(id)).get()).data() || null;
export async function companyDetails(id) {
  const company = await getCompany(id);
  if (!company) return null;
  const [systems,scans,logs] = await Promise.all([
    collection('systems').where('companyId','==',id).get(),
    collection('scans').where('companyId','==',id).get(),
    collection('auditLogs').where('companyId','==',id).get(),
  ]);
  return { company,systems:systems.docs.map(d => d.data()),scans:scans.docs.map(d => d.data()).filter(r => r.expires > Date.now()).sort((a,b) => b.started-a.started),logs:logs.docs.map(d => ({...d.data(),id:d.id})).sort((a,b) => b.at-a.at).slice(0,100) };
}
export async function saveEntity(kind, id, input, actor, services = defaultServices, database = firestore()) {
  const collection = name => database.collection(`seqmo_${name}`);
  const company = kind === 'companies';
  const fields = company ? parseCompany(input) : parseSystem(input);
  if (input.hearingVersion !== undefined && input.hearingVersion !== hearingVersion && input.hearingVersion !== 2 && input.hearingVersion !== 3) throw Error('質問票の版を確認してください。');
  const version = input.hearingVersion || 2;
  const questions = hearingQuestions(company,version).map(q => q.key === 'services' ? {...q,options:services} : q);
  const hearing = parseAnswers(input.hearing || {}, questions);
  const hearingOther = parseHearingOther(input.hearingOther, hearing, questions);
  const respondent = typeof input.respondent === 'string' && input.respondent.trim().length <= 100 ? input.respondent.trim() : '';
  if (input.respondent !== undefined && (typeof input.respondent !== 'string' || input.respondent.trim().length > 100)) throw Error('回答者名は100文字以内で入力してください。');
  const parent = company ? null : validId(input.companyId);
  const ref = collection(kind).doc(id ? validId(id) : randomUUID());
  return database.runTransaction(async tx => {
    const previous = (await tx.get(ref)).data();
    if (id && !previous) throw Error('対象が見つかりません。');
    if (previous?.deleting) throw Error('削除処理中のため編集できません。');
    if (!company) { const owner=(await tx.get(collection('companies').doc(parent))).data(); if (!owner || owner.deleting || owner.archivedAt) throw Error('企業が見つかりません。またはアーカイブされています。'); }
    if (previous && !company && previous.companyId !== parent) throw Error('所属企業は変更できません。');
    // Removed form fields must not erase values in existing records.
    for (const key of company ? ['referral','note'] : ['note']) if (!Object.hasOwn(input,key) && previous?.[key] !== undefined) fields[key]=previous[key];
    if (!company && !Object.hasOwn(input,'name') && previous?.name) fields.name=previous.name;
    const savedRespondent=Object.hasOwn(input,'respondent') ? respondent : previous?.respondent || '';
    const now = Date.now();
    const next = {...(previous?.archivedAt ? {archivedAt:previous.archivedAt} : {}),...(previous?.deleteAfter ? {deleteAfter:previous.deleteAfter} : {}),id:ref.id,...fields,...(!company ? {companyId:parent} : {}),hearing,hearingVersion:version,hearingOther,respondent:savedRespondent,answeredAt:now,updatedAt:now,createdAt:previous?.createdAt || now,actor};
    tx.set(ref,next);
    tx.create(collection('auditLogs').doc(randomUUID()),{companyId:company ? ref.id : parent,entityId:ref.id,kind,at:now,actor,action:previous ? '更新' : '登録',before:previous || null,after:next});
    return next;
  });
}
export async function auditEvent(companyId, entityId, actor, action, details = {}) {
  await firestore().runTransaction(async tx=>{
    if(idPattern.test(companyId || '')) {const owner=(await tx.get(collection('companies').doc(companyId))).data();if(!owner || owner.deleting)return;}
    tx.create(collection('auditLogs').doc(randomUUID()),{companyId,entityId,actor,action,at:Date.now(),...details});
  });
}
export async function addStaffNote(scan, note, actor) {
  if (typeof note !== 'string' || !note.trim() || note.length > 2000) throw Error('補足所見を2000文字以内で入力してください。');
  await auditEvent(scan.companyId || '',scan.id,actor,'補足所見',{note:note.trim()});
}
