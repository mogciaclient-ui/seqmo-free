import test from 'node:test';
import assert from 'node:assert/strict';
import {scopeReport} from '../lib/scope-report.mjs';
import {reportRules} from '../lib/report-rules.mjs';
import {customerReport,customerReportHtml} from '../lib/customer-report.mjs';
import {reportHtml} from '../lib/pdf.mjs';
import {completeReport} from '../lib/scan-outcome.mjs';
import {companyQuestions,systemQuestions,hearingVersion} from '../lib/assessment-schema.mjs';
import {parseAnswers,assessmentContext} from '../lib/assessment.mjs';
import {classifyIndustryReport} from '../lib/industry-classification.mjs';
import {industryCache} from '../lib/industry-cache.mjs';
import {memoryFirestore} from '../test-support/memory-firestore.mjs';
import {scopeFixture,hospitalReviewFixture} from '../test-support/scope-sample.mjs';
const state=(scan,key)=>scopeReport(scan).items.find(i=>i.key===key).status;
test('version 4 has 11 questions, removed options, and server-enforced required answers',()=>{
 assert.equal(hearingVersion,4);assert.equal(companyQuestions.length+systemQuestions.length,11);
 assert.ok(!companyQuestions.some(q=>q.key==='securityReview'));
 assert.deepEqual(companyQuestions[0].options,['UTM・ファイアウォール','ウイルス対策ソフト','バックアップ','特になし','不明']);
 assert.ok(!systemQuestions.find(q=>q.key==='information').options.includes('その他'));
 for(const questions of [companyQuestions,systemQuestions])for(const q of questions.filter(q=>q.required)){
  const valid=Object.fromEntries(questions.filter(q=>q.required).map(q=>[q.key,q.multiple?[q.options[0]]:q.options[0]]));
  for(const value of [undefined,'',[], '未確認','該当しない'])assert.throws(()=>parseAnswers({...valid,[q.key]:value},questions));
  assert.doesNotThrow(()=>parseAnswers(valid,questions));
 }
});
test('document example scores 41 and all 11 map items are counted exactly once',()=>{
 const v=scopeReport(scopeFixture());assert.equal(v.score,41);assert.equal(v.publicScore,35);assert.equal(v.internalScore,6);assert.equal(v.label,'要対応');
 assert.equal(v.items.length,11);assert.equal(v.counts.good+v.counts.bad+v.counts.unknown,11);assert.equal(v.publicItems.length,6);assert.equal(v.internalItems.length,5);
 assert.equal(v.items.find(i=>i.key==='cms').points,0);assert.equal(v.items.find(i=>i.key==='vendor').area,'internal');
 assert.ok(v.items.find(i=>i.key==='manager').detail.includes('長期利用'));assert.ok(v.items.find(i=>i.key==='support').detail.includes('IT担当者なし'));
});
test('technical failures and missing old answers remain unknown; domain boundary uses report date',()=>{
 const scan=scopeFixture();scan.result.coverage=false;scan.result.good=[];scan.result.expiries=[];
 for(const key of ['transport','browser','domain','inspection','cms','vendor','location'])assert.equal(state(scan,key),'unknown');
 scan.result.coverage=true;scan.result.issues=[{id:'headers',evidence:'HTTPS応答で未検出の設定: HSTS、Referrer-Policy'}];
 assert.equal(state(scan,'browser'),'bad');assert.ok(scopeReport(scan).items.find(i=>i.key==='browser').detail.includes('5項目中3項目'));
 scan.result.expiries=[{kind:'domain',date:'2027-03-21'}];assert.equal(state(scan,'domain'),'good');scan.result.expiries[0].date='2027-03-20';assert.equal(state(scan,'domain'),'bad');
 scan.assessment.mode='hearing';assert.equal(state(scan,'browser'),'unknown');assert.equal(state(scan,'domain'),'unknown');
});
test('hearing rules implement all answer states and unknown differs from unanswered',()=>{
 const scan=scopeFixture(),s=scan.assessment.systemHearing;
 for(const v of ['特になし','不明','バックアップ']){scan.assessment.companyHearing.securityMeasures=[v];assert.equal(state(scan,'network'),'bad');}
 scan.assessment.companyHearing.securityMeasures=['UTM・ファイアウォール'];assert.equal(state(scan,'network'),'good');
 for(const [key,field,values,expected] of [['manager','manager',['自社','制作・開発会社','その他の外部業者'],'good'],['manager','manager',['管理者不在','不明'],'bad'],['maintenance','securityMaintenance',['定期的に実施'],'good'],['maintenance','securityMaintenance',['必要に応じて実施','実施していない','不明'],'bad'],['support','incidentSupport',['保守契約あり','都度依頼可能'],'good'],['support','incidentSupport',['相談先のみあり','対応先なし','不明'],'bad'],['vendor','vendorContact',['つく'],'good'],['vendor','vendorContact',['つかない'],'bad'],['vendor','vendorContact',['分からない'],'unknown'],['location','serverLocation',['社内のサーバー'],'bad'],['location','serverLocation',['レンタルサーバー','分からない'],'unknown']])for(const value of values){s[field]=value;assert.equal(state(scan,key),expected,`${field}: ${value}`);}
});
test('certificate errors and exposed configuration force action even above 80',()=>{
 const scan=scopeFixture();Object.assign(scan.assessment.companyHearing,{securityMeasures:['UTM・ファイアウォール']});Object.assign(scan.assessment.systemHearing,{manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり',vendorContact:'つく'});
 scan.result.extendedChecks={inspection:{status:'completed',items:[{key:'/.env',status:'未検出'}]}};assert.equal(scopeReport(scan).score,97);assert.equal(scopeReport(scan).label,'安心');
 scan.result.issues=[{id:'certificate',level:'high'}];assert.equal(scopeReport(scan).score,82);assert.equal(scopeReport(scan).label,'要対応');
 scan.result.issues=[{id:'config-file',category:'公開ファイル',level:'high',confidence:'確定'}];assert.equal(scopeReport(scan).score,87);assert.equal(scopeReport(scan).label,'要対応');
 scan.result.extendedChecks.inspection.status='partial';scan.result.extendedChecks.inspection.items[0].status='未確認';assert.equal(state(scan,'inspection'),'bad');scan.result.issues=[];assert.equal(state(scan,'inspection'),'unknown');
});
test('priorities, analogy and actions share one rule table, support partner and freeze at reception',()=>{
 const scan=scopeFixture(),before=structuredClone(scan);const v=scopeReport(scan);assert.equal(v.priority.key,v.actions[0].key);assert.equal(v.priority.key,'support');assert.ok(v.analogy.includes('鍵屋'));assert.ok(v.actions.length<=3);assert.deepEqual(scan,before);
 const partner=scopeReport(scan,{rules:reportRules('support-center')});assert.equal(partner.priority.key,'network');
 const context=assessmentContext({id:'company',name:'企業',hearingVersion:4},{id:'system',companyId:'company',url:'https://example.com/',hearingVersion:4},{mode:'hearing'},{});assert.ok(context.reportRulesSnapshot);assert.notEqual(context.reportRulesSnapshot,reportRules());
 const rules=structuredClone(reportRules());for(const [score,label] of [[80,'安心'],[79,'要注意'],[50,'要注意'],[49,'要対応']]){const fixture=scopeFixture();rules.items=rules.items.map(i=>({...i,points:i.key==='transport'?score:0}));assert.equal(scopeReport(fixture,{rules}).label,label);}
});
test('web, PDF and stored score agree, sections follow requested order, and sharing is safe',()=>{
 const scan=scopeFixture();scan.result=completeReport(scan,scan.result);assert.equal(scan.result.score,41);assert.equal(customerReport(scan).score,41);
 for(const html of [customerReportHtml(scan),reportHtml(scan)]){
  const headings=['診断の結論','今回いちばん優先したいこと','ヒアリングの回答と補足','できていること','今の状態を例えると','今回の診断で見た範囲','なぜ社内まで関係するのか','件数のまとめ','結局、何をすればいいか','この結果をPDFで保存してください'];
  let at=-1;for(const title of headings){const next=html.indexOf(title,at+1);assert.ok(next>at,title);at=next;}
  assert.ok(html.includes('41'));assert.ok(!html.includes('AI分析'));
 }
 for(const answer of ['つく','つかない','分からない']){
  scan.assessment.systemHearing.vendorContact=answer;const html=customerReportHtml(scan);
  assert.ok(html.includes(answer==='つく'?'PDFで保存して送る':'PDFで保存'));
  assert.doesNotMatch(html,/相談する<|準備中|CONTACT US|cr-share-secondary/);
 }
 scan.assessment.company.name='<script>alert(1)</script>';assert.ok(!customerReportHtml(scan).includes('<script>'));
});
test('industry classification persists normalized categories and only sends industry data',async()=>{
 const db=memoryFirestore(),cache=industryCache(db),scan=scopeFixture();scan.assessment.company.industry='訪問介護';let calls=0;
 const options={assessment:scan.assessment,cache,config:{url:new URL('https://api.openai.com/v1/chat/completions'),token:'test',model:'test',limit:1},reserve:async()=>true,request:async(url,init)=>{calls++;assert.ok(!init.body.includes('サンプル株式会社'));assert.deepEqual(JSON.parse(JSON.parse(init.body).messages[1].content),{industry:'訪問介護'});return Response.json({choices:[{finish_reason:'stop',message:{content:'{"group":"介護・福祉"}'}}]});}};
 assert.equal((await classifyIndustryReport({},options)).industryGroup,'介護・福祉');scan.assessment.company.industry=' 訪問介護 ';assert.equal((await classifyIndustryReport({},options)).industryGroup,'介護・福祉');assert.equal(calls,1);assert.equal(db.rows.size,1);
 scan.result.analysis=await classifyIndustryReport({},options);assert.ok(scopeReport(scan).industryText.includes('利用者さん'));
 scan.assessment.companyHearing.securityMeasures=['UTM・ファイアウォール'];Object.assign(scan.assessment.systemHearing,{manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり'});assert.equal(scopeReport(scan).industryText,'');
});

test('cached categories are used without AI, simultaneous requests share one call, invalid output falls back',async()=>{
 const scan=scopeFixture();scan.assessment.company.industry='同時検証業種';const cache=industryCache(memoryFirestore());let calls=0;
 const options={assessment:scan.assessment,cache,config:{url:new URL('https://api.openai.com/v1/chat/completions'),token:'test',model:'test',limit:5},reserve:async()=>true,request:async()=>{calls++;return Response.json({choices:[{finish_reason:'stop',message:{content:'{"group":"製造"}'}}]});}};
 const results=await Promise.all([classifyIndustryReport({},options),classifyIndustryReport({},options)]);assert.equal(calls,1);assert.ok(results.every(r=>r.industryGroup==='製造'));
 assert.equal((await classifyIndustryReport({}, {...options,config:null})).industryGroup,'製造');
 for(const request of [async()=>{throw Error('offline');},async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{"group":"unapproved"}'}}]})]){
  const result=await classifyIndustryReport({}, {...options,cache:industryCache(memoryFirestore()),request});assert.equal(result.industryGroup,'その他');
 }
});

test('the conclusion uses exactly the six patterns and ignores unknown items',()=>{
 for(const publicBad of [false,true])for(const internalBad of [0,1,3]){
  const scan=scopeFixture();scan.assessment.companyHearing.securityMeasures=['UTM・ファイアウォール'];
  Object.assign(scan.assessment.systemHearing,{manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり',vendorContact:'分からない',serverLocation:'分からない'});
  if(internalBad>=1)scan.assessment.systemHearing.manager='管理者不在';
  if(internalBad>=3){scan.assessment.systemHearing.securityMaintenance='実施していない';scan.assessment.systemHearing.incidentSupport='対応先なし';}
  if(publicBad)scan.result.issues=[{id:'headers',level:'medium',evidence:'HTTPS応答で未検出の設定: HSTS'}];
  const v=scopeReport(scan),key=`${publicBad?'NG':'OK'}:${internalBad===0?'OK':internalBad<=2?'一部':'NG'}`;
  assert.equal(v.conclusion,reportRules().conclusions[key]);
  scan.result.coverage=false;scan.result.good=[];scan.result.expiries=[];
  assert.equal(scopeReport(scan).conclusion,v.conclusion,'unknown checks must not alter the conclusion');
  for(const html of [customerReportHtml(scan),reportHtml(scan)])assert.equal(html.split(v.conclusion).length-1,1);
 }
});
test('analogies follow the first priority, have one plain meaning, and use the no-issue pattern',()=>{
 const scan=scopeFixture();
 for(const rule of reportRules().items.filter(i=>i.key!=='cms')){
  const custom=structuredClone(reportRules());custom.actionPriorities={[rule.key]:10000};
  // Make every scored answer a problem so each priority can be exercised.
  Object.assign(scan.assessment.systemHearing,{vendorContact:'つかない',serverLocation:'社内のサーバー'});
  scan.result.issues=[{id:'certificate'},{id:'headers'},{category:'公開ファイル',id:'fixture',confidence:'確定'}];scan.result.expiries[0].date='2026-12-22';
  const v=scopeReport(scan,{rules:custom});assert.equal(v.priority.key,rule.key);assert.equal(v.analogy,rule.analogy);assert.equal(v.analogyMeaning,rule.meaning);
  assert.ok(v.analogy.endsWith('家です。'));assert.ok(v.analogyMeaning.startsWith('つまり、'));assert.notEqual(v.priority.action,v.actions[0].text);assert.ok(v.priority.action.includes('詳しくは下の対策'));
 }
 const clean=scopeFixture();clean.assessment.companyHearing.securityMeasures=['UTM・ファイアウォール'];Object.assign(clean.assessment.systemHearing,{manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり'});
 assert.equal(scopeReport(clean).analogy,'戸締まりはできている家です。');assert.equal(scopeReport(clean).analogyMeaning,'つまり、基本的な守りはできています。あとは定期的な見直しを続けましょう。');
});
test('industry context appears only for a matching, recognized non-empty industry and internal issue',()=>{
 const scan=scopeFixture();
 for(const [industry,group,expected] of [['','介護・福祉',false],['  ','介護・福祉',false],['分類外','その他',false],['分類外','unsupported',false],['訪問介護','介護・福祉',true]]){
  scan.assessment.company.industry=industry;scan.result.analysis={format:'industry-classification-v2',industry:industry.trim(),industryGroup:group};
  assert.equal(Boolean(scopeReport(scan).industryText),expected);
  for(const html of [customerReportHtml(scan),reportHtml(scan)]){assert.equal(html.includes('class="cr-industry-context"'),expected);assert.doesNotMatch(html,/業種未入力の場合/);}
 }
 scan.result.analysis.industry='別の入力';assert.equal(scopeReport(scan).industryText,'');
});
test('Web and PDF remove internal copy, attribution tags and repeated conclusions and show state borders and badges',()=>{
 const scan=scopeFixture();Object.assign(scan.assessment.systemHearing,{vendorContact:'つかない',serverLocation:'社内のサーバー'});
 for(const html of [customerReportHtml(scan),reportHtml(scan)]){
  assert.doesNotMatch(html,/に例えられます|回答と公開情報を理解するため|実際の侵入や情報漏えいを確認したものではありません|cr-map-note|cr-map-conclusion|制作会社との連絡は公開サイトの欄|問題なしは満点|CMS・プラグインは採点対象外|（回答）|相談窓口|準備中/);
  assert.ok(html.includes('class="cr-analogy-meaning">つまり、'));
  assert.ok(html.includes('class="cr-scope-area cr-area-bad"'));assert.ok(html.includes('class="cr-area-badge"'));
  assert.ok(html.includes('class="cr-score-breakdown">公開サイト 35/40点・社内 0/60点</p>'));
  assert.doesNotMatch(html,/<small>(技術チェック|ヒアリング|対象外)<\/small>/);
 }
 const clean=scopeFixture();clean.assessment.companyHearing.securityMeasures=['UTM・ファイアウォール'];Object.assign(clean.assessment.systemHearing,{manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり',vendorContact:'つく'});
 assert.equal(customerReportHtml(clean).split('class="cr-scope-area cr-area-good"').length-1,2);
});
test('v1 saved snapshots receive copy corrections while preserving scores, thresholds and partner priorities',()=>{
 const scan=scopeFixture(),snapshot=structuredClone(reportRules('support-center'));
 snapshot.version='scope-v1-support-center';snapshot.thresholds={safe:20,caution:10};snapshot.items[0].points=8;
 snapshot.items.forEach(i=>{i.analogy='OLD_ANALOGY';delete i.meaning;delete i.firstStep;});snapshot.copy.analogyNote='OLD_NOTE';snapshot.industries['介護・福祉']='OLD_INDUSTRY';snapshot.conclusions['OK:NG']='OLD_CONCLUSION';
 scan.assessment.reportRulesSnapshot=snapshot;scan.assessment.company.industry='訪問介護';scan.result.analysis={format:'industry-classification-v2',industry:'訪問介護',industryGroup:'介護・福祉'};
 const before=structuredClone(scan),v=scopeReport(scan);assert.equal(v.score,40);assert.equal(v.label,'安心');assert.equal(v.priority.key,'network');assert.equal(v.analogy,reportRules().items.find(i=>i.key==='network').analogy);assert.ok(v.industryText.includes('鍵をかけずに'));assert.equal(v.conclusion,reportRules().conclusions['OK:NG']);
 for(const html of [customerReportHtml(scan),reportHtml(scan)])assert.doesNotMatch(html,/OLD_ANALOGY|OLD_NOTE|OLD_INDUSTRY|OLD_CONCLUSION/);
 assert.deepEqual(scan,before);
});

test('legacy TLS is a transport problem in scores, the map, protections and saved reports',()=>{
 const scan=hospitalReviewFixture(),before=structuredClone(scan),v=scopeReport(scan);
 const old=structuredClone(scan);old.result.issues=old.result.issues.filter(i=>i.id!=='legacy-tls');assert.equal(scopeReport(old).score,58);assert.equal(scopeReport(old).publicScore,25);
 assert.equal(v.score,43);assert.equal(v.publicScore,10);assert.equal(v.internalScore,33);assert.equal(v.label,'要対応');
 const transport=v.items.find(i=>i.key==='transport');assert.equal(transport.status,'bad');assert.equal(transport.detail,'古い暗号方式でも接続できる');
 for(const html of [customerReportHtml(scan),reportHtml(scan)]){
  const protections=html.match(/<section class="cr-section" id="report-protections">([\s\S]*?)<\/section>/)?.[1] || '';
  assert.doesNotMatch(protections,/通信の暗号化・証明書|HTTPS・証明書有効/);
  assert.ok(html.includes('課題あり</strong>・古い暗号方式でも接続できる'));
 }
 assert.equal(completeReport(scan,scan.result).score,43);assert.equal(customerReport(scan).score,43);assert.ok(!customerReport(scan).good.some(text=>text.includes('通信の暗号化')));assert.deepEqual(scan,before);
});
test('hospital, clinic and dentistry get the medical category even with a stale cache and without an AI call',async()=>{
 for(const industry of ['病院','クリニック','歯科','歯科医院','  病院  ']){
  const scan=scopeFixture();scan.assessment.company.industry=industry;const cache=industryCache(memoryFirestore());await cache.set(industry.trim(),'その他');
  const result=await classifyIndustryReport({}, {assessment:scan.assessment,cache,config:null,request:async()=>{throw Error('must not call AI');}});
  assert.equal(result.industryGroup,'医療');assert.equal(await cache.get(industry.trim()),'医療');
  scan.result.analysis=result;assert.equal(scopeReport(scan).industryText,'医療の場合：患者さんのカルテ棚に鍵をかけずに、診察室を空けているような状態です。');
 }
});
test('priority impact follows the item and only adds patient or payment wording when those data were reported',()=>{
 const scan=hospitalReviewFixture(),v=scopeReport(scan);assert.equal(v.priority.key,'network');
 assert.equal(v.priority.impact,'社内のPCが乗っ取られると、患者さんや取引先の情報・決済情報が外に漏れたり、業務が止まったりするおそれがあります。');
 assert.deepEqual(v.priority.evidence,['社内の対策：特になし（UTMなし）','取り扱う情報：個人情報・決済情報','停止時の影響：大きく影響する']);
 assert.doesNotMatch(v.priority.evidence.join(''),/根拠：|ヒアリング|優先順位|反映しています/);
 scan.assessment.systemHearing.information=['公開情報のみ'];assert.doesNotMatch(scopeReport(scan).priority.impact,/患者さん|決済情報/);
 scan.assessment.company.industry='小売業';scan.result.analysis={format:'industry-classification-v2',industry:'小売業',industryGroup:'小売・EC'};scan.assessment.systemHearing.information=['個人情報'];assert.ok(scopeReport(scan).priority.impact.includes('お客様の情報'));assert.ok(!scopeReport(scan).priority.impact.includes('患者さん'));
 const impacts=new Set();for(const rule of reportRules().items.filter(i=>i.key!=='cms'))assert.ok(reportRules().priorityImpacts[rule.key]);
 for(const key of ['network','maintenance','support']){const rules=structuredClone(reportRules());rules.actionPriorities={[key]:10000};scan.assessment.systemHearing.incidentSupport='対応先なし';impacts.add(scopeReport(scan,{rules}).priority.impact);}assert.equal(impacts.size,3);
});
test('browser setting copy distinguishes unset, partly set, all set and unconfirmed',()=>{
 const scan=scopeFixture(),names=['Content-Security-Policy','フレーム表示制限','X-Content-Type-Options','Referrer-Policy','HSTS'];
 const detail=()=>scopeReport(scan).items.find(i=>i.key==='browser').detail;
 for(const [missing,expected] of [[5,'5項目すべて未設定'],[3,'5項目中2項目のみ設定'],[1,'5項目中4項目のみ設定']]){scan.result.issues=[{id:'headers',evidence:'HTTPS応答で未検出の設定: '+names.slice(0,missing).join('、')}];assert.equal(detail(),expected);}
 scan.result.issues=[];assert.equal(detail(),'5項目すべて設定済み');scan.result.coverage=false;assert.equal(scopeReport(scan).items.find(i=>i.key==='browser').status,'unknown');
});
test('status symbols are SVG paths in both formats and the partial banner is absent',()=>{
 for(const html of [customerReportHtml(hospitalReviewFixture()),reportHtml(hospitalReviewFixture())]){
  assert.doesNotMatch(html,/[✓✕]|一部の確認が未完了です/);
  for(const state of ['good','bad','unknown'])assert.ok(html.includes(`data-status="${state}"`));
  assert.ok(html.includes('viewBox="0 0 24 24"'));assert.ok(html.includes('<path d="M5 5l14 14M19 5L5 19"'));
  assert.ok(html.includes('cr-report-end'));assert.ok(html.includes('cr-technical-details'));
 }
});
test('scope-v2 snapshots also receive new impact and medical copy while keeping partner order and thresholds',()=>{
 const scan=hospitalReviewFixture();const rules=structuredClone(reportRules('support-center'));rules.version='scope-v2-support-center';delete rules.priorityImpacts;delete rules.priorityAnswerFields;delete rules.industryAliases;delete rules.industryPeople;rules.copy.impact='OLD_GENERIC';scan.assessment.reportRulesSnapshot=rules;
 const before=structuredClone(scan),v=scopeReport(scan);assert.equal(v.score,43);assert.equal(v.priority.key,'network');assert.ok(v.priority.impact.includes('患者さん'));assert.ok(v.industryText.startsWith('医療の場合：'));assert.deepEqual(scan,before);
});

test('arbitrary industry names cannot select inherited category properties',async()=>{
 const scan=scopeFixture();
 for(const industry of ['constructor','__proto__']){
  scan.assessment.company.industry=industry;scan.result.analysis={format:'industry-classification-v2',industry,industryGroup:industry};assert.equal(scopeReport(scan).industryText,'');
  const result=await classifyIndustryReport({}, {assessment:scan.assessment,cache:industryCache(memoryFirestore()),config:null});assert.equal(result.industryGroup,'その他');
 }
});

test('zero, one, two and many problems always yield three distinct prioritized actions',()=>{
 for(const count of [0,1,2,3,4]){
  const scan=scopeFixture();scan.assessment.companyHearing.securityMeasures=['UTM・ファイアウォール'];
  Object.assign(scan.assessment.systemHearing,{manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり',vendorContact:'つく',serverLocation:'レンタルサーバー'});
  if(count>0)scan.assessment.companyHearing.securityMeasures=['特になし'];
  if(count>1)scan.assessment.systemHearing.manager='管理者不在';
  if(count>2)scan.assessment.systemHearing.securityMaintenance='実施していない';
  if(count>3)scan.assessment.systemHearing.incidentSupport='対応先なし';
  for(const rules of [reportRules(),{...structuredClone(reportRules()),fallbackActions:[]},{...structuredClone(reportRules()),version:'scope-v3',fallbackActions:undefined}]){
   const v=scopeReport(scan,{rules});assert.equal(v.counts.bad,count);assert.equal(v.actions.length,3);assert.equal(new Set(v.actions.map(i=>i.title)).size,3);
   if(v.priority)assert.equal(v.actions[0].key,v.priority.key);
   if(count===0)assert.deepEqual(v.actions.map(i=>i.key),['cms','update-owner','update-verification']);
  }
  for(const html of [customerReportHtml(scan),reportHtml(scan)])assert.equal((html.match(/<li><h3>/g) || []).length,3);
 }
});
