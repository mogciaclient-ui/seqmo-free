import test from 'node:test';import assert from 'node:assert/strict';import {validateIndustryRisks,industryReport} from '../lib/industry-risk.mjs';import {customerReportHtml,customerReport} from '../lib/customer-report.mjs';import {reportHtml} from '../lib/pdf.mjs';
const risk={title:'予約受付の停止',text:'予約をサイトで受け付ける場合、停止すると来店機会を失うおそれがあります。',check:'予約受付が停止した場合の代替手段を確認してください。',issueIds:[]};
test('business risks require bounded text and real finding references',()=>{
 assert.equal(validateIndustryRisks([risk],[]).length,1);for(const value of [[],[...Array(4).fill(risk)],[{...risk,issueIds:['invented']}],[{...risk,text:'https://evil.example'}],[{...risk,title:'a'.repeat(81)}]])assert.equal(validateIndustryRisks(value,[]),null);
 assert.deepEqual(validateIndustryRisks([{...risk,issueIds:['headers']}],[{id:'headers'}])[0].issueIds,['headers']);
});
test('Web and PDF explain industry risk without changing score or measured cards; absent industry hides the section',()=>{
 const scan={url:'https://example.com',assessment:{company:{name:'検証企業',industry:'飲食店'}},result:{score:100,coverage:true,issues:[],good:[],analysis:{status:'ready',industryStatus:'ready',industry:'飲食店',industryRisks:[risk]}}};const before=structuredClone(scan),web=customerReportHtml(scan),pdf=reportHtml(scan);
 for(const html of [web,pdf]){assert.ok(html.includes('業種から見た経営リスク'));assert.ok(html.includes('飲食店'));assert.ok(html.includes('業種・回答からの確認観点'));assert.ok(html.includes('予約受付の停止'));}assert.equal(customerReport(scan).score,100);assert.equal(customerReport(scan).cards.length,0);assert.deepEqual(scan,before);
 scan.result.analysis.industry='別業種';assert.equal(industryReport(scan).status,'unavailable');assert.ok(!customerReportHtml(scan).includes('予約受付の停止'));
 scan.assessment.company.industry='';assert.equal(industryReport(scan),null);assert.ok(!customerReportHtml(scan).includes('業種から見た経営リスク'));
});
test('industry and generated text are escaped and invalid results are never labelled as completed',()=>{
 const scan={url:'https://example.com',assessment:{company:{industry:'<script>industry</script>'}},result:{issues:[],analysis:{status:'ready',industryStatus:'ready',industry:'<script>industry</script>',industryRisks:[{...risk,title:'<img src=x onerror=alert(1)>'}]}}};const html=customerReportHtml(scan);assert.ok(html.includes('&lt;script&gt;'));assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<script>industry'));
 scan.result.analysis.industryRisks=[{...risk,issueIds:['invented']}];assert.equal(industryReport(scan).status,'unavailable');
});
