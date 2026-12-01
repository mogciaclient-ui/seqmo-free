// Run only against isolated Firebase emulators and a locally running Next.js app.
// See IMPLEMENTATION.md for the server/emulator environment.
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
const project = process.env.FIREBASE_PROJECT_ID;
assert.ok(project?.startsWith('demo-'), 'Use a demo-* project; never run this script against production.');
assert.match(process.env.FIRESTORE_EMULATOR_HOST || '',/^127\.0\.0\.1:\d+$/);
const base=process.env.SEQMO_TEST_ORIGIN || 'http://127.0.0.1:3127';
assert.equal(new URL(base).hostname,'127.0.0.1');
const output='.data/verification';await mkdir(output,{recursive:true});
const { firestore }=await import('../lib/firebase.mjs');
const db=firestore();
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1280,height:900}}), errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  for(const path of [`/api/scans/${id}`,`/api/scans/${id}/pdf`,`/api/companies/${id}/pdf`]) assert.equal((await page.request.get(base+path)).status(),404);
  await page.goto(base+'/login');await page.waitForURL(base+'/');
  await page.getByRole('link',{name:'企業・システムを登録して診断する'}).click();
  const companyForm=page.locator('form').filter({has:page.locator('input[name="industry"]')});
  await companyForm.locator('[name="name"]').fill('検証株式会社');await companyForm.locator('[name="respondent"]').fill('検証回答者');
  await companyForm.getByRole('checkbox',{name:'UTM・ファイアウォール',exact:true}).check();
  await companyForm.getByRole('button',{name:'登録する'}).click();await page.waitForURL(/\/admin\/companies\/[a-f0-9-]+$/);
  const companyId=page.url().split('/').at(-1);console.log('PASS login-free company registration');
  const createSystem=async name=>{
    const detail=page.locator('details').filter({has:page.locator('summary').filter({hasText:/^利用システムを追加する$/})});
    if((await detail.getAttribute('open')) === null)await detail.locator('summary').first().click();
    const form=detail.locator('form');await form.locator('[name="name"]').fill(name);
    await form.locator('[name="hearing:systemType"]').selectOption('顧客管理');await form.locator('[name="respondent"]').fill('システム回答者');
    await form.getByRole('button',{name:'登録する'}).click();await page.getByRole('heading',{name,exact:true}).waitFor();
  };
  await createSystem('URLなしの業務管理');await createSystem('公開サイト');
  const systems=(await db.collection('seqmo_systems').where('companyId','==',companyId).get()).docs.map(d=>d.data());
  assert.equal(systems.length,2);console.log('PASS multiple systems and hearing storage');
  const urlSystem=systems.find(s=>s.name==='公開サイト');
  // Edit via the API, preserving company linkage and recording a revision.
  const internal=await page.request.post(base+`/api/systems/${urlSystem.id}`,{data:{...urlSystem,url:'http://127.0.0.1:8080/internal'}});assert.equal(internal.status(),200);
  const internalDeny=await page.request.post(base+'/api/scans',{data:{systemId:urlSystem.id,mode:'external',authorized:true}});assert.equal(internalDeny.status(),422);
  await page.reload();
  const internalSection=page.locator('section').filter({has:page.getByRole('heading',{name:'公開サイト',exact:true})});
  assert.equal(await internalSection.locator('option[value="external"]').count(),0);
  const changed=await page.request.post(base+`/api/systems/${urlSystem.id}`,{data:{...urlSystem,url:'https://example.com',hearing:{systemType:'HP',securityMaintenance:'不明',information:['公開情報のみ']}}});assert.equal(changed.status(),200);
  const deny=await page.request.post(base+'/api/scans',{data:{systemId:urlSystem.id,mode:'external',authorized:false}});assert.equal(deny.status(),422);
  const csrf=await page.request.post(base+'/api/scans',{headers:{origin:'https://untrusted.example'},data:{systemId:urlSystem.id,mode:'hearing'}});assert.equal(csrf.status(),403);
  await page.screenshot({path:output+'/company-desktop.png',fullPage:true});
  const section=page.locator('section').filter({has:page.getByRole('heading',{name:'URLなしの業務管理',exact:true})});
  await section.getByRole('button',{name:'保存済みの情報で診断する'}).click();await page.waitForURL(/\/scan\/[a-f0-9-]+$/);
  const hearingScan=page.url().split('/').at(-1);console.log('PASS hearing-only queue');
  const run=spawnSync(process.execPath,['--env-file-if-exists=.env.local','worker.mjs','--job'],{env:{...process.env,OPENAI_API_KEY:'',SEQMO_AI_MONTHLY_REQUESTS:'0',SEQMO_CLOUD_RUN_JOB:''},encoding:'utf8',timeout:45000});
  assert.equal(run.status,0,run.stderr);
  await page.waitForURL(/\/result$/,{timeout:20000});console.log('PASS worker and result rendering');
  assert.ok((await page.locator('main').innerText()).includes('技術診断は実施していません'));
  const stored=(await db.collection('seqmo_scans').doc(hearingScan).get()).data();assert.equal(stored.state,'completed');assert.equal(stored.result.score,null);
  const initial=await page.request.post(base+'/api/scans',{data:{systemId:urlSystem.id,mode:'external',authorized:true}});assert.equal(initial.status(),202);
  const externalId=(await initial.json()).id;
  const {claimScan,updateScan,defaults}=await import('../lib/db.mjs');const {executeAssessment}=await import('../lib/assessment-runner.mjs');const {hearingOnlyResult}=await import('../lib/assessment.mjs');
  const row=await claimScan();assert.equal(row.id,externalId);assert.equal(await claimScan(),null);
  // A controlled scanner fixture exercises queue → evaluation → Firestore, without touching a third-party site.
  await executeAssessment(row,{scan:async()=>({...hearingOnlyResult('検証用の制御した診断結果'),coverage:true,score:100,issues:[{id:'test-headers',title:'保護設定の確認',category:'ブラウザ側の守り',level:'medium',confidence:'確定',what:'公開設定の確認',impact:'管理担当者への確認が必要です。',fix:'設定を確認してください。',evidence:'テスト用の模擬応答'}]}),analyze:async()=>({status:'unavailable'}),update:change=>updateScan(row,change)});
  assert.equal(await claimScan(),null);
  await page.goto(base+`/scan/${externalId}/result`);assert.ok((await page.locator('main').innerText()).includes('保護設定の確認'));
  await page.getByText('担当者の補足所見を記録する',{exact:true}).click();
  await page.getByLabel('担当者の補足所見（自動診断の原本と別に保存）').fill('担当者による追加確認の記録');await page.getByRole('button',{name:'所見を記録する'}).click();await page.getByText('補足所見を保存しました。').waitFor();
  for(const [width,name] of [[1280,'desktop'],[390,'mobile']]){await page.setViewportSize({width,height:900});await page.screenshot({path:`${output}/result-${name}.png`,fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  for(const [path,name] of [[`/api/scans/${hearingScan}/pdf`,'hearing-report.pdf'],[`/api/companies/${companyId}/pdf`,'company-report.pdf']]){
    const pdf=await page.request.get(base+path);assert.equal(pdf.status(),200,await pdf.text().then(v=>v.slice(0,60)));const buffer=await pdf.body();assert.equal(buffer.subarray(0,4).toString(),'%PDF');await writeFile(`${output}/${name}`,buffer);
  }
  assert.equal((await page.request.get(base+`/scan/${externalId}/consult`)).status(),404);
  assert.equal((await page.request.post(base+`/api/scans/${externalId}/consult`,{data:{}})).status(),404);
  assert.equal((await db.collection('seqmo_consultations').where('scan','==',externalId).get()).size,0);
  const logs=(await db.collection('seqmo_auditLogs').where('companyId','==',companyId).get()).docs.map(d=>d.data());assert.ok(logs.some(l=>l.action==='企業PDF出力'));assert.ok(logs.some(l=>l.action==='補足所見'));
  const client=await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${project}/databases/(default)/documents/seqmo_companies/${companyId}`);assert.equal(client.status,403);
  const anonymous=await browser.newContext();assert.equal((await anonymous.request.get(base+`/api/scans/${externalId}`)).status(),200);await anonymous.close();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'passed',checks:['no-cookie routes','legacy login redirect','company registration','multiple systems','hearing edits','permission, internal URL exclusion and CSRF','URL-less worker','external fixture and duplicate claim','desktop and mobile','single and company PDF','removed consultation routes','audit logs','Firestore rules','new anonymous session'],output},null,2));
} finally {await browser.close();await db.terminate();}
