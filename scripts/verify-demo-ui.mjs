// Local-only browser checks. All diagnostic API writes are mocked.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { demoPreset } from '../lib/demo-preset.mjs';
const base=process.env.SEQMO_TEST_BASE || 'http://127.0.0.1:3137';
assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[],calls=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/api/**',async route=>{
  const request=route.request();assert.equal(request.method(),'POST');
  const path=new URL(request.url()).pathname;calls.push({path,body:request.postDataJSON()});
  if(path==='/api/scans')return route.fulfill({status:503,json:{error:'説明用テストの受付エラー'}});
  return route.fulfill({json:{id:path==='/api/companies'?'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa':'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}});
 });
 await page.goto(base+'/1');
 await page.getByRole('link',{name:'無料診断を開始する'}).click();
 await page.waitForURL('**/1/freehearing');
 assert.equal(await page.getByText('説明用ページです。',{exact:false}).count(),0);
 assert.equal(await page.getByRole('button',{name:'入力例を反映',exact:true}).isVisible(),false);
 await page.getByRole('tab').nth(1).click();
 assert.equal(await page.locator('.demo-start-actions button').count(),2);
 await page.getByRole('button',{name:'入力例を反映',exact:true}).click();
 await page.getByRole('tab').nth(0).click();
 assert.equal(await page.locator('[name=name]').inputValue(),demoPreset.company.name);
 assert.equal(await page.locator('[name=industry]').inputValue(),demoPreset.company.industry);
 assert.equal(await page.locator('[name="hearing:itStaff"]').inputValue(),'専任担当者');
 assert.equal(await page.getByRole('checkbox',{name:'特になし',exact:true}).isChecked(),true);
 await page.getByRole('tab').nth(1).click();
 assert.equal(await page.locator('[name=url]').inputValue(),demoPreset.system.url);
 for(const [key,value] of Object.entries(demoPreset.system.hearing)){
  if(Array.isArray(value))for(const v of value)assert.equal(await page.locator(`input[name="hearing:${key}"]`).evaluateAll((els,value)=>els.some(el=>el.checked&&el.value===value),v),true);
  else assert.equal(await page.locator(`[name="hearing:${key}"]`).inputValue(),value);
 }
 assert.equal(await page.locator('[name=authorized]').isChecked(),false);
 const submit=page.getByRole('button',{name:'無料診断を開始する',exact:true});
 await submit.click();assert.equal(calls.length,0);
 await page.locator('[name=authorized]').check();await submit.click();
 await page.getByRole('alert').filter({hasText:'説明用テスト'}).waitFor();
 assert.equal(calls.length,3);
 assert.deepEqual(calls[0].body.hearing,demoPreset.company.hearing);
 assert.deepEqual(calls[1].body.hearing,demoPreset.system.hearing);
 assert.equal(calls[1].body.url,demoPreset.system.url);
 assert.equal(calls[2].body.authorized,true);
 for(const width of [1280,390]){
  await page.setViewportSize({width,height:1000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await page.screenshot({path:`/tmp/seqmo-demo-${width}.png`,fullPage:true});
 }
 await page.getByRole('tab').nth(0).click();
 await page.locator('[name=name]').fill('変更');
 await page.getByRole('tab').nth(1).click();
 await page.getByRole('button',{name:'入力例を反映',exact:true}).click();
 await page.getByRole('tab').nth(0).click();
 assert.equal(await page.locator('[name=name]').inputValue(),'seQmo.');
 await page.goto(base+'/freehearing');assert.equal(await page.getByRole('button',{name:'入力例を反映',exact:true}).count(),0);
 assert.deepEqual(errors,[]);
 console.log('Passed demo autofill, all preset answers and URL, manual permission, API payloads, resetting edits, desktop/mobile and unchanged normal entry. All writes mocked.');
}finally{await browser.close();}
