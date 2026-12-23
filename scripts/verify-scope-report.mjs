// Synthetic data only. All form API requests are intercepted; no diagnoses run.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {scopeFixture,hospitalReviewFixture} from '../test-support/scope-sample.mjs';
import {customerReportHtml} from '../lib/customer-report.mjs';
import {customerReportCss,scopeReportCss} from '../lib/customer-report-style.mjs';
import {issueAnchorFragment} from '../lib/finding-anchor.mjs';
import {generatePdf,reportDocumentHtml} from '../lib/pdf.mjs';
const base=process.env.SEQMO_TEST_BASE || 'http://127.0.0.1:3138';
assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const out='.data/scope-validation';await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage(),errors=[];let posts=0;
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/**',route=>{posts++;return route.fulfill({status:503,json:{error:'検証用エラー'}});});
 await page.goto(base+'/freehearing');
 await page.locator('[name=name]').fill('フォーム検証用企業');
 const next=page.getByRole('button',{name:'次へ：システム情報・診断'});
 await next.click();assert.equal(await page.getByRole('tab').nth(0).getAttribute('aria-selected'),'true');
 await page.locator('input[value="ウイルス対策ソフト"]').check();
 await page.locator('input[value="特になし"]').check();assert.equal(await page.locator('input[value="ウイルス対策ソフト"]').isChecked(),false);
 await page.locator('input[value="バックアップ"]').check();assert.equal(await page.locator('input[value="特になし"]').isChecked(),false);
 await next.click();assert.equal(await page.getByRole('tab').nth(1).getAttribute('aria-selected'),'true');
 assert.equal(await page.locator('[name=contact],[name=contactPerson],[name="hearing:securityReview"]').count(),0);
 assert.equal(await page.locator('[name="hearing:vendorContact"]').count(),1);
 await page.locator('[name=url]').fill('https://example.com/');
 await page.locator('[name="hearing:manager"]').selectOption('管理者不在');
 assert.equal(await page.locator('[name="hearing:vendorContact"]').isVisible(),true);
 await page.locator('[name=authorized]').check();
 const submit=page.getByRole('button',{name:'無料診断を開始する',exact:true});
 await submit.click();assert.equal(posts,0,'missing required system answers must block submission');
 for(const [key,value] of Object.entries({securityMaintenance:'必要に応じて実施',incidentSupport:'対応先なし',vendorContact:'つかない',serverLocation:'社内のサーバー'}))await page.locator(`[name="hearing:${key}"]`).selectOption(value);
 await submit.click();await page.getByRole('alert').filter({hasText:'検証用エラー'}).waitFor();assert.equal(posts,1);
 for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`form overflow ${width}`);await page.screenshot({path:`${out}/form-${width}.png`,fullPage:true});}
 const scan=scopeFixture();scan.assessment.company.name='サンプル株式会社';scan.assessment.company.industry='';Object.assign(scan.assessment.systemHearing,{vendorContact:'つかない',serverLocation:'社内のサーバー'});scan.result.analysis={status:'ready',format:'industry-classification-v2',industry:'',industryGroup:'その他'};
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:1000});
  await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0}${customerReportCss}${scopeReportCss}</style>${customerReportHtml(scan)}</html>`);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`report overflow ${width}`);
  assert.equal(await page.locator('.cr-scope-area li').count(),11);assert.equal(await page.locator('.cr-action-list li').count(),3);
  assert.equal(await page.locator('.cr-area-badge').count(),6);
  assert.equal(await page.locator('.cr-state-symbol svg.cr-status-icon').count(),11);
  assert.equal(await page.locator('.cr-legend svg.cr-status-icon').count(),3);
  assert.deepEqual(await page.locator('.cr-area-badge').first().evaluate(badge=>[getComputedStyle(badge).backgroundColor,getComputedStyle(badge).color]),['rgb(179, 38, 30)','rgb(255, 255, 255)']);
  assert.equal(await page.locator('.cr-scope-area small,.cr-industry-context,.cr-map-conclusion,.cr-map-note').count(),0);
  assert.equal(await page.locator('.cr-analogy-meaning').innerText(),'つまり、システムが止まったときに、直しを頼める相手が決まっていません。');
  assert.equal(await page.locator('.cr-sharing a').count(),1);
  assert.equal(await page.locator('.cr-sharing a').innerText(),'PDFで保存');
  assert.ok(!await page.locator('.cr-sharing').innerText().then(text=>text.includes('準備中')));
  assert.equal(await page.locator('.cr-sharing').getByRole('link',{name:/相談/}).count(),0);
  assert.equal(await page.locator('.cr-score-breakdown').innerText(),'公開サイト 35/40点・社内 0/60点');
  const colors=await page.locator('.cr-scope-area').evaluateAll(areas=>areas.map(area=>getComputedStyle(area).borderTopColor));
  assert.deepEqual(colors,['rgb(179, 38, 30)','rgb(179, 38, 30)']);
  await page.getByText('ヒアリングの回答と補足を見る',{exact:true}).click();assert.equal(await page.locator('.cr-hearing-row').count(),11);
  await page.getByText('ヒアリングの回答と補足を見る',{exact:true}).click();
  await page.screenshot({path:`${out}/report-${width}.png`,fullPage:true});
 }
 const capture=await browser.newPage({viewport:{width:1200,height:1800},deviceScaleFactor:1});
 await capture.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0}${customerReportCss}${scopeReportCss}</style>${customerReportHtml(scan)}</html>`);
 await capture.screenshot({path:'public/result-sample.png',fullPage:true});await capture.close();
 const green=structuredClone(scan);green.assessment.companyHearing.securityMeasures=['UTM・ファイアウォール'];Object.assign(green.assessment.systemHearing,{manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり',vendorContact:'つく',serverLocation:'レンタルサーバー'});
 await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0}${customerReportCss}${scopeReportCss}</style>${customerReportHtml(green)}</html>`);
 assert.equal(await page.locator('.cr-area-good').count(),2);assert.equal(await page.locator('.cr-action-list li').count(),3);assert.equal(await page.locator('.cr-area-good').first().evaluate(area=>getComputedStyle(area).borderTopColor),'rgb(31, 122, 77)');
 assert.equal(await page.locator('.cr-sharing a').innerText(),'PDFで保存して送る');
 await page.screenshot({path:`${out}/report-green.png`,fullPage:true});
 const hospital=hospitalReviewFixture();
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:1000});
  await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0}${customerReportCss}${scopeReportCss}</style>${customerReportHtml(hospital)}</html>`);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`hospital overflow ${width}`);
  assert.equal(await page.locator('.cr-donut>div').innerText(),'43\n/ 100');
  assert.ok((await page.locator('.cr-priority').innerText()).includes('患者さんや取引先の情報・決済情報'));
  assert.equal(await page.locator('.cr-industry-context').innerText(),'医療の場合：患者さんのカルテ棚に鍵をかけずに、診察室を空けているような状態です。');
  assert.equal(await page.locator('.cr-empty[role=status]').count(),0);
  const transport=page.locator('.cr-scope-area li').filter({has:page.getByRole('heading',{name:'通信の暗号化・証明書',exact:true})});
  assert.ok((await transport.innerText()).includes('古い暗号方式でも接続できる'));
  assert.equal(await transport.locator('svg[data-status=bad]').count(),1);
  assert.ok(!(await page.locator('#report-protections').innerText()).includes('通信の暗号化'));
  await page.screenshot({path:`${out}/hospital-${width}.png`,fullPage:true});
 }
 const unconfirmed=structuredClone(green);unconfirmed.result.extendedChecks={inspection:{status:'completed',items:[{key:'/.env',status:'未確認'},{key:'/admin/',status:'要確認'}]}};
 const ports=structuredClone(green);ports.result.extendedChecks={inspection:{status:'completed',items:[{key:'/.env',status:'未検出'},{key:'/admin/',status:'アクセス制限'},{key:'port-22',status:'要確認'}]}};ports.result.issues=[{id:'public-port-22',category:'公開サービス',level:'low',title:'TCP 22への接続が外部から成立しました',evidence:'架空の接続結果です。実際の外部通信は行っていません。'}];
 for(const [name,row,expected] of [['inspection-unconfirmed',unconfirmed,'未確認・公開候補あり（要確認）'],['port-only',ports,'問題なし・確認した範囲で公開なし']]){
  for(const width of [390,1280]){
   await page.setViewportSize({width,height:1000});await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0}${customerReportCss}${scopeReportCss}</style>${customerReportHtml(row)}</html>`);
   const inspection=page.locator('.cr-scope-area li').filter({has:page.getByRole('heading',{name:'設定ファイル・管理画面',exact:true})});
   assert.ok((await inspection.innerText()).includes(expected));assert.equal(await page.locator('.cr-action-list li').count(),3);
   assert.equal(await page.locator('.cr-label').innerText(),'安心');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.screenshot({path:`${out}/${name}-${width}.png`,fullPage:true});
  }
 }
 const fileCandidate=structuredClone(green);fileCandidate.result.extendedChecks={inspection:{status:'completed',items:[{key:'/.env',status:'要確認'}]}};fileCandidate.result.issues=[{id:'exposure-fixture',category:'公開ファイル',level:'medium',confidence:'可能性あり',title:'公開ファイルの候補があります',evidence:'HEADの応答だけの架空データです。公開は未確定です。'}];
 await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0}${customerReportCss}${scopeReportCss}</style>${customerReportHtml(fileCandidate)}</html>`);
 assert.ok((await page.locator('.cr-scope-area').first().innerText()).includes('公開候補あり'));
 assert.equal(await page.locator('.cr-label').innerText(),'安心');
 const anchorSource=await readFile(new URL('../lib/finding-anchor.mjs',import.meta.url),'utf8');
 const specialId='odd /#%"&';
 for(const version of [3,4]){
  const linked=structuredClone(hospital);linked.assessment.companyHearingVersion=version;linked.assessment.systemHearingVersion=version;
  linked.result.issues.push({id:specialId,title:'記号を含む指摘',level:'info',evidence:'encoded anchor fixture'});
  await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0}${customerReportCss}${scopeReportCss}</style>${customerReportHtml(linked)}</html>`);
  await page.evaluate(hash=>history.replaceState(null,'',hash),issueAnchorFragment('legacy-tls'));
  await page.addScriptTag({type:'module',content:anchorSource+'\nwindow.stopFindingNavigation=installFindingNavigation(window,document);'});
  await page.waitForFunction(()=>document.activeElement?.id==='issue-legacy-tls');
  assert.equal(await page.locator('#issue-legacy-tls').isVisible(),true);
  await page.waitForFunction(()=>{const target=document.getElementById('issue-legacy-tls');const box=target?.getBoundingClientRect();return box&&box.top>=0&&box.bottom<=innerHeight;});
  await page.evaluate(hash=>{location.hash=hash;},issueAnchorFragment(specialId));
  await page.waitForFunction(id=>document.activeElement?.id===`issue-${id}`,specialId);
  assert.equal(await page.evaluate(id=>document.getElementById(`issue-${id}`)?.closest('details')?.open,specialId),true);
  await page.evaluate(()=>{location.hash='#issue-%';});await page.waitForTimeout(50);
  await page.evaluate(()=>window.stopFindingNavigation());
  await page.screenshot({path:`${out}/finding-link-v${version}.png`,fullPage:true});
 }
 const companyRows=[structuredClone(scan),structuredClone(green)];companyRows[0].assessment.system={name:'管理面の課題あり'};companyRows[1].assessment.system={name:'補足確認のみ'};
 await writeFile(`${out}/company-overview.html`,reportDocumentHtml(scan,{companyScans:companyRows}));await writeFile(`${out}/company-overview.pdf`,await generatePdf(scan,{companyScans:companyRows}));
 for(const [name,change] of [['file-candidate',row=>Object.assign(row,fileCandidate)],['inspection-unconfirmed',row=>Object.assign(row,unconfirmed)],['port-only',row=>Object.assign(row,ports)],['hospital-review',row=>Object.assign(row,hospital)],['recognized-industry',row=>{row.assessment.company.industry='訪問介護';row.result.analysis={format:'industry-classification-v2',industry:'訪問介護',industryGroup:'介護・福祉'};}],['vendor-available',row=>{Object.assign(row,green);}],['standard',()=>{}],['partial',row=>{row.result.coverage=false;row.result.good=[];row.result.completion={status:'partial'};}],['hearing',row=>{row.assessment.mode='hearing';}],['exposed',row=>{row.result.issues=[{id:'fixture-config',category:'公開ファイル',confidence:'確定',title:'検証用の公開ファイル',evidence:'架空の検出根拠',level:'high'}];}]]){
  const row=structuredClone(scan);change(row);await writeFile(`${out}/${name}.html`,reportDocumentHtml(row));
  const pdf=await generatePdf(row);assert.equal(pdf.subarray(0,4).toString(),'%PDF');await writeFile(`${out}/${name}.pdf`,pdf);
 }
 assert.deepEqual(errors,[]);console.log('PASS: required fields, exclusive choices, no contacts, 11 map items, 11 answers, 4 widths without overflow, 11 PDFs, company problem counts and modern/legacy finding navigation, file confidence, unknown inspection/port separation and three-action regressions, hospital TLS/score/medical regressions, SVG status icons, revised copy, colored areas/badges, PDF-only sharing and sample screenshot. All API calls mocked.');
}finally{await browser.close();}
