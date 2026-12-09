import { firebaseConfigured, firestore } from './firebase.mjs';
import { matchesDemo } from './demo-preset.mjs';

const snapshotRef=database=>database.collection('seqmo_demo').doc('seqmo-v1');
export async function getDemoResult(database = firebaseConfigured() ? firestore() : null) {
  if(!database)return null;
  return (await snapshotRef(database).get()).data()?.scan || null;
}
// Separate from expiring live scans: replay always uses the first completed report.
export async function saveDemoResult(scan, database) {
  if(!matchesDemo(scan))return false;
  const {company,system,companyHearing,systemHearing,companyHearingVersion,systemHearingVersion,companyHearingOther,systemHearingOther}=scan.assessment;
  const snapshot=JSON.parse(JSON.stringify({id:scan.id,url:scan.url,state:'completed',result:scan.result,assessment:{company,system,companyHearing,systemHearing,companyHearingVersion,systemHearingVersion,companyHearingOther,systemHearingOther}}));
  database ||= firestore();
  return database.runTransaction(async tx=>{
    const ref=snapshotRef(database),current=(await tx.get(ref)).data();
    if(current?.scan)return true;
    // A reset must not be undone by reopening a result from an earlier scan.
    if(current?.resetAt && (!Number.isFinite(scan.started) || scan.started < current.resetAt))return false;
    tx.set(ref,{savedAt:Date.now(),scan:snapshot});
    return true;
  });
}
