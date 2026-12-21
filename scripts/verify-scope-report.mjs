// Synthetic data only. All form API requests are intercepted; no diagnoses run.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {scopeFixture} from '../test-support/scope-sample.mjs';
import {customerReportHtml} from '../lib/customer-report.mjs';
import {customerReportCss,scopeReportCss} from '../lib/customer-report-style.mjs';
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
  await page.getByText('ヒアリングの回答と補足を見る',{exact:true}).click();assert.equal(await page.locator('.cr-hearing-row').count(),11);
  await page.getByText('ヒアリングの回答と補足を見る',{exact:true}).click();
  await page.screenshot({path:`${out}/report-${width}.png`,fullPage:true});
 }
 const capture=await browser.newPage({viewport:{width:1200,height:1800},deviceScaleFactor:1});
 await capture.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0}${customerReportCss}${scopeReportCss}</style>${customerReportHtml(scan)}</html>`);
 await capture.screenshot({path:'public/result-sample.png',fullPage:true});await capture.close();
 for(const [name,change] of [['standard',()=>{}],['partial',row=>{row.result.coverage=false;row.result.good=[];row.result.completion={status:'partial'};}],['hearing',row=>{row.assessment.mode='hearing';}],['exposed',row=>{row.result.issues=[{id:'fixture-config',category:'公開ファイル',title:'検証用の公開ファイル',evidence:'架空の検出根拠',level:'high'}];}]]){
  const row=structuredClone(scan);change(row);await writeFile(`${out}/${name}.html`,reportDocumentHtml(row));
  const pdf=await generatePdf(row);assert.equal(pdf.subarray(0,4).toString(),'%PDF');await writeFile(`${out}/${name}.pdf`,pdf);
 }
 assert.deepEqual(errors,[]);console.log('PASS: required fields, exclusive choices, no contacts, 11 map items, 11 answers, 4 widths without overflow, 4 PDFs and sample screenshot. All API calls mocked.');
}finally{await browser.close();}
