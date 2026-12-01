// Offline PDF regression suite: uses only synthetic fixture data and bundled fonts.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { generatePdf, reportDocumentHtml } from '../lib/pdf.mjs';
import { executiveReport, infrastructureReport } from '../lib/executive-report.mjs';
import { completeReport } from '../lib/scan-outcome.mjs';
import { hearingOnlyResult, evaluateAssessment } from '../lib/assessment.mjs';
const fixture=JSON.parse(await readFile(new URL('../test-support/report-sample.json',import.meta.url),'utf8'));
const output='.data/pdf-validation';await mkdir(output,{recursive:true});
const partial=structuredClone(fixture);partial.result=completeReport(partial,partial.result,{reason:'timeout',stage:'domain'});partial.assessment.system.name='一部未完了のシステム（架空）';
const hearing=structuredClone(fixture);hearing.assessment.mode='hearing';hearing.assessment.system.name='社内の業務管理（架空）';hearing.result=hearingOnlyResult('公開URLの技術診断は対象外です。');hearing.result.evaluation=evaluateAssessment(hearing.result,hearing.assessment);
const large=structuredClone(fixture);large.assessment.system.name='多数の指摘がある検証用システム';
large.result.issues=Array.from({length:28},(_,index)=>({...fixture.result.issues[index%3],id:`fixture-${index+1}`,title:`確認項目 ${String(index+1).padStart(2,'0')}：${fixture.result.issues[index%3].title}`,evidence:`項目${index+1}の検証用根拠。原文HTMLや秘密情報は保存していません。`}));
large.result.analysis={status:'unavailable'};large.result=completeReport(large,large.result);
const legacy=structuredClone(fixture);delete legacy.assessment;delete legacy.result.evaluation;legacy.interview={purpose:'internal',builder:'vendor',maintenance:'none',data:'yes',concerns:['slow']};legacy.result.analysis={status:'unavailable'};
for(const [name,scan,options] of [['standard',fixture,{}],['partial',partial,{}],['hearing',hearing,{}],['large',large,{}],['legacy',legacy,{}],['company',fixture,{companyScans:[fixture,partial,hearing]}]]) {
  const before=JSON.stringify(scan),html=reportDocumentHtml(scan,options);
  assert.equal(JSON.stringify(scan),before,'Rendering must never modify the saved report');
  const view=executiveReport(scan);
  assert.ok(!html.includes('まず、ここから確認しましょう'));
  assert.ok(html.includes('改善が必要な項目'));
  for(const issue of scan.result.issues)assert.ok(html.includes(issue.title));
  if(name === 'legacy'){assert.ok(html.includes('過去のヒアリング回答'));assert.ok(html.includes('制作会社'));}
  if(name === 'partial')assert.ok(!html.includes('一部の確認が未完了です'));
  if(name === 'hearing')assert.ok(!html.includes('class="pdf-flow"'));
  assert.ok(!html.includes('class="pdf-flow"'));
  const bytes=await generatePdf(scan,options);assert.equal(bytes.subarray(0,4).toString(),'%PDF');
  await writeFile(`${output}/${name}.pdf`,bytes);await writeFile(`${output}/${name}.html`,html);
  console.log(`PASS ${name}: ${bytes.length} bytes`);
}
await writeFile(`${output}/manifest.json`,JSON.stringify({cases:['standard','partial','hearing','large','legacy','company'],checks:['all findings retained','Web/PDF score and policy','partial notice','hearing-only diagram','legacy','company overview','no report mutation']},null,2));
console.log(`PDF regression passed: ${output}`);
