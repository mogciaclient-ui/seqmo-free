import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeReport } from '../lib/report-analysis.mjs';
import { advisorySources } from '../lib/analysis-sources.mjs';
import { scoreBreakdown } from '../lib/grading.mjs';

const result = {
  issues: [
    { id: 'headers', level: 'medium', confidence: '確定', title: '保護設定不足' },
    { id: 'support-ended-nginx', level: 'medium', confidence: '可能性が高い', title: 'サポート終了の可能性' },
  ],
  good: [], limitations: [],
  techs: [{ key: 'nginx', name: 'NGINX', version: '1.10.3', confidence: 'likely' }],
};
const config = { url: new URL('https://api.openai.com/v1/chat/completions'), limit: 100, model: 'fixture', token: 'fixture' };

test('BadSSL score breakdown keeps the existing weighted deductions and rounding', () => {
  const score = scoreBreakdown(result.issues, { medium: 11 });
  assert.deepEqual(score.deductions.map(({ points }) => points.toFixed(1)), ["11.0", "7.7"]);
  assert.equal(score.raw, 81.3);
  assert.equal(score.score, 81);
  const high = { id: 'http', level: 'high', confidence: '確定' };
  assert.equal(scoreBreakdown([high, high], { high: 24, highScoreCap: 59 }).score, 59);
  assert.equal(scoreBreakdown([high, high], { high: 24 }).total, 24);
});

test('analysis saves links from the data source and rejects invented evidence or links', async () => {
  const lookup = (techs) => advisorySources(techs, async (url) => {
    assert.equal(url.hostname, 'services.nvd.nist.gov');
    assert.equal(url.searchParams.get('cpeName'), 'cpe:2.3:a:nginx:nginx:1.10.3:*:*:*:*:*:*:*');
    return Response.json({ totalResults: 1, vulnerabilities: [{ cve: {
      id: 'CVE-2000-99999', cisaExploitAdd: '2022-01-01', published: '2020-01-01T00:00:00',
    } }] });
  });
  const claim = { text: '運用の確認が必要です。', evidenceIds: ['technology-1'], sourceIds: ['source-1'] };
  const output = { overview: [claim], risks: [], relationships: [], businessImpact: [], improvements: [], unknowns: [] };
  const mock = (data) => async (_url, { body }) => {
    assert.equal(JSON.parse(body).response_format.json_schema.strict, true);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] });
  };
  const options = { config, reserve: async () => true, lookup, releases: async () => [] };
  const ready = await analyzeReport(result, { ...options, request: mock(output) });
  assert.equal(ready.status, 'ready');
  assert.equal(ready.sources[0].url, 'https://nvd.nist.gov/vuln/detail/CVE-2000-99999');
  assert.equal(ready.sources[0].exploited, true);
  assert.deepEqual(ready.sections.overview[0].evidenceIds, ['technology-1']);
  const bad = await analyzeReport(result, { ...options, request: mock({
    ...output, overview: [{ ...claim, evidenceIds: ['headers'] }],
  }) });
  assert.equal(bad.status, 'unavailable');
  assert.equal(bad.sources.length, 1);
});

test('analysis records safe failure reasons instead of swallowing unrelated failures', async () => {
  const base={config,reserve:async()=>true,releases:async()=>[],lookup:async()=>({advisories:[],lookups:[],omitted:0})};
  const cases=[
    [{config:null},'not_configured','configuration'],
    [{reserve:async()=>false},'limit_reached','quota'],
    [{reserve:async()=>{throw Error('PRIVATE_CREDENTIAL');}},'quota_unavailable','quota'],
    [{request:async()=>new Response('PRIVATE_CREDENTIAL',{status:401})},'http_error','request'],
    [{request:async()=>{throw Error('PRIVATE_CREDENTIAL');}},'network_error','request'],
    [{request:async()=>Response.json({choices:[{finish_reason:'length',message:{content:'{}'}}]})},'output_limit','response'],
    [{request:async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'invalid'}}]})},'invalid_json','response'],
    [{request:async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{}'}}]})},'invalid_evidence','response'],
  ];
  for(const [override,reason,stage] of cases) {
    const analysis=await analyzeReport(result,{...base,...override});
    assert.equal(analysis.status,'unavailable');
    assert.equal(analysis.failure.reason,reason);assert.equal(analysis.failure.stage,stage);
    assert.ok(!JSON.stringify(analysis).includes('PRIVATE_CREDENTIAL'));
  }
});

test('AI still analyzes direct findings when an optional public-information lookup fails', async () => {
 const output={overview:[{text:'保護設定に改善の余地があります。',evidenceIds:['headers'],sourceIds:[]}],risks:[],relationships:[],improvements:[]};
 let captured;
 const analysis=await analyzeReport(result,{config,reserve:async()=>true,releases:async()=>{throw Error('lookup failed');},lookup:async()=>({advisories:[],lookups:[],omitted:0}),request:async(url,options)=>{
   captured=JSON.parse(options.body);
   return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(output)}}]});
 }});
 assert.equal(analysis.status,'ready');
 assert.deepEqual(captured.response_format.json_schema.schema.required,['findings']);
 assert.ok(analysis.evidence.some(row=>row.id==='headers'));
});

