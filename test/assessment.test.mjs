import { reportAppendixSections } from '../lib/executive-report.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCompany,parseSystem,parseAnswers,legacyCompanyQuestions as companyQuestions,legacySystemQuestions as systemQuestions,parseServices,assessmentContext,evaluateAssessment,hearingOnlyResult,assessmentSections} from '../lib/assessment.mjs';
import { executeAssessment } from '../lib/assessment-runner.mjs';
import { reportHtml } from '../lib/pdf.mjs';
const company={id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',name:'株式会社テスト',industry:'サービス',respondent:'回答者',answeredAt:1,hearing:{}};
const system={id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',companyId:company.id,name:'顧客管理',purpose:'顧客管理',usageType:'自社開発システム',url:'https://example.com',information:['顧客情報'],hearing:{},respondent:'回答者',answeredAt:1};
const actor={uid:'staff-test',email:'staff@example.com'};
const config={critical:35,high:24,medium:11,low:4,info:0,highScoreCap:59,dangerLevel:4,cautionLevel:3};
const context=(s={},c={})=>({...assessmentContext(company,system,{mode:'hearing'},actor),systemHearing:s,companyHearing:c});
const external=()=>({...hearingOnlyResult(''),coverage:true,limitations:[]});

test('company and system input accept URL-less systems and reject invalid required values while registering internal URLs for hearing only',()=>{
  assert.equal(parseCompany({name:'  企業  '}).name,'企業');
  assert.throws(()=>parseCompany({name:''}));
  assert.equal(parseSystem({...system,url:''}).url,'');
  assert.equal(parseSystem({...system,url:'http://127.0.0.1'}).externalEligible,false);
  assert.throws(()=>parseSystem({...system,url:'javascript:alert(1)'}));
  assert.throws(()=>assessmentContext(company,{...system,url:'http://127.0.0.1'},{mode:'external',authorized:true},actor));
  assert.throws(()=>parseSystem({...system,purpose:'invalid'}));
  assert.throws(()=>parseSystem({...system,information:['分からない','顧客情報']}));
});
test('hearings distinguish unknown, unanswered and not applicable and reject conflicting choices',()=>{
  const a=parseAnswers({backup:'不明',restore:'未確認',export:'該当しない'},systemQuestions);
  assert.deepEqual(a,{backup:'不明',restore:'未確認',export:'該当しない'});
  assert.throws(()=>parseAnswers({services:['AWS','分からない']},systemQuestions));
  assert.throws(()=>parseAnswers({madeUp:'はい'},companyQuestions));
  assert.deepEqual(parseAnswers({services:['AWS','Cloudflare']},systemQuestions).services,['AWS','Cloudflare']);
  assert.ok(parseServices(['自社サービス']).includes('分からない'));
});
test('external assessment requires explicit permission and matching company and preserves exact scope',()=>{
  assert.throws(()=>assessmentContext(company,system,{mode:'external'},actor));
  assert.throws(()=>assessmentContext({...company,id:'other'},system,{mode:'hearing'},actor));
  const a=assessmentContext(company,system,{mode:'external',authorized:true},actor,123);
  assert.deepEqual(a.scope,{url:'https://example.com/',host:'example.com',ports:[80,443],methods:['GET','TLS_HANDSHAKE'],publicDnsDomain:'example.com',publicPolicyHost:'mta-sts.example.com'});
  assert.equal(a.authorizedAt,123);assert.equal(a.actor.uid,actor.uid);
  assert.equal(assessmentContext(company,{...system,url:''},{mode:'hearing'},actor).scope,null);
});
test('unknown management information is never treated as absent measures or a safe assessment',()=>{
  const e=evaluateAssessment(hearingOnlyResult('URLなし'),context({backup:'不明',restore:'未確認',export:'該当しない'}));
  assert.equal(e.policy,'判断保留');assert.equal(e.technical,'未確認');assert.equal(e.managementIssueCount,0);
  assert.equal(e.checks.find(v=>v.key==='export').status,'該当なし');
});
test('UTM, antivirus, provider, system age and usability do not worsen or improve technical findings',()=>{
  const result=external();
  const a=evaluateAssessment(result,context({services:['AWS'],age:'10年以上',concerns:['動作が遅い']},{firewall:'はい',antivirus:'はい'}));
  const b=evaluateAssessment(result,context({services:['エックスサーバー']},{firewall:'いいえ',antivirus:'いいえ'}));
  assert.equal(a.technical,b.technical);assert.equal(a.policy,b.policy);assert.equal(a.managementIssueCount,0);
});
test('rebuild requires multiple specific facts and cannot follow from age or an uncertain technology alone',()=>{
  const result=external();result.techs=[{version:'1.0.0',confidence:'confirmed',eol:{status:'ended'}}];
  const answers={canFix:'できない',canUpgrade:'いいえ',maintenance:'なし',securityUpdates:'いいえ'};
  assert.equal(evaluateAssessment(result,context(answers)).policy,'再構築の検討を推奨');
  assert.equal(evaluateAssessment(result,context({maintenance:'なし'})).policy,'継続利用に向けた見直しを推奨');
  result.techs[0].confidence='possible';
  assert.notEqual(evaluateAssessment(result,context(answers)).policy,'再構築の検討を推奨');
});
test('URL-less assessment never contacts a target, keeps a null score, and completes even when AI fails',async()=>{
  const changes=[];
  const result=await executeAssessment({assessment:context(),config},{scan:async()=>{throw Error('Must not scan');},analyze:async()=>{throw Error('AI unavailable');},update:async change=>{changes.push(change);return true;}});
  assert.equal(result.score,null);assert.equal(result.evaluation.technical,'未確認');assert.equal(result.analysis.status,'unavailable');
  assert.equal(changes.at(-1).state,'completed');assert.equal(result.tasks[0].state,'not_applicable');
});
test('external partial failure retains certificate finding, excludes supplementary deductions, and preserves AI-independent evaluation',async()=>{
  const fixture=hearingOnlyResult('ページはタイムアウト');
  fixture.issues=[{id:'certificate',category:'通信',level:'high',confidence:'確定',title:'証明書エラー'},{id:'domain-expiry',category:'通信',level:'high',confidence:'確定',title:'ドメイン期限'}];
  const ctx=assessmentContext(company,system,{mode:'external',authorized:true},actor);
  const result=await executeAssessment({assessment:ctx,config,url:ctx.scope.url},{scan:async()=>fixture,analyze:async()=>({status:'unavailable'}),update:async()=>true});
  assert.equal(result.issues.length,2);assert.equal(result.scoringIssues.length,1);assert.equal(result.score,59);
  assert.equal(result.evaluation.technical,'要対応');assert.equal(result.evaluation.policy,'修正・更新を推奨');
});
test('lease loss prevents further analysis and completion',async()=>{
  let called=false;
  await assert.rejects(executeAssessment({config},{scan:async(row,c,update)=>{await update(1,0,0);return external();},analyze:async()=>{called=true;},update:async()=>false}));
  assert.equal(called,false);
});
test('version-matched CVE is a candidate, never proof of exploitation',()=>{
  const result=external();result.analysis={sources:[{kind:'advisory',title:'CVE-2026-12345'}]};
  const e=evaluateAssessment(result,context());assert.equal(e.technical,'要確認');
  assert.match(e.reasons[0],/該当可能性/);assert.notEqual(e.policy,'再構築の検討を推奨');
});
test('Web and PDF share supplementary sections and HTML escapes company and hearing content',()=>{
  const scan={assessment:context({backup:'いいえ'}),result:hearingOnlyResult('URLなし'),config};
  scan.assessment.company.name='<script>bad</script>';scan.result.evaluation=evaluateAssessment(scan.result,scan.assessment);
  const sections=reportAppendixSections(assessmentSections(scan)),html=reportHtml(scan);
  for(const section of sections) {assert.ok(html.includes(section.title));for(const line of section.lines)assert.ok(html.includes(line.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')));}
  assert.ok(!html.includes('<script>bad</script>'));assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('— / 100'));
  assert.doesNotThrow(()=>reportHtml({result:external(),url:'https://old.example',config}));
});

test('AI receives selected hearing evidence and locked policy, without company contacts, notes or secrets',async()=>{
  const {analyzeReport}=await import('../lib/report-analysis.mjs');
  const a=context({backup:'いいえ'});a.company.contact='private-contact@example.test';a.system.note='DO-NOT-SEND-PRIVATE-NOTE';
  const r=external();r.evaluation=evaluateAssessment(r,a);
  let captured;
  const result=await analyzeReport(r,{assessment:a,config:{url:new URL('https://api.openai.com/v1/chat/completions'),limit:5,token:'test-only',model:'test'},reserve:async()=>true,releases:async()=>[],lookup:async()=>({advisories:[],lookups:[],omitted:0}),request:async(url,options)=>{
    captured=JSON.parse(options.body);
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({overview:[{text:'バックアップの確認が必要です。',evidenceIds:['hearing-backup'],sourceIds:[]}],risks:[],relationships:[],businessImpact:[],improvements:[],unknowns:[]})}}]});
  }});
  assert.equal(result.status,'ready');const input=JSON.stringify(captured);
  assert.ok(input.includes('assessment-policy'));assert.ok(input.includes('hearing-backup'));assert.ok(!input.includes('private-contact'));assert.ok(!input.includes('DO-NOT-SEND'));
  assert.equal(captured.response_format.json_schema.strict,true);
  assert.equal(r.evaluation.policy,'継続利用に向けた見直しを推奨');
});

test('worker rejects an altered permission scope before any target communication',async()=>{
  let contacted=false;
  const a=assessmentContext(company,system,{mode:'external',authorized:true},actor);
  await assert.rejects(executeAssessment({url:'https://different.example/',assessment:a},{scan:async()=>{contacted=true;},update:async()=>true}),/許可範囲/);
  assert.equal(contacted,false);
});

test('public exposure checks retain only generic markers and never error paths or secret values',async()=>{
  const {checkPublicExposure}=await import('../lib/response-checks.mjs');
  const findings=[],observations=[];
  checkPublicExposure('Fatal error: private-token-123 in /internal/private.php on line 123\n//# sourceMappingURL=private-file.map',(...args)=>findings.push(args),observations);
  assert.equal(findings.length,1);assert.equal(findings[0][2],'medium');
  const stored=JSON.stringify({findings,observations});assert.ok(!stored.includes('private-token'));assert.ok(!stored.includes('/internal/'));assert.ok(!stored.includes('private-file'));
  const none=[];checkPublicExposure('<a href="/admin">管理画面</a><script>//# sourceMappingURL=public.map</script>',(...args)=>none.push(args),[]);assert.equal(none.length,0);
});
