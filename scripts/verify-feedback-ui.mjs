// Local-only visual regression check; all API requests are intercepted.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {customerReportHtml} from '../lib/customer-report.mjs';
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
 await page.locator('[name=contact]').fill('invalid-email');
 await page.getByRole('button',{name:'次へ：システム情報・診断'}).click();
 assert.equal(await page.getByRole('tab').first().getAttribute('aria-selected'),'true');
 await page.locator('[name=contact]').fill('test@example.com');
 await page.getByRole('button',{name:'次へ：システム情報・診断'}).click();
 assert.equal(await page.getByRole('tab').nth(1).getAttribute('aria-selected'),'true');
 assert.equal(await page.getByLabel('① システム用途',{exact:true}).isVisible(),true);
 const consent=await page.locator('.diagnosis-permission label').innerText();
 await page.getByRole('checkbox',{name:'設定ファイル・管理画面の公開チェックを行う（任意）'}).check();
 assert.equal(await page.locator('.diagnosis-permission label').innerText(),consent);
 const scan={url:'https://example.com',assessment:{company:{name:'サンプル株式会社',industry:'訪問介護'},system:{},companyHearing:{securityReview:'問題発生時のみ'},systemHearing:{age:'5〜10年',information:['個人情報'],businessImpact:'大きく影響する'}},result:{date:'2026-12-09',coverage:true,score:100,issues:[{id:'mail-spf-missing',category:'メール',level:'low',confidence:'確定',title:'SPFの設定が見つかりません',impact:'第三者によるなりすましに利用されるおそれがあります。',fix:'DNS管理者に送信の有無を確認。送信しない場合は v=spf1 -all と DMARC p=reject を設定してください。',evidence:'公開DNSに該当レコードなし'}],good:['HTTPS（TLSv1.3）で接続し、サーバーの証明書を検証できました。'],techs:[],expiries:[{kind:'domain',date:'2027-11-17'}]}};
 await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0} ${customerReportCss}</style>${customerReportHtml(scan)}</html>`);
 for(const width of [1280,390,320]){
  await page.setViewportSize({width,height:1000});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`result overflow at ${width}`);
  assert.equal(await page.getByText('要注意',{exact:true}).count(),1);
  assert.equal(await page.getByRole('link',{name:'MOGCIAに相談する・詳しい診断を申し込む'}).count(),0);
  await page.screenshot({path:`/tmp/seqmo-feedback-result-${width}.png`,fullPage:true});
  if(width===1280)await page.screenshot({path:new URL('../public/result-sample.png',import.meta.url).pathname,fullPage:false});
 }
 await page.setContent(`<!doctype html><html lang="ja"><meta charset="utf-8"><style>body{margin:0} ${customerReportCss}</style>${customerReportHtml(scan,{print:true})}</html>`);
 await page.pdf({path:'/tmp/seqmo-simplified-report.pdf',format:'A4',printBackground:true,margin:{top:'12mm',bottom:'12mm',left:'12mm',right:'12mm'}});
 assert.deepEqual(errors,[]);
 console.log('Passed: next-button validation, email validation, question numbering, stable consent, high-risk report without consultation links at 1280/390/320px; all API calls mocked.');
}finally{await browser.close();}
