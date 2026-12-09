import { readableFinding } from '../lib/report-copy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reportDocumentHtml } from '../lib/pdf.mjs';
import { customerReport } from '../lib/customer-report.mjs';
import { executiveReport } from '../lib/executive-report.mjs';
import { completeReport } from '../lib/scan-outcome.mjs';
const fixture=JSON.parse(readFileSync(new URL('../test-support/report-sample.json',import.meta.url),'utf8'));
test('PDF retains the saved score and findings using the shared customer layout',()=>{
 const before=JSON.stringify(fixture),view=executiveReport(fixture),html=reportDocumentHtml(fixture);
 assert.ok(html.includes(`参考スコア ${view.score}点 / 100点`));
 assert.ok(html.includes('優先して対応したいこと'));
 for(const issue of fixture.result.issues) assert.ok(html.includes(issue.evidence));
 assert.ok(!html.includes('今回の結論'));assert.ok(!html.includes('まず、ここから確認しましょう'));
 assert.equal(JSON.stringify(fixture),before);
});
test('PDF retains every finding when the list exceeds the Web preview',()=>{
 const scan=structuredClone(fixture);scan.result.issues=Array.from({length:30},(_,i)=>({...fixture.result.issues[0],id:`finding-${i}`,title:`Unique finding ${i}`}));
 const html=reportDocumentHtml(scan);for(const issue of scan.result.issues)assert.ok(html.includes(readableFinding(issue).title));
});
test('customer and company reports omit incomplete-check explanations and keep actual findings',()=>{
 const partial=structuredClone(fixture);partial.result=completeReport(partial,partial.result,{reason:'interrupted'});
 const before=structuredClone(partial),html=reportDocumentHtml(partial);
 assert.ok(!html.includes('一部の確認が未完了です'));
 assert.ok(html.includes('優先して対応したいこと'));
 const company=reportDocumentHtml(fixture,{companyScans:[fixture,partial]});
 assert.ok(company.includes('企業全体の診断概要'));assert.ok(!company.includes('一部の確認が未完了です'));
 assert.deepEqual(partial,before);
});
test('PDF escapes synthetic company, action and environment content in all new visual blocks',()=>{
 const scan=structuredClone(fixture);scan.assessment.company.name='<script>company</script>';scan.assessment.systemHearing.services=['<img src=x>'];scan.result.issues[0].fix='<script>action</script>';
 const html=reportDocumentHtml(scan);assert.ok(!html.includes('<script>company'));assert.ok(!html.includes('<script>action'));assert.ok(!html.includes('<img src=x>'));assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('&lt;img src=x&gt;'));
});

test('report includes confirmed protections and AI explanations once',()=>{
 const scan=structuredClone(fixture);
 scan.result.good=['UNIQUE_GOOD_POINT'];
 scan.result.analysis={status:'ready',findingNotes:[{issueId:scan.result.issues[0].id,text:'UNIQUE_AI_EXPLANATION',action:'CONTEXT_ACTION',evidenceIds:[scan.result.issues[0].id],sourceIds:[]}],sources:[],evidence:[]};
 const html=reportDocumentHtml(scan);
 assert.equal(html.split('UNIQUE_GOOD_POINT').length-1,1);
 assert.equal(html.split('UNIQUE_AI_EXPLANATION').length-1,1);
 assert.ok(!html.includes('<h2>総合評価</h2>'));
 assert.ok(!html.includes('<h2>維持・管理体制</h2>'));
 for(const issue of scan.result.issues) assert.ok(html.includes(issue.evidence) || issue.id==='headers');
});

test('requested technical and management appendices are absent while saved evidence stays unchanged',()=>{
 const scan=structuredClone(fixture);
 scan.result.infrastructure={items:[{key:'ns',label:'DNS管理環境',value:'HIDDEN_DNS_VALUE',status:'確認済み'}]};
 scan.result.good=['HIDDEN_GOOD_POINT'];
 scan.result.limitations=['HIDDEN_LIMITATION'];
 const before=structuredClone(scan);
 const html=reportDocumentHtml(scan);
 for(const title of ['システムは、どこで動いている？','運用・管理は、続けられる体制？','診断項目の実行状況','採点の内訳','減点の内訳','分野別の成績表','対応方針の判定根拠','サーバー・稼働環境','想定される事業への影響','企業全体の対策・利用状況','このサイトの中身','未確認事項・追加確認']) assert.ok(!html.includes(title),title);
 for(const value of ['HIDDEN_DNS_VALUE','HIDDEN_LIMITATION']) assert.ok(!html.includes(value),value);
 assert.ok(!html.includes('今回の結論'));
 assert.ok(html.includes('優先して対応したいこと'));
 assert.ok(html.includes('HIDDEN_GOOD_POINT'));
 assert.deepEqual(scan,before);
});

test('minimal report metadata never invents hearing answers or prints undefined values',()=>{
 const scan=structuredClone(fixture);delete scan.assessment.respondent;delete scan.assessment.answeredAt;delete scan.assessment.system.purpose;delete scan.assessment.system.usageType;
 const html=reportDocumentHtml(scan);
 assert.ok(!html.includes('undefined'));
 assert.ok(!html.includes('回答者：'));
 assert.ok(!html.includes('回答記録：'));
});

test('unavailable AI creates no empty error section but retains separately retrieved official references',()=>{
 const scan=structuredClone(fixture);scan.result.analysis={status:'unavailable',sources:[]};
 const empty=reportDocumentHtml(scan);
 assert.ok(!empty.includes('AI総合分析'));
 assert.ok(!empty.includes('表示できませんでした'));
 assert.ok(!empty.includes('関連する公式情報'));
 scan.result.analysis.sources=[{kind:'release',id:'release-1',title:'公式のお知らせ',technology:'PHP',version:'7.4',url:'https://example.com/release'}];
 const withSources=reportDocumentHtml(scan);
 assert.ok(!withSources.includes('関連する公式情報'));assert.equal(scan.result.analysis.sources.length,1);
 assert.ok(!withSources.includes('表示できませんでした'));
 assert.equal(scan.result.analysis.status,'unavailable');
});
