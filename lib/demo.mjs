import { firebaseConfigured, firestore } from './firebase.mjs';
import { matchesDemo } from './demo-preset.mjs';

const snapshotRef=database=>database.collection('seqmo_demo').doc('seqmo-v1');
export async function getDemoResult(database = firebaseConfigured() ? firestore() : null) {
  if(!database)return null;
  const saved=(await snapshotRef(database).get()).data()?.scan || null;
  // Earlier v4 snapshots omitted the frozen rules. Recover them read-only from
  // the original diagnosis when it still exists; never copy permission metadata.
  if(saved?.assessment?.systemHearingVersion>=4&&!saved.assessment.reportRulesSnapshot&&/^[a-f0-9-]{36}$/i.test(saved.id || '')){
    try{
      const original=(await database.collection('seqmo_scans').doc(saved.id).get()).data();
      if(original?.id===saved.id&&original.url===saved.url&&original.assessment?.reportRulesSnapshot){
        const {mode,reportPartner,reportRulesSnapshot}=demoSnapshot(original).assessment;
        return {...saved,assessment:{...saved.assessment,...(mode?{mode}:{}),...(reportPartner?{reportPartner}:{}),reportRulesSnapshot}};
      }
    }catch{/* Keep the saved replay available if the original cannot be read. */}
  }
  return saved;
}
// Keep only replayable report data: never retain actor, permission grants or tokens.
export function demoSnapshot(scan){
 const {company,system,companyHearing,systemHearing,companyHearingVersion,systemHearingVersion,companyHearingOther,systemHearingOther,mode,reportPartner,reportRulesSnapshot}=scan.assessment;
 return JSON.parse(JSON.stringify({id:scan.id,url:scan.url,state:'completed',result:scan.result,assessment:{company,system,companyHearing,systemHearing,companyHearingVersion,systemHearingVersion,companyHearingOther,systemHearingOther,mode,reportPartner,reportRulesSnapshot}}));
}
// Separate from expiring live scans: replay always uses the first completed report.
export async function saveDemoResult(scan, database) {
  if(!matchesDemo(scan))return false;
  const snapshot=demoSnapshot(scan);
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
