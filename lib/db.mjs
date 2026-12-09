import { completeReport, hasUsefulCheckpoint } from './scan-outcome.mjs';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { firebaseConfigured, firestore } from './firebase.mjs';

const hour = 3600000;
const day = 24 * hour;
const collection = (name) => firestore().collection('seqmo_' + name);
const doc = (name, id) => collection(name).doc(id);
const hash = (value) => createHash('sha256').update(value).digest('hex');
const data = (snapshot) => snapshot.docs.map((entry) => entry.data());

export const defaults = {
  archivedRetentionDays: 0, retentionDays: 90, sourceLimit: 5, domainLimit: 3,
  highScoreCap: 59, critical: 35, high: 24, medium: 11, low: 4, info: 0,
  dangerLevel: 4, cautionLevel: 3,
};

export function activeSettings(config = {}) {
  const {cacheMinutes,questionLimit,...active}=config;
  return {...defaults,...active};
}

export async function settings() {
  if (!firebaseConfigured()) return { ...defaults };
  return activeSettings((await doc('settings', 'phase1').get()).data());
}

export async function saveSettings(config) {
  await doc('settings', 'phase1').set(activeSettings(config));
}

export async function getScan(id) {
  if (!firebaseConfigured() || !/^[a-f0-9-]{36}$/i.test(id)) return null;
  let row = (await doc('scans', id).get()).data();
  const cutoff = Date.now() - 5 * 60000;
  if (row?.state === 'queued' && row.queuedAt <= cutoff) {
    await failQueuedScan(id, '診断の開始待ち時間を超えました。もう一度診断してください。', cutoff, firestore(), 'timed_out');
    row = (await doc('scans', id).get()).data();
  }
  if (row?.state === 'running' && row.leaseUntil <= Date.now()) {
    await recoverInterruptedScan(id);
    row=(await doc('scans',id).get()).data();
  }
  return row && row.expires > Date.now() ? row : null;
}

// A worker may claim the scan while its dispatch request times out. Never fail
// a scan that has already started, completed, or been cancelled.
export async function failQueuedScan(id, error, queuedBefore = Infinity, database = firestore(), state = 'failed') {
  const ref = database.collection('seqmo_scans').doc(id);
  return database.runTransaction(async (tx) => {
    const row = (await tx.get(ref)).data();
    if (row?.state !== 'queued' || !(row.queuedAt <= queuedBefore)) return false;
    tx.update(ref, { state, error, failure:{kind:state === 'timed_out' ? 'timeout' : 'error',stage:'queued',at:Date.now()}, queuedAt: FieldValue.delete() });
    return true;
  });
}

export async function saveReportAnalysis(id, analysis) {
  await doc('scans', id).update({ 'result.analysis': analysis });
}

export async function savePrivateTraffic(id, source, traffic) {
  const ref = doc('scans', id);
  await ref.update({ [`privateTraffic.${source}`]: traffic });
}

const rateError = { error: '診断の受付上限に達しました。時間をおいてお試しください。', status: 429 };

function recent(snapshot, since) {
  return (snapshot.data()?.times || []).filter((time) => time > since);
}

