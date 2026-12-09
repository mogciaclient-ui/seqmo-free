import test from 'node:test';
import assert from 'node:assert/strict';
import {customerReport,customerReportHtml} from '../lib/customer-report.mjs';
import {evaluateAssessment,parseCompany} from '../lib/assessment.mjs';
import {inspectMailDomain} from '../lib/domain-checks.mjs';
const fixture=()=>({url:'https://example.com',assessment:{company:{name:'テスト株式会社（検証用）',industry:'訪問介護'},system:{},companyHearingVersion:3,systemHearingVersion:3,companyHearing:{securityReview:'問題発生時のみ'},systemHearing:{age:'5〜10年',information:['個人情報'],businessImpact:'大きく影響する',manager:'自社',securityMaintenance:'必要に応じて実施',incidentSupport:'都度依頼可能'}},result:{date:'2026-12-09',score:100,coverage:true,issues:[],techs:[],good:['通信保護の確認'],expiries:[{kind:'domain',date:'2027-11-17'}]}});
test('high-risk hearing has a caution verdict, explanation and management recommendation even with no technical findings',()=>{
 const row=fixture(),before=structuredClone(row),view=customerReport(row),evaluation=evaluateAssessment(row.result,row.assessment);
 assert.equal(view.score,84);assert.equal(view.label,'要注意');assert.notEqual(view.tone,'good');assert.ok(view.rows.some(row=>row.answer.includes('5〜10年')));assert.ok(view.rows.some(row=>row.answer.includes('個人情報')));assert.ok(view.conclusion.includes('管理体制'));assert.equal(evaluation.management,'要対応');assert.ok(evaluation.checks.some(row=>row.key==='company-securityReview'&&row.status==='要対応'));assert.deepEqual(row,before);
 const html=customerReportHtml(row);assert.ok(!html.includes('照合できる項目はありません'));assert.ok(!html.includes('/consultation'));assert.ok(html.includes('結果URLを知っている方'));assert.ok(!view.points.includes('通信保護の確認'));
});
test('a distant domain expiry is a protection, not a confirmation notice',()=>{
 const row=fixture(),view=customerReport(row);assert.ok(view.good.some(text=>text.includes('2027-11-17')));assert.ok(!view.notices.some(note=>note.id==='domain-registration'));
 row.result.expiries[0].date='2027-01-01';assert.ok(customerReport(row).notices.some(note=>note.id==='domain-registration'));
});
test('missing SPF and DMARC on a non-sending domain are actionable public findings',async()=>{
 const result=await inspectMailDomain('example.com',{resolver:{resolveTxt:async()=>[],resolveMx:async()=>[{priority:0,exchange:'.'}]}});
 const row=fixture();row.assessment.companyHearing={};row.assessment.systemHearing={};row.result.issues=result.issues;
 const view=customerReport(row),html=customerReportHtml(row);assert.equal(view.label,'要注意');assert.equal(view.cards.length,2);assert.ok(!view.notices.some(note=>note.id.startsWith('mail-')));assert.ok(html.includes('v=spf1 -all'));assert.ok(html.includes('p=reject'));
});
test('contact accepts an optional email and rejects ambiguous or malformed values',()=>{
 assert.equal(parseCompany({name:'企業',contact:'person@example.com'}).contact,'person@example.com');assert.equal(parseCompany({name:'企業'}).contact,'');assert.throws(()=>parseCompany({name:'企業',contact:'03-1234-5678'}),/メールアドレス/);
});

test('all customer sections omit unavailable checks and empty placeholders while preserving observed facts and saved diagnostics',()=>{
 const row=fixture();row.assessment.company.industry='製造業';row.assessment.companyHearing={};row.assessment.systemHearing={};
 Object.assign(row.result,{completion:{status:'partial',reason:'HIDDEN_FAILURE_REASON'},tasks:[{key:'domain',state:'error'},{key:'technology',state:'timeout'}],techs:[{key:'hidden-tech',name:'HIDDEN_TECH',category:'Webサーバー',supportCheck:{status:'unchecked',message:'HIDDEN_SUPPORT'}}],infrastructure:{items:[{key:'os',status:'未確認',label:'HIDDEN_OS',evidence:'HIDDEN_OS_EVIDENCE'}]},reputation:{status:'not_configured'},analysis:{status:'unavailable'},expiries:[],good:['VISIBLE_CONFIRMED_PROTECTION'],extendedChecks:{inspection:{items:[{label:'HIDDEN_SKIP',status:'未実施',detail:'HIDDEN_SKIP_REASON'}]},mail:{items:[{label:'VISIBLE_SPF',status:'未設定',detail:'公開DNSにSPFレコードがありません。'}]}}});
 const before=structuredClone(row);
 for(const print of [false,true]){
  const html=customerReportHtml(row,{print});
  for(const hidden of ['HIDDEN_','一部の確認が未完了','サーバー内部の構成','登録期限は公開情報から確認できません','業種に応じたAI分析を確認できません','ヒアリングから見えたこと','優先して対応したいこと','追加の確認事項はありません','VISIBLE_SPF','PUBLIC CHECKS','BUSINESS RISK'])assert.ok(!html.includes(hidden),hidden);
  for(const visible of ['VISIBLE_CONFIRMED_PROTECTION'])assert.ok(html.includes(visible),visible);
 }
 assert.deepEqual(row,before);
});

test('a missing score and unanswered maintenance are not rendered as extra unknown results',()=>{
 const row=fixture();row.result.score=null;row.result.date=undefined;row.assessment.systemHearing.securityMaintenance='不明';row.assessment.systemHearing.incidentSupport='対応先なし';
 for(const print of [false,true]){
  const html=customerReportHtml(row,{print});
  assert.ok(!html.includes('未判定'));assert.ok(!html.includes('未記録'));assert.ok(!html.includes('未回答'));assert.ok(!html.includes('点検・更新：不明'));assert.ok(!html.includes('<h2>公開設定スコア</h2>'));assert.ok(html.includes('対応先なし'));
 }
});

test('Web and PDF keep the original reading order with no added inspection logs or repeated explanation blocks',()=>{
 const row=fixture();row.result.issues=[{id:'retired-analytics',level:'low',title:'古いタグ'},{id:'mail-spf-missing',category:'メール',level:'low',confidence:'確定',title:'SPF未設定',impact:'なりすましのおそれ',evidence:'公開DNSに設定なし',fix:'DNS管理者に設定を依頼してください。'}];
 for(const print of [false,true]){
  const html=customerReportHtml(row,{print});
  const headings=['診断の結論','ヒアリングから見えたこと','優先して対応したいこと','その他の気づき','できていること'].map(text=>html.indexOf(text));
  assert.ok(headings.every((index,i)=>index>=0&&(i===0||index>headings[i-1])));
  for(const removed of ['PUBLIC CHECKS','BUSINESS RISK','公開設定スコア','回答を含む総合判定','担当者に依頼すること','配信設備の保守'])assert.ok(!html.includes(removed),removed);
  assert.ok(html.includes('参考スコア 84点'));assert.ok(html.includes('要注意'));assert.equal(row.result.score,100);
 }
});
