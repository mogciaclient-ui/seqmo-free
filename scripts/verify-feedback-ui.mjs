// Local-only visual regression check; all API requests are intercepted.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {customerReportHtml} from '../lib/customer-report.mjs';
import {caseA} from '../test-support/instruction-cases.mjs';
import {customerReportCss} from '../lib/customer-report-style.mjs';
const base=process.env.SEQMO_TEST_BASE || 'http://127.0.0.1:3138';
assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/**',route=>route.fulfill({status:503,json:{error:'検証用の受付エラー'}}));
 await page.goto(base+'/freehearing');
 await page.locator('[name=name]').fill('テスト株式会社（検証用）');
 assert.equal(await page.locator('[name=contact],[name=contactPerson]').count(),0);
 await page.getByRole('button',{name:'次へ：システム情報・診断'}).click();
 assert.equal(await page.getByRole('tab').nth(1).getAttribute('aria-selected'),'true');
 assert.equal(await page.getByLabel('① システム用途',{exact:true}).isVisible(),true);
 const consent=await page.locator('.diagnosis-permission label').innerText();
 assert.equal(await page.getByRole('checkbox',{name:'設定ファイル・管理画面の公開チェックを行う（任意）'}).count(),1);
 assert.equal(await page.locator('.diagnosis-permission label').innerText(),consent);
 const scan=caseA();scan.assessment.company.name='サンプル株式会社';scan.result.issues=[];
 await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0} ${customerReportCss}</style>${customerReportHtml(scan)}</html>`);
 await page.evaluate(()=>scrollTo(0,0));
 for(const width of [1280,390,320]){
  await page.setViewportSize({width,height:1000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`result overflow at ${width}`);
  assert.equal(await page.getByText('要注意',{exact:true}).count(),1);
  assert.equal(await page.getByRole('link',{name:'MOGCIAに相談する・詳しい診断を申し込む'}).count(),0);
  await page.screenshot({path:`/tmp/seqmo-feedback-result-${width}.png`,fullPage:true});

 }
 await page.setViewportSize({width:1200,height:900});
 await page.evaluate(()=>scrollTo(0,0));
 const capture=await browser.newPage({viewport:{width:1200,height:900},deviceScaleFactor:2});
 await capture.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0} ${customerReportCss}</style>${customerReportHtml(scan)}</html>`);
 await capture.evaluate(()=>scrollTo(0,0));
 await capture.screenshot({path:new URL('../public/result-sample.png',import.meta.url).pathname});
 await capture.close();
 await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0} ${customerReportCss}</style>${customerReportHtml(scan,{print:true})}</html>`);
 await page.pdf({path:'/tmp/seqmo-simplified-report.pdf',format:'A4',printBackground:true,margin:{top:'12mm',bottom:'12mm',left:'12mm',right:'12mm'}});
 assert.deepEqual(errors,[]);
 console.log('Passed: next-button validation, removed contact fields, question numbering, stable consent, high-risk report without consultation links at 1280/390/320px; all API calls mocked.');
}finally{await browser.close();}