export async function enqueue(url, host, source, metadata = {}, database = firestore()) {
  const doc=(name,id)=>database.collection(`seqmo_${name}`).doc(id);
  const id = randomUUID();
  const cancelToken = randomBytes(32).toString('base64url');
  return database.runTransaction(async (tx) => {
    const now = Date.now();
    const retryRef=metadata.retryOf && metadata.retryKey ? doc('receipts',hash(`retry:${metadata.assessment?.actor?.uid}:${metadata.retryOf}:${metadata.retryKey}`)) : null;
    if (retryRef) {
      const receipt=(await tx.get(retryRef)).data();
      if (receipt?.expires > now) return {id:receipt.scanId,reused:true};
    }
    if(metadata.companyId) {
      const owner=(await tx.get(doc('companies',metadata.companyId))).data();
      const system=(await tx.get(doc('systems',metadata.systemId))).data();
      if(!owner || owner.archivedAt || owner.deleting || !system || system.archivedAt) return {error:'アーカイブまたは削除された対象は診断できません。',status:409};
    }
    const config = activeSettings((await tx.get(doc('settings', 'phase1'))).data());

    const sourceRef = doc('limits', 'source-' + hash('operator:' + (metadata.assessment?.actor?.uid || source)));
    const hostRef = doc('limits', 'domain-' + hash(host));
    const [sourceSnap, hostSnap] = await tx.getAll(sourceRef,hostRef);
    const sourceTimes = recent(sourceSnap,now-hour), targetTimes = recent(hostSnap,now-hour);
    if (sourceTimes.length >= config.sourceLimit || targetTimes.length >= config.domainLimit) return rateError;
    tx.set(sourceRef,{times:[...sourceTimes,now],deleteAt:new Date(now+day)});
    tx.set(hostRef,{times:[...targetTimes,now],deleteAt:new Date(now+day)});
    tx.set(doc('history', id), { host, source, at: now, deleteAt: new Date(now + 90 * day) });
    const expires = now + config.retentionDays * day;
    tx.create(doc('scans', id), {
      ...metadata, id, url, host, started: now, expires, deleteAt: new Date(expires), state: 'queued',
      queuedAt: now, step: 0, result: null, error: null, config, cancelDigest: hash(cancelToken),
    });
    if (retryRef) tx.set(retryRef,{scanId:id,expires,deleteAt:new Date(expires)});
    return { id, cancelToken };
  });
}

export async function cancelScan(id, token) {
  if (!/^[a-f0-9-]{36}$/i.test(id) || typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return false;
  const ref = doc('scans', id);
  return firestore().runTransaction(async (tx) => {
    const scan = (await tx.get(ref)).data();
    if (!scan || scan.expires <= Date.now() || !/^[a-f0-9]{64}$/.test(scan.cancelDigest || '') ||
        !timingSafeEqual(Buffer.from(scan.cancelDigest, 'hex'), Buffer.from(hash(token), 'hex'))) return false;
    if (scan.state === 'cancelled') return true;
    if (!['queued', 'running'].includes(scan.state)) return false;
    tx.update(ref, { state: 'cancelled', queuedAt: FieldValue.delete(), lease: FieldValue.delete(), leaseUntil: FieldValue.delete() });
    return true;
  });
}

export async function reserveCounter(id, limit, expires) {
  const ref = doc('limits', hash(id));
  return firestore().runTransaction(async (tx) => {
    const count = (await tx.get(ref)).data()?.count || 0;
    if (count >= limit) return false;
    tx.set(ref, { count: count + 1, deleteAt: new Date(expires) });
    return true;
  });
}

export async function dashboard(tab) {
  const scans = collection('scans').where('expires', '>', Date.now());
  if (tab === 'scans') return data(await collection('scans').orderBy('started', 'desc').get()).filter((row) => row.expires > Date.now());
  if (tab === 'settings') return settings();
  const scanCount=await scans.count().get();
  return { scans: scanCount.data().count };
}

export async function claimScan(database = firestore()) {
  const collection=name=>database.collection(`seqmo_${name}`);
  return database.runTransaction(async (tx) => {
    const now = Date.now();
    const waiting = await tx.get(collection('scans').where('queuedAt', '<=', now).orderBy('queuedAt').limit(1));
    const entry = waiting.docs[0];
    if (!entry) return null;
    const row = entry.data();
    if (row.expires <= now) { tx.delete(entry.ref); return null; }
    if (row.state !== 'queued') {tx.update(entry.ref,{queuedAt:FieldValue.delete()});return null;}
    const lease = randomUUID();
    tx.update(entry.ref, {
      queuedAt: FieldValue.delete(), state: 'running', lease, leaseUntil: now + 120000, claimedAt:now,
    });
    return { ...row, lease };
  });
}

export async function updateScan(row, change, database = firestore()) {
  const ref = database.collection('seqmo_scans').doc(row.id);
  return database.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data();
    if (current?.state !== 'running' || current.lease !== row.lease || current.leaseUntil <= Date.now() || current.expires <= Date.now()) return false;
    const done = ['completed', 'failed','timed_out'].includes(change.state);
    tx.update(ref, done ? {...change,checkpoint:FieldValue.delete(),checkpointAt:FieldValue.delete(),lease:FieldValue.delete(),leaseUntil:FieldValue.delete()} : {...change,leaseUntil:Date.now()+120000});
    return true;
  });
}

