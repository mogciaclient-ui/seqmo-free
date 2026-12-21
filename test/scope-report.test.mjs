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
import {scopeFixture} from '../test-support/scope-sample.mjs';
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
 scan.result.extendedChecks={inspection:{status:'completed'}};assert.equal(scopeReport(scan).score,97);assert.equal(scopeReport(scan).label,'安心');
 scan.result.issues=[{id:'certificate',level:'high'}];assert.equal(scopeReport(scan).score,82);assert.equal(scopeReport(scan).label,'要対応');
 scan.result.issues=[{id:'config-file',category:'公開ファイル',level:'high'}];assert.equal(scopeReport(scan).score,87);assert.equal(scopeReport(scan).label,'要対応');
 scan.result.extendedChecks.inspection.status='partial';assert.equal(state(scan,'inspection'),'bad');scan.result.issues=[];assert.equal(state(scan,'inspection'),'unknown');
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
  const headings=['診断の結論','今回いちばん優先したいこと','ヒアリングの回答と補足','できていること','今の状態を例えると','今回の診断で見た範囲','なぜ社内まで関係するのか','件数のまとめ','結局、何をすればいいか','この結果を、ホームページの制作会社に送ってください'];
  let at=-1;for(const title of headings){const next=html.indexOf(title,at+1);assert.ok(next>at,title);at=next;}
  assert.ok(html.includes('41'));assert.ok(!html.includes('AI分析'));
 }
 scan.assessment.systemHearing.vendorContact='つかない';let html=customerReportHtml(scan,{consultationUrl:'https://example.com/contact'});assert.ok(html.includes('制作会社に連絡がつかない場合'));assert.ok(html.indexOf('href="https://example.com/contact"')<html.indexOf('PDFで保存して送る'));
 html=customerReportHtml(scan,{consultationUrl:'javascript:alert(1)'});assert.ok(!html.includes('javascript:'));assert.ok(html.includes('disabled'));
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
