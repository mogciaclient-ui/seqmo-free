// Local-only UI verification. Every API mutation is intercepted.
import {chromium} from 'playwright';import assert from 'node:assert/strict';
const base=process.env.SEQMO_TEST_BASE || 'http://localhost:3001';
if(!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(base))throw Error('Local test origin required');
const browser=await chromium.launch({headless:true}),page=await browser.newPage({viewport:{width:1280,height:1050}});
const calls=[],cid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',sid='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',scan='cccccccc-cccc-4ccc-8ccc-cccccccccccc';let scans=0;
try{
 await page.route('**/api/**',async route=>{const request=route.request();if(request.method()!=='POST')return route.continue();const path=new URL(request.url()).pathname;calls.push({path,body:request.postDataJSON()});if(path==='/api/scans'){scans++;return route.fulfill({status:scans===1?503:202,json:scans===1?{error:'テスト用の一時的な受付エラー'}:{id:scan}});}return route.fulfill({json:{ok:true,id:path.startsWith('/api/companies')?cid:sid}});});
 await page.goto(base+'/feerhearing');const original=page.url(),tabs=page.getByRole('tab');await tabs.nth(1).click();assert.equal(page.url(),original);assert.equal(calls.length,0);
 for(const text of ['変更を保存する','システムを登録する','システムを登録すると','変更した回答は','ヒアリングのみ'])assert.ok(!(await page.locator('main').innerText()).includes(text));
 const submit=page.getByRole('button',{name:'無料診断を開始する',exact:true});await submit.click();assert.equal(await tabs.nth(0).getAttribute('aria-selected'),'true');assert.equal(calls.length,0);
 await page.locator('input[name=name]').fill('テスト企業');await page.locator('[data-panel=company]').getByLabel('その他',{exact:true}).check();await page.locator('textarea[name="hearingOther:securityMeasures"]').fill('端末監視');
 await tabs.nth(1).click();await page.locator('input[name=url]').fill('https://example.com/');await page.getByLabel('システム用途',{exact:true}).selectOption('その他');await page.locator('textarea[name="hearingOther:systemType"]').fill('予約サイト');
 await tabs.nth(0).click();assert.equal(await page.locator('input[name=name]').inputValue(),'テスト企業');await tabs.nth(1).click();assert.equal(await page.locator('input[name=url]').inputValue(),'https://example.com/');assert.equal(calls.length,0);
 for(const width of [1280,768,390,320]){await page.setViewportSize({width,height:1050});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`overflow ${width}`);if(width===1280||width===390)await page.screenshot({path:`/tmp/seqmo-unified-${width}.png`,fullPage:true});}
 await submit.click();assert.equal(calls.length,0);await page.locator('input[name=authorized]').check();await submit.click();await page.getByRole('alert').filter({hasText:'テスト用'}).waitFor();assert.equal(calls.length,3);
 assert.equal(calls[0].body.name,'テスト企業');assert.equal(calls[0].body.hearingOther.securityMeasures,'端末監視');assert.equal(calls[1].body.name,undefined);assert.equal(calls[1].body.hearingOther.systemType,'予約サイト');assert.equal(calls[2].body.authorized,true);assert.equal(calls[2].body.mode,'external');assert.equal(await page.getByLabel('診断方法',{exact:true}).count(),0);
 await submit.click();await page.waitForURL(`**/scan/${scan}`);assert.equal(calls[3].path,`/api/companies/${cid}`);assert.equal(calls[4].path,`/api/systems/${sid}`);assert.equal(calls.length,6);
 console.log('Passed: same-URL free tabs, drafts retained, required fields/consent, one submit, payloads, retry without duplicate records, four screen widths. All writes mocked.');
}finally{await browser.close();}
