// Real client components, isolated router and network; no database or live scan.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {transform,loadBindings} from 'next/dist/build/swc/index.js';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),root=process.cwd(),out=path.join(root,'.data/demo-verification');
await mkdir(out,{recursive:true});
await loadBindings();
const sources=['app/forms.jsx','app/diagnosis-entry.jsx','app/assessment-forms.jsx','app/assessment-tabs.jsx','app/additional-inspection.jsx'];
const compiled=new Map(sources.map((file,i)=>[path.join(root,file),path.join(out,`${i}.js`)]));
await writeFile(path.join(out,'router.js'),'export const useRouter=()=>window.__router;');
for(const file of sources){
 let source=await readFile(path.join(root,file),'utf8');
 source=source.replace(/from (['"])([^'"]+)\1/g,(whole,quote,ref)=>{
  const absolute=ref.startsWith('.')?path.resolve(root,path.dirname(file),ref):ref;
  return `from ${JSON.stringify(ref==='next/navigation'?path.join(out,'router.js'):compiled.get(absolute+'.jsx') || absolute)}`;
 });
 const result=await transform(source,{filename:file,jsc:{parser:{syntax:'ecmascript',jsx:true},transform:{react:{runtime:'automatic'}},target:'es2022'}});
 await writeFile(compiled.get(path.join(root,file)),result.code);
}
await writeFile(path.join(out,'entry.js'),`import React from 'react';import {createRoot} from 'react-dom/client';import {Progress} from './0.js';import {DiagnosisEntry} from './1.js';window.__router={push:path=>window.__navigations.push(path),replace:path=>window.__navigations.push(path)};window.__navigations=[];createRoot(document.getElementById('root')).render(window.__normal?React.createElement(DiagnosisEntry):window.__replay?React.createElement(Progress,{id:'saved',url:'https://www.seqmo.net/',initialState:'running',initialStep:0,replay:true,resultHref:'/1/result'}):React.createElement(DiagnosisEntry,{demo:true,savedDemo:true}));`);
const webpack=require('next/dist/compiled/webpack/webpack').webpack;
await new Promise((resolve,reject)=>webpack({mode:'development',devtool:false,entry:path.join(out,'entry.js'),output:{path:out,filename:'bundle.js'}},(error,stats)=>error?reject(error):stats.hasErrors()?reject(Error(stats.toString({all:false,errors:true}))):resolve()));
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage(),requests=[],errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{requests.push(route.request().url());return route.abort();});
 await page.setContent('<div id="root"></div>');await page.addScriptTag({path:path.join(out,'bundle.js')});
 await page.getByRole('tab').nth(1).click();
 await page.getByRole('button',{name:'入力例を反映',exact:true}).click();await page.locator('[name=authorized]').check();
 await page.getByRole('button',{name:'無料診断を開始する',exact:true}).click();
 await page.waitForFunction(()=>window.__navigations.includes('/1/progress'));
 assert.deepEqual(requests,[]);
 // Mount the same Progress component in replay mode, then advance its timer.
 await page.reload();await page.clock.install();await page.setContent('<div id="root"></div>');
 await page.evaluate(()=>{window.__replay=true;});await page.addScriptTag({path:path.join(out,'bundle.js')});
 await page.getByText('完了すると自動で結果画面に切り替わります。',{exact:false}).waitFor();
 assert.equal(await page.getByRole('button',{name:'診断を中止'}).count(),0);
 await page.clock.runFor(6500);
 await page.waitForFunction(()=>window.__navigations.includes('/1/result'));
 assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
 // Normal entry: optional inspection requires DNS proof and consent, URL edits invalidate it.
 await page.reload();await page.setContent('<div id="root"></div>');
 await page.evaluate(()=>{
  window.__normal=true;window.__requests=[];
  window.fetch=async(path,options)=>{
   window.__requests.push({path,body:JSON.parse(options.body)});
   if(path==='/api/inspection-permissions')return Response.json({id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',secret:'a'.repeat(64),recordName:'_seqmo-verification.example.com',recordValue:'seqmo-verification=sample'});
   if(path.includes('/verify'))return Response.json({ok:true});
   if(path.startsWith('/api/companies'))return Response.json({id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'});
   if(path.startsWith('/api/systems'))return Response.json({id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc'});
   return Response.json({error:'検証用の停止'},{status:422});
  };
 });
 await page.addScriptTag({path:path.join(out,'bundle.js')});
 await page.locator('[name=name]').fill('検証企業');await page.getByRole('tab').nth(1).click();await page.locator('[name=url]').fill('https://example.com/');await page.locator('[name=authorized]').check();
 await page.getByRole('checkbox',{name:'公開サービス・ファイルの追加検査を行う（任意）',exact:true}).check();
 assert.equal(await page.locator('[name=authorized]').isChecked(),false);
 await page.getByRole('button',{name:'無料診断を開始する',exact:true}).click();assert.equal(await page.evaluate(()=>window.__requests.length),0);
 await page.locator('[name=authorized]').check();
 await page.getByRole('button',{name:'無料診断を開始する',exact:true}).click();await page.getByText('検証用の停止',{exact:true}).waitFor();
 const declared=await page.evaluate(()=>window.__requests);assert.equal(declared.length,3);assert.equal(declared[2].path,'/api/scans');assert.equal(declared[2].body.inspection.authorizationMethod,'declaration');assert.equal(declared[2].body.inspection.consented,true);assert.equal(declared[2].body.inspection.permission,undefined);assert.ok(!declared.some(r=>r.path.includes('inspection-permissions')));
 await page.locator('summary').filter({hasText:'DNSで管理権限を確認する場合'}).click();
 await page.getByRole('checkbox',{name:'DNSによる管理権限の確認を使う',exact:true}).check();assert.equal(await page.locator('[name=authorized]').isChecked(),false);
 await page.locator('[name=authorized]').check();
 await page.getByRole('button',{name:'無料診断を開始する',exact:true}).click();await page.getByText('DNSによる管理権限の確認を完了するか、DNS確認の選択を外してください。',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.__requests.length),3);
 await page.getByRole('button',{name:'管理権限の確認を始める',exact:true}).click();await page.getByText('_seqmo-verification.example.com',{exact:true}).waitFor();
 await page.getByRole('button',{name:'DNS設定を確認する',exact:true}).click();await page.getByText('DNSによる管理権限を確認しました。',{exact:true}).waitFor();
 await page.getByRole('button',{name:'無料診断を開始する',exact:true}).click();await page.getByText('検証用の停止',{exact:true}).waitFor();
 const verified=await page.evaluate(()=>window.__requests);assert.equal(verified.length,8);assert.equal(verified[7].body.inspection.authorizationMethod,'dns');assert.ok(verified[7].body.inspection.permission.id);
 await page.locator('[name=url]').fill('https://other.example/');
 assert.equal(await page.getByRole('checkbox',{name:'公開サービス・ファイルの追加検査を行う（任意）',exact:true}).isChecked(),false);
 assert.equal(await page.getByRole('button',{name:'DNS設定を確認する',exact:true}).count(),0);
 assert.deepEqual(errors,[]);
 console.log('Passed: saved hearing submits directly to replay, progress reaches saved result, zero network/API requests and no cancellation. Real client components; DNS-free declared permission, optional DNS verification, scope consent reset and URL invalidation verified.');
}finally{await browser.close();}
