import test from 'node:test';
import assert from 'node:assert/strict';
import {executiveReport,statusTone} from '../lib/executive-report.mjs';
const issue=(id,level='medium')=>({id,level,title:id,fix:'保存された対応',evidence:'保存された根拠'});
const context=()=>({result:{score:75,coveragePercent:80,signal:'注意',issues:[issue('legacy-tls'),issue('headers')],evaluation:{policy:'継続利用に向けた見直しを推奨',technical:'要確認',management:'要対応',issueCount:2,managementIssueCount:2,unknowns:['内部は未検証'],checks:[{key:'restore',label:'復元確認',value:'いいえ',status:'要対応'},{key:'securityUpdates',label:'安全性の更新',value:'いいえ',status:'要対応'},{key:'backup',label:'バックアップ',value:'はい',status:'申告あり'}]}}});
test('executive cards preserve the saved policy, score and evidence without mutating the report',()=>{
 const scan=context(),before=JSON.stringify(scan),view=executiveReport(scan);
 assert.equal(view.score,75);assert.equal(view.policy,scan.result.evaluation.policy);assert.equal(view.technicalStatus,'要確認');assert.equal(view.managementCount,2);
 assert.equal(JSON.stringify(scan),before);assert.equal(view.actions[0].evidence,'保存された根拠');
});
test('priority cards include both technical findings and hearing gaps when no urgent findings crowd them out',()=>{
 const view=executiveReport(context());assert.equal(view.actions.length,3);
 assert.deepEqual(view.actions.map(row=>row.source),['技術診断','ヒアリング','ヒアリング']);
 assert.ok(view.actions[1].evidence.includes('申告'));
});
test('confirmed urgent findings are not displaced by management actions',()=>{
 const scan=context();scan.result.issues=[issue('low','low'),issue('critical1','critical'),issue('high','high'),issue('critical2','critical')];
 assert.deepEqual(executiveReport(scan).actions.map(row=>row.id),['technical-critical1','technical-critical2','technical-high']);
});
test('a hearing-only or incomplete report never displays an invented zero score or a safe policy',()=>{
 const scan={assessment:{mode:'hearing'},result:{score:null,issues:[],limitations:['技術診断は未実施']}};
 const view=executiveReport(scan);assert.equal(view.score,null);assert.equal(view.coverage,null);assert.equal(view.technicalStatus,'未確認');assert.equal(view.policy,'判断保留');assert.equal(view.tone,'unknown');assert.equal(view.actions.length,0);assert.equal(view.hearingOnly,true);
});
test('unknown and not applicable answers are separate from management issues and answered checks',()=>{
 const scan=context();scan.result.evaluation.checks.push({key:'unknown',status:'未確認'},{key:'na',status:'該当なし'});
 const view=executiveReport(scan);assert.equal(view.unknownChecks.length,1);assert.equal(view.notApplicableChecks.length,1);assert.equal(view.gaps.length,2);assert.equal(view.goodChecks.length,1);
});
test('legacy reports without an assessment remain readable and have no invented management evaluation',()=>{
 const view=executiveReport({result:{issues:[issue('headers')],signal:'注意',score:89,limitations:[]}});
 assert.equal(view.score,89);assert.equal(view.managementStatus,'未確認');assert.equal(view.hasManagement,false);assert.equal(view.actions.length,1);
});
test('status colours distinguish danger, caution, positive evidence and unknowns',()=>{
 assert.equal(statusTone('緊急対応'),'danger');assert.equal(statusTone('要確認'),'caution');assert.equal(statusTone('指摘なし'),'good');assert.equal(statusTone('未確認'),'unknown');assert.equal(statusTone('参考情報'),'unknown');
});
