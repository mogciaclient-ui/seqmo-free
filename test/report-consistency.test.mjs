import test from 'node:test';
import assert from 'node:assert/strict';
import {parse} from 'parse5';
import {scopeFixture,hospitalReviewFixture} from '../test-support/scope-sample.mjs';
import {customerReport,customerReportHtml} from '../lib/customer-report.mjs';
import {reportDocumentHtml} from '../lib/pdf.mjs';
import {issueAnchorId,issueAnchorFragment} from '../lib/finding-anchor.mjs';
function nodes(root,predicate){return [...(predicate(root)?[root]:[]),...(root.childNodes || []).flatMap(node=>nodes(node,predicate))];}
function attr(node,key){return node.attrs?.find(a=>a.name===key)?.value;}
const text=node=>node.nodeName==='#text'?node.value:(node.childNodes || []).map(text).join('');
function clean(){const scan=scopeFixture();scan.assessment.companyHearing.securityMeasures=['UTM・ファイアウォール'];Object.assign(scan.assessment.systemHearing,{manager:'自社',securityMaintenance:'定期的に実施',incidentSupport:'保守契約あり',vendorContact:'つく',serverLocation:'レンタルサーバー'});return scan;}
test('company overview counts the same problems as the individual report and excludes supplemental actions',()=>{
 const management=scopeFixture(),healthy=clean(),mixed=hospitalReviewFixture();
 management.assessment.system={name:'管理面の課題あり'};healthy.assessment.system={name:'補足確認のみ'};mixed.assessment.system={name:'技術と管理の課題あり'};
 const rows=[management,healthy,mixed],before=structuredClone(rows);
 assert.equal(customerReport(management).priorityCount,4);assert.equal(customerReport(management).cards.length,0);
 assert.equal(customerReport(healthy).priorityCount,0);assert.equal(customerReport(healthy).scope.actions.length,3);
 const document=parse(reportDocumentHtml(management,{companyScans:rows}));
 const overview=nodes(document,node=>node.tagName==='section'&&attr(node,'class')==='customer-report')[0];
 const summaries=nodes(overview,node=>node.tagName==='article').map(text);
 for(const [i,row] of rows.entries())assert.ok(summaries[i].includes(`優先項目 ${customerReport(row).scope.counts.bad}件`));
 assert.deepEqual(rows,before);
});
test('legacy company reports keep their original grouping count',()=>{
 const scan=scopeFixture();delete scan.assessment;scan.result.score=75;scan.result.issues=[{id:'headers',title:'保護設定',level:'medium',evidence:'fixture'},{id:'header-values',title:'設定値',level:'medium',evidence:'fixture'}];
 const v=customerReport(scan);assert.equal(v.priorityCount,v.cards.length);assert.ok(reportDocumentHtml(scan,{companyScans:[scan]}).includes(`優先項目 ${v.cards.length}件`));
});
test('visible findings have matching fragment IDs in modern and legacy reports, including encoded characters',()=>{
 const original=hospitalReviewFixture();original.result.issues.push({id:'odd /#%"&',title:'記号を含む指摘',level:'info',evidence:'fixture'});
 for(const version of [3,4]){
  const scan=structuredClone(original);scan.assessment.companyHearingVersion=version;scan.assessment.systemHearingVersion=version;
  const document=parse(customerReportHtml(scan));const targets=nodes(document,node=>attr(node,'id')?.startsWith('issue-'));
  for(const finding of scan.result.issues){const id=issueAnchorId(finding.id);assert.equal(targets.filter(node=>attr(node,'id')===id).length,1);assert.equal(decodeURIComponent(issueAnchorFragment(finding.id).slice(1)),id);assert.ok(text(targets.find(node=>attr(node,'id')===id)).includes(finding.evidence));}
  const print=parse(reportDocumentHtml(scan));assert.equal(nodes(print,node=>attr(node,'id')?.startsWith('issue-')).length,0,'PDF render omits browser fragment IDs');
 }
});
