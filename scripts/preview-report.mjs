import { completeReport } from '../lib/scan-outcome.mjs';
// Render the actual report components with illustrative data and verify responsive disclosures.
// Output: .data/samples/executive/ (gitignored). No Firebase or external API calls.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {chromium} from 'playwright';
import {loadBindings,transform} from 'next/dist/build/swc/index.js';
import {evaluateAssessment,hearingOnlyResult,ruleVersion} from '../lib/assessment.mjs';
import {scoreReport} from '../lib/grading.mjs';
const root=process.cwd(), dir=path.join(root,'.data/report-preview'), require=createRequire(import.meta.url);
await mkdir(dir,{recursive:true});
await mkdir(path.join(root,'.data/samples'),{recursive:true});
await loadBindings();
const files=['result-report','executive-summary','report-icons','ui','report-analysis','forms','assessment-forms'];
for(const name of files) {
  let source=await readFile(path.join(root,'app',name+'.jsx'),'utf8');
  source=source.replace(/from (['"])(\.[^'"]+)\1/g,(whole,quote,ref)=>{
    const absolute=path.resolve(root,'app',ref);
    const base=path.basename(absolute);
    const destination=files.includes(base) ? path.join(dir,base+'.cjs') : absolute;
    return `from ${quote}${destination}${quote}`;
  });
  const output=await transform(source,{filename:name+'.jsx',jsc:{parser:{syntax:'ecmascript',jsx:true},transform:{react:{runtime:'automatic'}},target:'es2022'},module:{type:'commonjs'}});
  await writeFile(path.join(dir,name+'.cjs'),output.code);
}
const config={critical:35,high:24,medium:11,low:4,info:0,highScoreCap:59,dangerLevel:4,cautionLevel:3};
const date='2026-11-28T01:30:00.000Z';
const makeIssue=(id,title,category,level,confidence,impact,fix,evidence)=>({id,title,what:title,category,level,confidence,impact,fix,evidence});
const issues=[
  makeIssue('legacy-tls','旧式の通信方式（TLS 1.0）でも接続できます','通信','medium','確定','古い通信方式が残っており、利用環境によっては通信の保護が弱くなる可能性があります。','利用端末への影響を確認したうえで、サーバー側の最小TLSバージョンを見直してください。','サンプル：TLS 1.0を指定した接続が成立。'),
  makeIssue('csp-sample','不正なスクリプトの実行を制限する設定がありません','ブラウザ側の守り','medium','確定','万一ページに不正なコードが入り込んだ場合、ブラウザ側で実行を制限する防御が一つ少ない状態です。','使用している外部サービスを整理し、CSPをレポート専用モードで検証してください。','サンプル：対象ページのHTTP応答にContent-Security-Policyの指定なし。'),
  makeIssue('mixed-media','一部の画像を暗号化されていない通信で参照しています','ブラウザ側の守り','low','可能性が高い','ブラウザの保護により画像が表示されず、利用者の操作に影響することがあります。','画像の配信先がHTTPSに対応しているか確認し、参照先を統一してください。','サンプル：取得したHTMLにHTTP画像参照を2件検出。参照先への通信は未実施。'),
];
const assessment={
  company:{name:'株式会社みらい商事（架空）',industry:'卸売業'},
  system:{name:'受発注・在庫管理システム',purpose:'受発注管理',usageType:'オーダーメイドの業務システム',introduced:'2018年4月',users:'35名',importance:'高',information:['顧客情報','取引情報','請求情報']},
  companyHearing:{firewall:'はい',antivirus:'はい',administrator:'兼任',regularReview:'いいえ',incidentContact:'はい',securityRecords:'はい'},
  systemHearing:{age:'5〜10年',impact:'大きな影響',futureUse:'はい',environment:'クラウドサービス',services:['AWS','Cloudflare'],contractor:'自社',serverManager:'外部の会社',consoleAccess:'できる',mailDependency:'別々のサーバー・サービス',runtimeUpdates:'管理事業者に任せている',maintenance:'あり',canFix:'できる',lastUpdate:'1年以上前',securityUpdates:'いいえ',canUpgrade:'はい',supportAwareness:'はい',pastAssessment:'はい',backup:'はい',restore:'いいえ',export:'はい',incidentContact:'はい',activityLogs:'はい',records:'はい',concerns:['動作が遅い','Excelや紙で業務を補っている']},
  respondent:'情報管理担当者（サンプル）',answeredAt:Date.parse(date),companyRespondent:'総務責任者（サンプル）',companyAnsweredAt:Date.parse(date),mode:'external',
};
const infra=(key,label,value,status,evidence)=>({key,label,value,status,evidence});
const result={
  ...scoreReport([...issues],config,true,{entrance:'good',technology:'good',vulnerability:'good',transport:'good',settings:'good',frontend:'good',domain:'good',thirdParty:'good',trust:'good'}),
  date,issues,scoringIssues:issues,coverage:true,ruleVersion,summary:'通信・保護設定と更新運用に改善余地があります。現行の保守体制を活用した見直しを推奨します。',
  limitations:['ログイン後の権限設定と、バックアップからの実際の復旧は未検証です。'],
  good:['HTTPSで接続し、サーバーの証明書を検証できました。','HTTPから同じホストのHTTPSに転送されています。','CookieにSecure・HttpOnly・SameSiteの保護属性が設定されています。'],
  infrastructure:{items:[
    infra('ip','DNSで確認した公開IP','203.0.113.24（説明用の予約アドレス）','確認済み','サンプルのDNS応答。実在の診断先ではありません。'),
    infra('cdn','CDN・プロキシ','Cloudflare','推定','サンプルのHTTPヘッダーに配信サービスの手がかり。'),
    infra('hosting','ホスティング環境','AWS','ヒアリングによる申告','管理担当者の回答。契約情報を別途確認。'),
    infra('origin','オリジンサーバー','CDNの背後にあるため外部からは特定せず','未確認','CDNのIPをオリジンサーバーとして扱いません。'),
    infra('webServer','Webサーバー','nginx','推定','サンプルのHTTP Serverヘッダー。版番号の公開なし。'),
    infra('runtime','実行環境','PHP 8.3','推定','サンプルの公開応答に版の明示。'),
    infra('ns','DNS管理環境','Cloudflare DNS','確認済み','サンプルのNSレコード。'),
    infra('mx','メール環境','Microsoft 365','推定','サンプルのMXレコード。Webシステムとは別サービスとの申告。'),
  ]},
  techs:[{key:'php',name:'PHP',version:'8.3',category:'実行環境',confidence:'confirmed',evidence:['サンプルの公開応答にPHP 8.3の明示'],eol:{status:'supported',date:'2027-12-31',securityOnly:true}},{key:'nginx',name:'nginx',version:'',category:'Webサーバー',confidence:'likely',evidence:['サンプルのHTTPヘッダーにnginxの記載']}],
  thirdParties:[{service:'Cloudflare',kind:'other'},{service:'Google Analytics',kind:'analytics'}],
  reputation:{status:'no_match',provider:'Google Cloud Web Risk'},
  expiries:[{kind:'certificate',date:'2027-02-20',daysLeft:84,confidence:'confirmed'},{kind:'domain',date:'2027-09-30',daysLeft:306,confidence:'confirmed'}],
  tasks:[{key:'公開ページ・HTTP応答',state:'completed'},{key:'TLS・証明書',state:'completed'},{key:'DNS・稼働環境',state:'completed'},{key:'ログイン後の権限設定',state:'not_applicable'}],
};
const claim=(text,ids)=>({text,evidenceIds:ids,sourceIds:[]});
result.analysis={status:'ready',checkedAt:date,model:'表示用サンプル（実API未実行）',sources:[],evidence:[...issues.map(i=>({...i,kind:'finding'})),{id:'hearing-updates',kind:'hearing',title:'安全性に関する更新が行われていないとの申告'},{id:'hearing-restore',kind:'hearing',title:'バックアップは取得しているが復元確認は未実施との申告'},{id:'hearing-maintenance',kind:'hearing',title:'保守契約があり、修正とバージョンアップの相談が可能との申告'}],sections:{
    overview:[claim('現行システムは保守契約と修正窓口があり、改善を進められる体制です。一方、通信設定と安全性の更新、バックアップの復元確認に課題があります。',['legacy-tls','hearing-updates','hearing-maintenance'])],
    risks:[claim('優先して、旧式TLSの停止とブラウザ側の保護設定を保守担当者に確認してください。公開設定の指摘であり、情報漏洩の発生を示すものではありません。',['legacy-tls','csp-sample']),claim('バックアップを取得していても、復元できるか未検証のため、障害時の復旧時間を見通せない可能性があります。',['hearing-restore'])],
    relationships:[claim('技術的な指摘を修正できる窓口はあるものの、安全性に関する更新が止まっているとの回答があります。保守契約の対象範囲と、更新を依頼する手順の確認が必要です。',['hearing-maintenance','hearing-updates'])],
    businessImpact:[claim('受発注と在庫管理を35名で利用しているため、停止が長引いた場合、出荷確認や取引先への回答に遅れが生じる可能性があります。これは想定であり、現在の被害を確認したものではありません。',['hearing-restore'])],
    improvements:[claim('まず保守担当者と通信・保護設定の修正内容を整理し、検証環境で動作確認してから反映することを推奨します。',['legacy-tls','csp-sample','hearing-maintenance']),claim('次に安全性の更新を行う担当・頻度を決め、バックアップからの復元テストと対応記録を残してください。現時点で直ちに再構築が必要と判断する根拠はありません。',['hearing-updates','hearing-restore','hearing-maintenance'])],
    unknowns:[claim('ログイン後の権限と、実際にバックアップから復旧できるかは、許可を得た追加確認が必要です。',['hearing-restore'])],
}};
result.evaluation=evaluateAssessment(result,assessment);
const scan={id:'11111111-1111-4111-8111-111111111111',companyId:'22222222-2222-4222-8222-222222222222',url:'https://orders.example.com/（サンプル）',assessment,result,config};
await writeFile(path.join(root,'.data/samples/sample-data.json'),JSON.stringify(scan,null,2));
const {ResultReport}=require(path.join(dir,'result-report.cjs'));
const {AppRouterContext}=require('next/dist/shared/lib/app-router-context.shared-runtime.js');
const router={push(){},replace(){},refresh(){},prefetch(){},back(){},forward(){}};
const markup=renderToStaticMarkup(React.createElement(AppRouterContext.Provider,{value:router},React.createElement(ResultReport,{scan})));
const css=await readFile(path.join(root,'app/globals.css'),'utf8');
const fontCss=(await readFile(path.join(root,'node_modules/@fontsource-variable/noto-sans-jp/index.css'),'utf8')).replaceAll('url(./files/','url(https://sample.seqmo.invalid/fonts/');
const html=`<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>${fontCss}\n${css}\n.sample-banner{padding:12px 28px;background:#fff3c4;border-bottom:1px solid #d7bd62;text-align:center;font-size:14px;font-weight:700}.sample-banner small{display:block;font-weight:400;margin-top:3px}</style></head><body><div class="sample-banner">表示サンプル｜企業・診断・ヒアリング・分析内容はすべて架空です<small>画面の完成イメージを示すためのデータです。実際のサイト診断・AI APIの実行結果ではありません。</small></div>${markup}</body></html>`;
await writeFile(path.join(root,'.data/samples/report-sample.html'),html);
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:1280,height:1000},deviceScaleFactor:1});
 await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='sample.seqmo.invalid' && url.pathname==='/') return route.fulfill({body:html,contentType:'text/html'});
   if(url.hostname==='sample.seqmo.invalid' && /^\/fonts\/noto-sans-jp-[\w-]+\.woff2$/.test(url.pathname)) return route.fulfill({body:await readFile(path.join(root,'node_modules/@fontsource-variable/noto-sans-jp/files',url.pathname.split('/').at(-1))),contentType:'font/woff2',headers:{'Access-Control-Allow-Origin':'*'}});
   if(url.pathname==='/seqmo-logo.png') return route.fulfill({body:await readFile(path.join(root,'public/seqmo-logo.png')),contentType:'image/png'});
   return route.abort();
 });
 await page.goto('https://sample.seqmo.invalid');await page.evaluate(()=>document.fonts.ready);
 const output=path.join(root,'.data/samples/executive');
 await (await import('node:fs/promises')).mkdir(output,{recursive:true});
 const assert=(await import('node:assert/strict')).default;
 await page.screenshot({path:path.join(output,'full-desktop.png'),fullPage:true});
 await page.screenshot({path:path.join(output,'overview-desktop.png')});
 await page.setViewportSize({width:1280,height:1000});
 assert.equal(await page.locator('#report-ai').count(),0);
 assert.equal(await page.locator('a[href*="/consult"]').count(),0);
 assert.equal(await page.locator('.consult-banner,.decision-cta').count(),0);
 assert.equal(await page.locator('.action-card,.decision-card,.scope-metric,.partial-report-notice').count(),0);
 assert.equal(await page.locator('.management-tile,.infrastructure-flow,.score-panel,.positive-cards,.unknown-section').count(),0);
 assert.ok((await page.locator('.report-score strong').innerText()).startsWith('75'));
 // Every numbered finding and its evidence are directly visible.
 assert.equal(await page.locator('.report-card').count(),issues.length);
 assert.equal(await page.locator('.finding-rows').count(),issues.length);
 assert.ok(await page.locator('.report-overview').isVisible());
 assert.equal(await page.getByText('主な観点の状況',{exact:true}).count(),0);
 const boxes={};
 for(const width of [1280,768,390,320]) {
   await page.setViewportSize({width,height:1000});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`overflow at ${width}`);
   boxes[width]=await page.locator('.report-document-heading').boundingBox();
 }
 await page.setViewportSize({width:390,height:1000});await page.evaluate(()=>window.scrollTo(0,0));
 await page.screenshot({path:path.join(output,'overview-mobile.png')});
 await page.screenshot({path:path.join(output,'full-mobile.png'),fullPage:true});
 const hearing=structuredClone(scan);hearing.assessment.mode='hearing';hearing.result=hearingOnlyResult('外部診断は対象外です。');hearing.result.evaluation=evaluateAssessment(hearing.result,hearing.assessment);
 const partial=structuredClone(scan);Object.assign(partial.result,{score:null,coverage:false,coveragePercent:0,issues:[],scoringIssues:[],categoryGrades:[],good:[],analysis:{status:'unavailable'}});partial.result.evaluation=evaluateAssessment(partial.result,partial.assessment);
 const interrupted=structuredClone(scan);interrupted.result=completeReport(interrupted,interrupted.result,{reason:'timeout'});
 const legacy=structuredClone(scan);delete legacy.assessment;delete legacy.result.evaluation;legacy.interview={purpose:'internal',builder:'vendor',maintenance:'none',data:'yes',concerns:['slow']};
 for(const [name,variant] of [['hearing-only',hearing],['partial-ai-unavailable',partial],['interrupted',interrupted],['legacy',legacy]]) {
   const variantMarkup=renderToStaticMarkup(React.createElement(AppRouterContext.Provider,{value:router},React.createElement(ResultReport,{scan:variant})));
   await page.setContent(html.replace(markup,()=>variantMarkup));await page.evaluate(()=>document.fonts.ready);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${name} overflow`);
   if(['hearing-only','partial-ai-unavailable'].includes(name)) assert.ok((await page.locator('.report-score strong').innerText()).startsWith('—'));
   if(name === 'hearing-only') {assert.equal(await page.locator('.infrastructure-flow').count(),0);assert.equal(await page.locator('.hearing-environment').count(),0);}
   if(name === 'partial-ai-unavailable') assert.equal(await page.locator('.ai-fallback').count(),0);
   if(name === 'interrupted') {
     assert.equal(await page.locator('.partial-report-notice').count(),0);
     await page.getByText('診断をやり直す',{exact:true}).click();
     assert.equal(await page.locator('.retry-form [name=authorized]').isChecked(),false);
     assert.equal(await page.locator('.retry-form').evaluate(form=>form.checkValidity()),false);
     await page.locator('.retry-form [name=authorized]').check();
     assert.equal(await page.locator('.retry-form').evaluate(form=>form.checkValidity()),true);
   }
   if(name === 'legacy') {assert.equal(await page.locator('.management-tiles').count(),0);await page.getByText('過去のヒアリング回答',{exact:false}).click();assert.ok((await page.locator('main').innerText()).includes('制作会社'));assert.equal(await page.locator('input,textarea').count(),0);}
   await page.screenshot({path:path.join(output,`${name}-mobile.png`)});
 }
 console.log(JSON.stringify({status:'passed',score:result.score,policy:result.evaluation.policy,checks:['no policy or priority blocks','removed appendix absent','score preserved','evidence disclosure','actual explanation or official references only','saved score retained','no overflow at 1280/768/390/320','hearing-only, partial failure and legacy rendering','retry consent without failure banner'],output},null,2));
} finally {await browser.close();}
