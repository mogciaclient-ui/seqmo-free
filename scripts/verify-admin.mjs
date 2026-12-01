// Offline checks of login-free admin pages and same-origin guards. Data boundaries are fixtures.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {loadBindings,transform} from 'next/dist/build/swc/index.js';
import {chromium} from 'playwright';
import {defaults} from '../lib/db.mjs';
const root=process.cwd(),out=path.join(root,'.data/admin-preview'),require=createRequire(import.meta.url);
await mkdir(out,{recursive:true});await loadBindings();
const company='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',system='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',scan='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const now=Date.now();
globalThis.__adminFixture={companies:Array.from({length:53},(_,i)=>({id:i?`${company.slice(0,-2)}${String(i).padStart(2,'0')}`:company,name:`サンプル企業${i}`,referral:'紹介担当',updatedAt:now-i,archivedAt:i<3?now:undefined})),company:{id:company,name:'株式会社サンプル',archivedAt:now,deleteAfter:now+86400000},systems:[{id:system,companyId:company,name:'受発注管理',usageType:'自社開発システム',purpose:'顧客管理',url:''}],logs:[],scans:[],config:{...defaults,archivedRetentionDays:30},calls:0};
globalThis.__adminFixture.issueScan={id:scan,state:'completed',result:{date:new Date(now).toISOString(),issues:[{id:'example',title:'保護設定の確認',level:'medium',confidence:'確定',category:'公開設定',what:'設定を確認しました。',impact:'利用者への影響を確認してください。',fix:'管理担当者が設定を見直してください。',evidence:'架空の検証用根拠'}]}};
const stub=path.join(out,'fixtures.cjs');
await writeFile(stub,`const f=globalThis.__adminFixture;
exports.getScan=async()=>f.issueScan;
exports.firebaseConfigured=()=>true;
exports.listCompanies=async()=>f.companies;exports.companyDetails=async()=>({...f,company:f.company});
exports.dashboard=async tab=>tab==='settings'?f.config:tab==='home'?{scans:12}:f.scans;exports.settings=async()=>f.config;
`);
const sources=['app/ui.jsx','app/forms.jsx','app/assessment-forms.jsx','app/admin/list-controls.jsx','app/admin/page.jsx','app/admin/companies/page.jsx','app/admin/companies/[id]/page.jsx','app/scan/[id]/issues/[issueId]/page.jsx','app/scan/[id]/staff/page.jsx'];
const compiled=new Map(sources.map((file,i)=>[path.join(root,file),path.join(out,`${i}.cjs`)]));
for(const file of sources){
 let source=await readFile(path.join(root,file),'utf8');
 source=source.replace(/from (['"])([^'"]+)\1/g,(whole,quote,ref)=>{
   const absolute=ref.startsWith('.')?path.resolve(path.dirname(path.join(root,file)),ref):ref;
   if(ref==='next/headers' || /lib\/(staff-session|companies|auth|db)\.mjs$/.test(absolute))return `from '${stub}'`;
   return `from '${compiled.get(absolute) || compiled.get(absolute+'.jsx') || absolute}'`;
 });
 const output=await transform(source,{filename:file,jsc:{parser:{syntax:'ecmascript',jsx:true},transform:{react:{runtime:'automatic'}},target:'es2022'},module:{type:'commonjs'}});
 await writeFile(compiled.get(path.join(root,file)),output.code);
}
const {AppRouterContext}=require('next/dist/shared/lib/app-router-context.shared-runtime.js');
const router={push(){},replace(){},refresh(){},prefetch(){},back(){},forward(){}};
const css=await readFile(path.join(root,'app/globals.css'),'utf8');
const views={};
for(const [name,file,props] of [
 ['issue','app/scan/[id]/issues/[issueId]/page.jsx',{params:Promise.resolve({id:scan,issueId:'example'})}],
 ['home','app/admin/page.jsx',{searchParams:Promise.resolve({tab:'consult'})}],
 ['scans','app/admin/page.jsx',{searchParams:Promise.resolve({tab:'scans'})}],
 ['companies','app/admin/companies/page.jsx',{searchParams:Promise.resolve({page:'2'})}],
 ['deletion','app/admin/companies/[id]/page.jsx',{params:Promise.resolve({id:company})}],
 ['settings','app/admin/page.jsx',{searchParams:Promise.resolve({tab:'settings'})}],
]){
 const Page=require(compiled.get(path.join(root,file))).default;
 const markup=renderToStaticMarkup(React.createElement(AppRouterContext.Provider,{value:router},await Page(props)));
 views[name]=`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><body>${markup}</body></html>`;
 await writeFile(path.join(out,name+'.html'),views[name]);
}
const oldMemo=require(compiled.get(path.join(root,'app/scan/[id]/staff/page.jsx'))).default;
await assert.rejects(oldMemo({params:Promise.resolve({id:scan})}),error=>error.digest?.startsWith('NEXT_REDIRECT') && error.digest.includes(`/scan/${scan}/result`));
// Compile the real route with mutation boundaries replaced for no-cookie and origin checks.
const managementStub=path.join(out,'management.cjs');
await writeFile(managementStub,`exports.manageEntity=async()=>{globalThis.__adminFixture.calls++};`);
let routeSource=await readFile(path.join(root,'app/api/[...action]/route.js'),'utf8');
routeSource=routeSource.replace(/from (['"])([^'"]+)\1/g,(whole,quote,ref)=>{
 const absolute=ref.startsWith('.')?path.resolve(root,'app/api/[...action]',ref):ref;
 return `from '${/lib\/(auth|firebase)\.mjs$/.test(absolute)?stub:/lib\/admin-management\.mjs$/.test(absolute)?managementStub:absolute}'`;
});
const routeCode=await transform(routeSource,{filename:'route.js',jsc:{parser:{syntax:'ecmascript'},target:'es2022'},module:{type:'commonjs'}});
await writeFile(path.join(out,'route.cjs'),routeCode.code);
const {POST}=require(path.join(out,'route.cjs'));
const {NextRequest}=require('next/server');
for(const action of [['companies',company,'manage'],['systems',system,'manage']]){
 const request=(authenticated,origin='https://admin.invalid')=>new NextRequest(`https://admin.invalid/api/${action.join('/')}`,{method:'POST',headers:{'content-type':'application/json',origin,...(authenticated?{cookie:'seqmo_staff=test-staff'}:{})},body:JSON.stringify({action:'archive'})});
 assert.equal((await POST(request(false),{params:Promise.resolve({action})})).status,200);
 assert.equal((await POST(request(true,'https://other.invalid'),{params:Promise.resolve({action})})).status,403);
}
// Deprecated registration and notification endpoints must reject authenticated callers, too.
for(const action of [['scans',scan,'ask'],['scans',scan,'interview'],['scans',scan,'consult'],['admin','consult',`${scan}:${system}`],['admin','notifications',`${scan}:${system}`],['admin','notification-check']]) {
 const request=new NextRequest(`https://admin.invalid/api/${action.join('/')}`,{method:'POST',headers:{origin:'https://admin.invalid',cookie:'seqmo_staff=test-staff'},body:'{}'});
 assert.equal((await POST(request,{params:Promise.resolve({action})})).status,404);
}
assert.equal(globalThis.__adminFixture.calls,2);
const action=['companies',company,'manage'];
const success=await POST(new NextRequest('https://admin.invalid/api/'+action.join('/'),{method:'POST',headers:{origin:'https://admin.invalid',cookie:'seqmo_staff=test-staff'},body:JSON.stringify({action:'archive'})}),{params:Promise.resolve({action})});
assert.equal(success.status,200);assert.equal(globalThis.__adminFixture.calls,3);
if (process.argv.includes('--api-only')) { console.log('Login-free pages rendered, no-cookie mutation routes accepted, cross-origin mutations rejected, retired endpoints rejected. No Firebase writes.'); process.exit(0); }
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage();
 await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/seqmo-logo.png')return route.fulfill({body:await readFile(path.join(root,'public/seqmo-logo.png')),contentType:'image/png'});
   if(url.hostname==='admin.invalid' && views[url.pathname.slice(1)])return route.fulfill({body:views[url.pathname.slice(1)],contentType:'text/html'});
   return route.abort();
 });
 for(const name of Object.keys(views))for(const width of [390,1280]){
   await page.setViewportSize({width,height:950});await page.goto(`https://admin.invalid/${name}`);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${name} overflows at ${width}`);
   assert.equal(await page.locator('a[href*="/consult"], a[href*="tab=consult"], a[href*="tab=notifications"]').count(),0);
   assert.equal(await page.getByText('相談数',{exact:false}).count(),0);
   if(name==='issue'){assert.equal(await page.getByRole('heading',{name:'AIに聞く'}).count(),0);assert.equal(await page.getByRole('heading',{name:'どうする？'}).count(),1);assert.equal(await page.locator('input,textarea').count(),0);}
   if(name==='settings')assert.equal(await page.locator('[name=cacheMinutes],[name=questionLimit]').count(),0);
   if(name==='companies') {assert.equal(await page.locator('li').count(),25);assert.ok((await page.locator('body').innerText()).includes('53件 ／ 2 / 3ページ'));}
   if(name==='deletion')assert.equal(await page.getByRole('button',{name:'アーカイブ解除・削除予約取消'}).count(),1);
   await page.screenshot({path:path.join(out,`${name}-${width}.png`),fullPage:true});
 }
}finally{await browser.close();}
console.log('Admin checks passed: 6 views × 2 widths, native forms, pagination and login-free requests and same-origin route guards. Fixtures only; removed consultation/notification endpoints; no Firebase or external requests.');