// Both worker failure and lease recovery re-read the current record inside a
// transaction. A stale cleanup snapshot cannot overwrite a heartbeat or result.
function failureUpdate(current, {kind='interrupted',stage,blocked=false}, now) {
  stage=stage || current.phase || 'technical';
  const checkpoint=current.checkpoint;
  const usable=!blocked && hasUsefulCheckpoint(checkpoint);
  const result=usable ? completeReport(current,checkpoint,{reason:kind,stage,now}) : null;
  if (result && !result.analysis) result.analysis={status:'unavailable',checkedAt:new Date(now).toISOString()};
  return {phase:'finished',state:usable ? 'completed' : kind === 'timeout' ? 'timed_out' : 'failed',step:usable ? 5 : current.step || 0,result,
    error:usable ? null : blocked ? 'このアドレスは診断できません。' : kind === 'timeout' ? '診断の実行時間を超えました。再診断してください。' : '診断処理が中断されました。再診断してください。',
    failure:{kind,stage,at:now},lease:FieldValue.delete(),leaseUntil:FieldValue.delete(),queuedAt:FieldValue.delete(),checkpoint:FieldValue.delete(),checkpointAt:FieldValue.delete()};
}
export async function settleScanFailure(row, failure, database = firestore(), now = Date.now()) {
  const ref=database.collection('seqmo_scans').doc(row.id);
  return database.runTransaction(async tx=>{
    const current=(await tx.get(ref)).data();
    if (current?.state !== 'running' || current.lease !== row.lease || current.expires <= now) return false;
    tx.update(ref,failureUpdate(current,failure,now));return true;
  });
}
export async function recoverInterruptedScan(id, database = firestore(), now = Date.now()) {
  const ref=database.collection('seqmo_scans').doc(id);
  return database.runTransaction(async tx=>{
    const current=(await tx.get(ref)).data();
    if (current?.state !== 'running' || !(current.leaseUntil <= now) || current.expires <= now) return false;
    tx.update(ref,failureUpdate(current,{kind:'interrupted'},now));return true;
  });
}

export async function claimRequest(site, scheme, method = 'GET') {
  const ref = doc('limits', 'request-' + hash(site));
  return firestore().runTransaction(async (tx) => {
    const record = (await tx.get(ref)).data();
    const now = Date.now();
    if (record?.until > now) return { wait: record.until - now };
    const lease = randomUUID();
    tx.set(ref, { until: now + 30000, lease, deleteAt: new Date(now + day) });
    tx.create(doc('requests', lease), { at: now, site, scheme, method, deleteAt: new Date(now + 90 * day) });
    return { lease };
  });
}

export async function releaseRequest(site, lease) {
  const ref = doc('limits', 'request-' + hash(site));
  await firestore().runTransaction(async (tx) => {
    if ((await tx.get(ref)).data()?.lease === lease) tx.update(ref, { until: Date.now() + 1000 });
  });
}

export async function cleanup() {
  const now = Date.now();
  const [expired, stalled] = await Promise.all([
    collection('scans').where('expires', '<=', now).limit(100).get(),
    collection('scans').where('leaseUntil', '<=', now).limit(100).get(),
  ]);
  if (!expired.empty) {
    const batch = firestore().batch();
    expired.docs.forEach((entry) => batch.delete(entry.ref));
    await batch.commit();
  }
  await Promise.all(stalled.docs.map(entry=>recoverInterruptedScan(entry.id)));
}

export async function cleanupAuxiliary() {
  const expired = await Promise.all(
    ['limits', 'history', 'requests', 'cache', 'receipts', 'deliveries', 'inspectionPermissions'].map((name) =>
      collection(name).where('deleteAt', '<=', new Date()).limit(60).get()),
  );
  const batch = firestore().batch();
  for (const snapshot of expired) {
    for (const entry of snapshot.docs) {
      batch.delete(entry.ref, { lastUpdateTime: entry.updateTime });
    }
  }
  if (expired.some((snapshot) => !snapshot.empty)) await batch.commit();
}
