// Local-only UI checks; every save request is mocked.
import fs from 'node:fs/promises';import path from 'node:path';import {createRequire} from 'node:module';import assert from 'node:assert/strict';
const require=createRequire(path.join(process.cwd(),'package.json')),{chromium}=require('playwright'),{transform,loadBindings}=require('next/dist/build/swc/index.js');
const root=process.cwd(),out=path.join(root,'.data/spec-verification'),base=process.env.SEQMO_TEST_BASE || 'http://127.0.0.1:3138';assert.match(base,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);await fs.mkdir(out,{recursive:true});await loadBindings();
const component=await transform(await fs.readFile('app/pdf-download.jsx','utf8'),{filename:'app/pdf-download.jsx',jsc:{parser:{syntax:'ecmascript',jsx:true},transform:{react:{runtime:'automatic'}},target:'es2022'}});await fs.writeFile(path.join(out,'pdf-client.js'),component.code);
await fs.writeFile(path.join(out,'entry.js'),`import React from 'react';import {createRoot} from 'react-dom/client';import {PdfDownload} from './pdf-client.js';createRoot(document.getElementById('pdf-test')).render(React.createElement(PdfDownload,{href:'/api/fixture-pdf'}));`);
await new Promise((resolve,reject)=>require('next/dist/compiled/webpack/webpack').webpack({mode:'development',devtool:false,entry:path.join(out,'entry.js'),output:{path:out,filename:'bundle.js'}},(err,stats)=>err?reject(err):stats.hasErrors()?reject(Error(stats.toString({all:false,errors:true}))):resolve()));
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[],calls=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base,{waitUntil:'networkidle'});
 const resolution=await page.locator('.landing-sample img').evaluate(async el=>{await el.decode();const source=new Image();source.src=el.currentSrc;await source.decode();return {pixels:source.naturalWidth,display:el.getBoundingClientRect().width};});assert.ok(resolution.pixels>=resolution.display);
 assert.ok(await page.locator('.landing-sample figcaption').isVisible());
 assert.ok(await page.locator('.landing-sample').evaluate(el=>el.firstElementChild.tagName==='FIGCAPTION'));
 assert.ok(await page.locator('.landing-footer').evaluate(el=>getComputedStyle(el).borderTopWidth==='1px'));
 await page.screenshot({path:'/tmp/seqmo-spec-home.png',fullPage:true});
 await page.goto(base+'/privacy');const privacy=await page.locator('main').innerText();assert.ok(!privacy.includes('担当者名'));assert.ok(!privacy.includes('運営設定により変更'));
 assert.equal((await page.goto(base+'/consultation')).status(),404);
 await page.goto(base+'/freehearing',{waitUntil:'networkidle'});
 assert.equal(await page.locator('[name=contact],[name=contactPerson]').count(),0);
 await page.locator('[name=name]').fill('保存しない検証');await page.getByRole('button',{name:'次へ：システム情報・診断'}).click();await page.locator('[name=url]').fill('https://example.com');await page.locator('[name=authorized]').check();
 let release;const held=new Promise(resolve=>release=resolve);
 await page.route('**/api/companies',async route=>{calls.push(route.request().postDataJSON());await held;await route.fulfill({status:503,json:{error:'検証用エラー'}});});
 await page.getByRole('button',{name:'無料診断を開始する',exact:true}).click();const status=page.getByRole('status');await status.waitFor();assert.ok(await status.evaluate(el=>Boolean(el.closest('.diagnosis-start'))));assert.equal(await status.getAttribute('class'),'entry-status');
 await page.screenshot({path:'/tmp/seqmo-spec-submitting.png',fullPage:true});assert.equal(calls.length,1);assert.equal(calls[0].contact,undefined);assert.equal(calls[0].contactPerson,undefined);release();await page.getByRole('alert').waitFor();
 await page.goto(base);await page.setContent('<div id="pdf-test"></div>');await page.addScriptTag({path:path.join(out,'bundle.js')});
 let pdfRelease;const pdfHeld=new Promise(resolve=>pdfRelease=resolve);let pdfCalls=0;
 await page.route('**/api/fixture-pdf',async route=>{pdfCalls++;await pdfHeld;await route.fulfill({headers:{'content-type':'application/pdf','content-disposition':`attachment; filename*=UTF-8''${encodeURIComponent('seQmo診断_テスト株式会社_20261210.pdf')}`},body:await fs.readFile('/tmp/seqmo-spec-general.pdf')});});
 const button=page.getByRole('button',{name:'PDFで保存',exact:true});await button.click();await page.getByRole('status').filter({hasText:'PDFを生成しています'}).waitFor();assert.ok(await page.getByRole('button',{name:'PDFを生成中…'}).isDisabled());await page.getByRole('button',{name:'PDFを生成中…'}).evaluate(el=>el.click());
 const download=page.waitForEvent('download');pdfRelease();assert.equal((await download).suggestedFilename(),'seQmo診断_テスト株式会社_20261210.pdf');assert.equal(pdfCalls,1);await page.getByRole('button',{name:'PDFで保存',exact:true}).waitFor();assert.deepEqual(errors,[]);
 console.log('Passed: caption order, styled footer, privacy, removed contacts, no consultation, in-card live status, one PDF request with busy state and Japanese filename. No live data written.');
}finally{await browser.close();}