test('abort during quota checking prevents a late OpenAI request', async()=>{
 const controller=new AbortController();let called=false;
 const analysis=await analyzeReport(result,{config,signal:controller.signal,reserve:async()=>{controller.abort();return true;},releases:async()=>[],lookup:async()=>({advisories:[],lookups:[],omitted:0}),request:async()=>{called=true;throw Error('must not call');}});
 assert.equal(called,false);assert.equal(analysis.failure.reason,'aborted');
});

test('schema constrains real evidence IDs and one invalid answer is repaired within two reserved requests',async()=>{
 let calls=0,reservations=0;
 const valid={findings:[{issueId:'headers',text:'保護設定に改善の余地があります。',action:'設定を確認してください。',evidenceIds:['headers'],sourceIds:[]},{issueId:'support-ended-nginx',text:'修正を受けられない可能性があります。',action:'更新できるか担当者に確認してください。',evidenceIds:['support-ended-nginx'],sourceIds:[]}]};
 const analysis=await analyzeReport(result,{config,reserve:async()=>{reservations++;return true;},releases:async()=>[],lookup:async()=>({advisories:[],lookups:[],omitted:0}),request:async(url,options)=>{
   calls++;const input=JSON.parse(options.body);const properties=input.response_format.json_schema.schema.properties;
   const branch=properties.findings.items.anyOf.find(row=>row.properties.issueId.enum.includes('headers'));
   assert.ok(branch.properties.evidenceIds.items.enum.includes('headers'));
   assert.equal(branch.properties.sourceIds.maxItems,0);
   return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(calls===1?{findings:[{...valid.findings[0],evidenceIds:['invented']},valid.findings[1]]}:valid)}}]});
 }});
 assert.equal(analysis.status,'ready');assert.equal(analysis.attempts,2);assert.equal(calls,2);assert.equal(reservations,2);
});

test('free-text industry is sent as evidence and business risks are validated even when there are no technical findings',async()=>{
 const clean={issues:[],good:[],limitations:[],techs:[]},assessment={company:{industry:'飲食店'},system:{},systemHearing:{information:['公開情報のみ']}};let captured;
 const analysis=await analyzeReport(clean,{assessment,config,reserve:async()=>true,releases:async()=>[],lookup:async()=>({advisories:[],lookups:[],omitted:0}),providers:async()=>({providers:[],announcements:[]}),request:async(url,options)=>{captured=JSON.parse(options.body);return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({findings:[],industryRisks:[{title:'予約の機会損失',text:'予約をサイトに依存する場合、停止で予約を失うおそれがあります。',check:'予約の代替窓口を確認してください。',issueIds:[]}]})}}]});}});
 assert.deepEqual(captured.response_format.json_schema.schema.required,['findings','industryRisks']);assert.ok(JSON.parse(captured.messages.find(m=>m.role==='user').content).evidence.some(e=>e.id==='industry-context'&&e.industry==='飲食店'));assert.equal(analysis.industry,'飲食店');assert.equal(analysis.industryStatus,'ready');assert.equal(analysis.industryRisks.length,1);assert.deepEqual(clean.issues,[]);
});
test('invalid industry references are retried and then omitted while valid technical explanations remain available',async()=>{
 let calls=0;const output={findings:result.issues.map(i=>({issueId:i.id,text:'確認できた設定に見直しの余地があります。',action:'設定を確認してください。',evidenceIds:[i.id],sourceIds:[]})),industryRisks:[{title:'停止リスク',text:'停止の影響を確認します。',check:'代替手段はありますか。',issueIds:['invented']}]};const analysis=await analyzeReport(result,{assessment:{company:{industry:'製造業'}},config,reserve:async()=>true,releases:async()=>[],lookup:async()=>({advisories:[],lookups:[],omitted:0}),providers:async()=>({providers:[],announcements:[]}),request:async()=>{calls++;return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(output)}}]});}});assert.equal(calls,2);assert.equal(analysis.status,'ready');assert.equal(analysis.findingNotes.length,result.issues.length);assert.equal(analysis.industryStatus,'unavailable');assert.equal(analysis.industryRisks,undefined);
});

test('mail-order HP analysis receives actual hearing and observed URL context without evaluation', async()=>{
 const siteContext={status:'observed',cues:['company','contact'],hasForm:false};
 let captured;
 await analyzeReport({issues:[],good:[],limitations:[],techs:[],siteContext},{assessment:{company:{industry:'通信販売'},system:{purpose:'Webサイト'},systemHearing:{systemType:'HP',information:['公開情報のみ'],businessImpact:'一部影響する'}},config,reserve:async()=>true,releases:async()=>[],lookup:async()=>({advisories:[],lookups:[],omitted:0}),providers:async()=>({providers:[],announcements:[]}),request:async(url,options)=>{captured=JSON.parse(options.body);return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({findings:[],industryRisks:[{title:'会社案内の閲覧への影響',text:'表示不具合により会社案内を閲覧しにくくなるおそれがあります。',check:'表示確認の方法を確認してください。',issueIds:[]}]})}}]});}});
 const {evidence}=JSON.parse(captured.messages.find(m=>m.role==='user').content);
 const hearing=evidence.find(e=>e.id==='business-context');
 assert.equal(hearing.systemType,'HP');assert.deepEqual(hearing.information,['公開情報のみ']);
 assert.deepEqual(evidence.find(e=>e.id==='site-context').cues,['company','contact']);
 assert.ok(captured.messages.some(m=>m.role==='system'&&m.content.includes('通信販売業でも対象サイトをEC・注文受付サイトとみなさない')));
});
