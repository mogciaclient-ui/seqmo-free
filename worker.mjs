import { cleanupCompanies } from './lib/admin-management.mjs';
import { failureKind, LeaseLostError } from './lib/scan-outcome.mjs';
import { executeAssessment } from './lib/assessment-runner.mjs';
import { setTimeout as delay } from 'node:timers/promises';
import { claimScan, cleanup, cleanupAuxiliary, updateScan, settleScanFailure } from './lib/db.mjs';
import { firebaseConfigured, firestore } from './lib/firebase.mjs';
import { badAddress } from './lib/target.mjs';

async function runScan(row) {
  try {
    await executeAssessment(row,{update:change => updateScan(row,change)});
  } catch (error) {
    if (error instanceof LeaseLostError) return;
    await settleScanFailure(row,{kind:failureKind(error),stage:error.stage,blocked:error.message === badAddress});
  }
}

if (!firebaseConfigured()) {
  console.error('先に .env.local の FIREBASE_PROJECT_ID と Firebase の認証情報を設定してください。');
  process.exit(1);
}

const job = process.argv.includes('--job');
const jobDeadline = Date.now() + 180000;
let jobScans = 0;
console.log(job ? 'seQmo. Firestore job ready' : 'seQmo. Firestore worker ready');
let lastCleanup = 0;
let lastAuxiliaryCleanup = 0;
while (true) {
  try {
    const now = Date.now();
    if (now - lastCleanup > 60000) { await cleanup(); await cleanupCompanies(); lastCleanup = now; }
    if (now - lastAuxiliaryCleanup > 3600000) { await cleanupAuxiliary(); lastAuxiliaryCleanup = now; }
    const row = await claimScan();
    if (row) { await runScan(row); jobScans++; }
    if (job && (!row || jobScans >= 3 || Date.now() >= jobDeadline)) break;
    if (!row) await delay(5000);
  } catch {
    console.error('Firestore の処理に失敗しました。接続先とサービスアカウントの権限を確認してください。');
    if (job) { process.exitCode = 1; break; }
    await delay(10000);
  }
}

if (job) await firestore().terminate();
