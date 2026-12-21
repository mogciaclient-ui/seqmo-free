import test from 'node:test';
import assert from 'node:assert/strict';
import { version3CompanyQuestions as companyQuestions, version3SystemQuestions as systemQuestions, legacySystemQuestions } from '../lib/assessment-schema.mjs';
import { parseAnswers, parseHearingOther, assessmentContext, evaluateAssessment, hearingOnlyResult, assessmentSections } from '../lib/assessment.mjs';
import { saveEntity } from '../lib/companies.mjs';
import { reportDocumentHtml } from '../lib/pdf.mjs';
import { memoryFirestore } from '../test-support/memory-firestore.mjs';
const hearingVersion=3;
const actor = { uid:'anonymous:test', email:'ログインなし' };
const save = (db,kind,id,body) => saveEntity(kind,id,{respondent:'テスト回答者',hearingVersion,...body},actor,undefined,db);

test('the questionnaire has exactly the requested three company and seven system questions', () => {
  assert.equal(companyQuestions.length,3);
  assert.equal(systemQuestions.length,7);
  assert.deepEqual([...companyQuestions,...systemQuestions].filter(q=>q.other).map(q=>q.key),['securityMeasures','systemType','information']);
  assert.deepEqual(systemQuestions.find(q=>q.key==='systemType').options,['HP','EC','顧客管理','業務管理','その他']);
});

test('exclusive choices cannot be combined through direct API submissions', () => {
  for (const value of ['特になし','不明']) assert.throws(()=>parseAnswers({securityMeasures:['その他',value]},companyQuestions));
  assert.throws(()=>parseAnswers({information:['公開情報のみ','顧客情報']},systemQuestions));
  assert.deepEqual(parseAnswers({information:['顧客情報','その他']},systemQuestions).information,['顧客情報','その他']);
  assert.deepEqual(parseAnswers({systemType:'',age:'不明'},systemQuestions),{age:'不明'});
});

test('other text is bounded, validated and retained only while Other is selected', () => {
  assert.deepEqual(parseHearingOther({systemType:'  特殊な予約システム  '},{systemType:'その他'},systemQuestions),{systemType:'特殊な予約システム'});
  assert.deepEqual(parseHearingOther({systemType:'stale text'},{systemType:'HP'},systemQuestions),{});
  assert.throws(()=>parseHearingOther({systemType:'あ'.repeat(501)},{systemType:'その他'},systemQuestions));
  assert.throws(()=>parseHearingOther({systemType:{bad:true}},{systemType:'その他'},systemQuestions));
  assert.throws(()=>parseHearingOther({age:'not allowed'},{age:'不明'},systemQuestions));
});

test('all three Other fields survive registration, editing and assessment snapshots and are escaped in reports', async () => {
  const db=memoryFirestore();
  const company=await save(db,'companies',null,{name:'テスト企業',hearing:{securityMeasures:['UTM・ファイアウォール','その他'],itStaff:'外部委託',securityReview:'定期的に確認'},hearingOther:{securityMeasures:'端末監視サービス'}});
  const input={companyId:company.id,name:'予約システム',url:'https://example.com/',hearing:{systemType:'その他',age:'1〜3年',information:['顧客情報','その他'],businessImpact:'大きく影響する',manager:'制作・開発会社',securityMaintenance:'定期的に実施',incidentSupport:'都度依頼可能'},hearingOther:{systemType:'<script>予約受付</script>',information:'設備の予約情報'}};
  const system=await save(db,'systems',null,input);
  assert.equal(system.purpose,'その他');
  assert.equal(system.hearingOther.information,'設備の予約情報');
  assert.equal(db.rows.get(`seqmo_systems/${system.id}`).hearingOther.systemType,'<script>予約受付</script>');
  const context=assessmentContext(company,system,{mode:'hearing'},actor);
  assert.equal(context.companyHearingVersion,hearingVersion);
  assert.equal(context.companyHearingOther.securityMeasures,'端末監視サービス');
  assert.equal(context.systemHearingOther.systemType,system.hearingOther.systemType);
  const result=hearingOnlyResult('ヒアリングのみ');
  result.evaluation=evaluateAssessment(result,context);
  assert.equal(result.evaluation.checks.length,5,'removed legacy management questions must not return as unknown checks');
  assert.equal(result.evaluation.managementIssueCount,0);
  const scan={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',url:'',assessment:context,result};
  const lines=assessmentSections(scan).flatMap(row=>row.lines).join('\n');
  for (const text of ['端末監視サービス','<script>予約受付</script>','設備の予約情報']) assert.ok(lines.includes(text));
  const html=reportDocumentHtml(scan);
  assert.ok(!html.includes('端末監視サービス'),'non-deducted answers are retained in saved data but not repeated in the risk table');
  assert.ok(!html.includes('&lt;script&gt;予約受付&lt;/script&gt;'));
  assert.ok(!html.includes('<script>予約受付</script>'));
  const updated=await save(db,'systems',system.id,{...input,hearing:{...input.hearing,systemType:'HP',information:['公開情報のみ']}});
  assert.deepEqual(updated.hearingOther,{});
  const log=[...db.rows.values()].find(row=>row.action==='更新');
  assert.equal(log.before.hearingOther.information,'設備の予約情報');
  assert.deepEqual(log.after.hearingOther,{});
  assert.equal(context.systemHearingOther.information,'設備の予約情報','saved report snapshots must remain unchanged');
});

test('new questionnaire gaps use the new answer choices and leave the technical score unchanged', () => {
  const result={...hearingOnlyResult(''),coverage:true,score:100,limitations:[]};
  const evaluation=evaluateAssessment(result,{systemHearingVersion:hearingVersion,companyHearingVersion:hearingVersion,systemHearing:{manager:'管理者不在',securityMaintenance:'実施していない',incidentSupport:'対応先なし'},companyHearing:{itStaff:'いない',securityReview:'確認していない'},system:{}});
  assert.equal(evaluation.managementIssueCount,5);
  assert.equal(result.score,100);
  assert.equal(evaluation.policy,'継続利用に向けた見直しを推奨');
});

test('old questionnaire records still accept and display their original answers', async () => {
  assert.deepEqual(parseAnswers({backup:'はい'},legacySystemQuestions),{backup:'はい'});
  const db=memoryFirestore();
  const company=await save(db,'companies',null,{hearingVersion:2,name:'旧質問票の企業',hearing:{firewall:'はい'}});
  const system=await save(db,'systems',null,{hearingVersion:2,companyId:company.id,name:'旧システム',purpose:'顧客管理',usageType:'自社開発システム',hearing:{backup:'はい'}});
  const assessment=assessmentContext(company,system,{mode:'hearing'},actor);
  const result=hearingOnlyResult('');result.evaluation=evaluateAssessment(result,assessment);
  assert.ok(result.evaluation.checks.some(row=>row.key==='backup' && row.value==='はい'));
  assert.ok(assessmentSections({assessment,result}).flatMap(section=>section.lines).some(line=>line.includes('UTM・ファイアウォールを導入していますか？：はい')));
});
