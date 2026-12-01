// Explicitly opt-in live smoke test. Creates and removes only its own synthetic company; no staff account is created.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {firestore} from '../lib/firebase.mjs';
import {purgeCompany} from '../lib/admin-management.mjs';
process.on('uncaughtException',error=>{console.error('LIVE CHECK FAILED:',typeof error.code==='string' && /^[a-zA-Z0-9_/-]{1,80}$/.test(error.code)?error.code:'validation_failed');if(error.code==='ERR_ASSERTION'){console.error('CHECK:',String(error.message).split('\n')[0].slice(0,140));if(typeof error.actual==='number')console.error('HTTP/number:',error.actual,'expected:',error.expected);console.error('AT:',String(error.stack).split('\n').find(line=>line.includes('verify-live.mjs')) || 'check');}process.exitCode=1;});
const args=process.argv.slice(2),base=new URL(args[1] || 'https://invalid.invalid');
if(args[0]!=='--live-seqmo' || process.env.FIREBASE_PROJECT_ID!=='seqmo-1ea1a' || process.env.FIRESTORE_EMULATOR_HOST || base.protocol!=='https:' || !['www.seqmo-free.com','seqmo-free.com'].includes(base.hostname) && !/^seqmo-free-[\w-]+-mogcia-client\.vercel\.app$/.test(base.hostname))throw Error('Explicit seQmo live target required');
const uid=`seqmo-check-${randomUUID()}`;
const db=firestore(),directory='.data/live-validation';let companyId='',scanId='';
await mkdir(directory,{recursive:true});
let protectionCookie='';
if(process.env.SEQMO_PROTECTION_COOKIE_FILE) {
 const rows=(await readFile(process.env.SEQMO_PROTECTION_COOKIE_FILE,'utf8')).split('\n');
 const entry=rows.map(line=>line.replace(/^#HttpOnly_/, '')).filter(line=>!line.startsWith('#')).map(line=>line.split('\t')).find(parts=>parts[5]==='_vercel_jwt' && (base.hostname===parts[0].replace(/^\./,'') || base.hostname.endsWith('.'+parts[0].replace(/^\./,''))));
 assert.ok(entry,'protected deployment cookie');protectionCookie=`${entry[5]}=${entry[6]}`;
}
const record=async()=>writeFile(`${directory}/manifest.json`,JSON.stringify({project:process.env.FIREBASE_PROJECT_ID,base:base.origin,uid,companyId,scanId},null,2),{mode:0o600});
const request=async(path,body)=>{
 const response=await fetch(new URL(path,base),{method:body===undefined?'GET':'POST',headers:{origin:base.origin,...(protectionCookie?{cookie:protectionCookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'manual',signal:AbortSignal.timeout(45000)});
 return response;
};
const post=async(path,body,status=200)=>{
 const response=await request(path,body);assert.equal(response.status,status,`${path}: HTTP ${response.status}`);return response.json();
};
const phase=value=>console.log(`LIVE CHECK: ${value}`);
try {
 phase('login-free routes and same-origin guards');
 assert.equal((await request('/api/session',{})).status,404);
 const crossSite=await fetch(new URL('/api/admin/settings',base),{method:'POST',headers:{origin:'https://other.invalid','content-type':'application/json',...(protectionCookie?{cookie:protectionCookie}:{})},body:'{}',redirect:'manual',signal:AbortSignal.timeout(15000)});
 assert.equal(crossSite.status,403);
 const removed=await request(`/scan/${randomUUID()}/consult`);assert.equal(removed.status,404);
 await record();
 phase('login-free company and hearing registration');
 const company=await post('/api/companies',{name:`【動作確認・自動削除】${uid}`,respondent:'架空の検証担当者',hearing:{firewall:'はい',antivirus:'はい'}});companyId=company.id;await record();
 const system=await post('/api/systems',{companyId,name:'動作確認専用・URLなし',purpose:'顧客管理',usageType:'自社開発システム',respondent:'架空の検証担当者',hearing:{backup:'はい',restore:'いいえ'}});
 const scan=await post('/api/scans',{systemId:system.id,mode:'hearing'},202);scanId=scan.id;await record();
 phase('real Cloud Run worker (hearing only, no external target scan)');
 let row;
 for(let i=0;i<60;i++) {
   row=(await db.collection('seqmo_scans').doc(scanId).get()).data();
   if(['completed','failed','timed_out','cancelled'].includes(row?.state))break;
   if(i%10===0)phase(`worker state: ${row?.state || 'missing'}`);
   await delay(3000);
 }
 assert.equal(row?.state,'completed','Cloud Run assessment completion');assert.equal(row.result.score,null);assert.ok(row.result.evaluation);
 phase(`saved result; AI ${row.result.analysis?.status || 'unavailable'}`);
 const previousAnalysis=structuredClone(row.result.analysis);
 const pastAnswers={purpose:'internal',builder:'vendor',maintenance:'none',data:'yes',concerns:['slow']};
 await db.collection('seqmo_scans').doc(scanId).update({interview:pastAnswers});
 const oldMemo=await request(`/scan/${scanId}/staff`);
 assert.ok([307,308].includes(oldMemo.status));
 const memoTarget=new URL(oldMemo.headers.get('location'),base).pathname;
 if(memoTarget!==`/scan/${scanId}/result`)console.log('memo redirect target:',memoTarget);
 assert.equal(memoTarget,`/scan/${scanId}/result`,'legacy memo redirect');
 const result=await request(`/scan/${scanId}/result`);assert.equal(result.status,200,'result page');
 const html=await result.text();assert.ok(html.includes('過去のヒアリング回答'));assert.ok(html.includes('制作会社'));assert.ok(!html.includes('AIに聞く'));assert.ok(html.includes('AI総合分析'));
 const after=(await db.collection('seqmo_scans').doc(scanId).get()).data();assert.deepEqual(after.interview,pastAnswers);assert.deepEqual(after.result.analysis,previousAnalysis);assert.ok(html.includes('技術的な安全性'));assert.ok(!/href="[^\"]*\/consult/.test(html));assert.ok(!html.includes('診断結果について相談する'));
 for(const [path,name] of [[`/api/scans/${scanId}/pdf`,'hearing.pdf'],[`/api/companies/${companyId}/pdf`,'company.pdf']]) {
   const pdf=await request(path);assert.equal(pdf.status,200,`PDF ${name}`);const bytes=Buffer.from(await pdf.arrayBuffer());assert.equal(bytes.subarray(0,4).toString(),'%PDF');await writeFile(`${directory}/${name}`,bytes);
 }
 phase('live result and PDF output');
 for(const path of [`/api/scans/${scanId}/ask`,`/api/scans/${scanId}/interview`,`/api/scans/${scanId}/consult`,`/api/admin/consult/${scanId}:${randomUUID()}`,`/api/admin/notifications/${scanId}:${randomUUID()}`,'/api/admin/notification-check'])assert.equal((await request(path,{})).status,404,`disabled endpoint ${path}`);
 assert.equal((await db.collection('seqmo_consultations').where('companyId','==',companyId).get()).size,0);
 const settings=await request('/admin?tab=settings');const settingsHtml=await settings.text();assert.equal(settings.status,200);assert.ok(!settingsHtml.includes('name="cacheMinutes"'));assert.ok(!settingsHtml.includes('name="questionLimit"'));
 const admin=await request('/admin');assert.equal(admin.status,200);assert.ok(!(await admin.text()).includes('tab=consult'));
 await post(`/api/companies/${companyId}/manage`,{action:'archive'});
 assert.equal((await request('/api/scans',{systemId:system.id,mode:'hearing'})).status,409);
 await post(`/api/companies/${companyId}/manage`,{action:'delete',confirmName:`【動作確認・自動削除】${uid}`});
 assert.ok((await db.collection('seqmo_companies').doc(companyId).get()).data().deleteAfter>Date.now());
 await post(`/api/companies/${companyId}/manage`,{action:'restore'});
 assert.equal((await db.collection('seqmo_companies').doc(companyId).get()).data().deleteAfter,undefined);
 phase('archive, deletion reservation and cancellation');
 console.log('LIVE CHECK PASSED: login-free Firebase registration → Cloud Run → result → PDF, removed routes rejected. No consultation or email sent.');
} finally {
 try {
 if(companyId) {
   const ref=db.collection('seqmo_companies').doc(companyId),row=(await ref.get()).data();
   if(row?.name===`【動作確認・自動削除】${uid}`) {
     await ref.update({archivedAt:Date.now(),deleteAfter:Date.now()-1});
     for(let i=0;i<10;i++)if(await purgeCompany(companyId,db))break;
     assert.equal((await ref.get()).exists,false,'synthetic company cleanup');phase('synthetic company and linked records removed');
   }
 }
 } finally {
  await db.terminate();
 }
}
