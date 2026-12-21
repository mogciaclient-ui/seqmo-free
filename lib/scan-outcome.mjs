import {scopeReport,isScopeAssessment} from './scope-report.mjs';
import { assessmentScore } from './hearing-risk.mjs';
import { scoreReport, isMailFinding } from './grading.mjs';
import { evaluateAssessment, technicalFindings, ruleVersion } from './assessment.mjs';

export class LeaseLostError extends Error {
  constructor() { super('診断の処理権限が失効しました。'); this.name = 'LeaseLostError'; }
}
export class ScanTimeoutError extends Error {
  constructor(stage) { super('診断の実行時間を超えました。'); this.name = 'ScanTimeoutError'; this.code = 'SCAN_TIMEOUT'; this.stage = stage; }
}
export function failureKind(error) {
  return error?.name === 'ScanTimeoutError' || ['AbortError','TimeoutError'].includes(error?.name) || ['ETIMEDOUT','ABORT_ERR','SCAN_TIMEOUT'].includes(error?.code) ? 'timeout' : 'error';
}
export const interruptedReasons = {
  timeout:'実行時間の上限に達したため、一部の確認を完了できませんでした。',
  interrupted:'診断処理が中断されたため、一部の確認を完了できませんでした。',
  error:'診断処理の一部でエラーが発生し、確認を完了できませんでした。',
};
export function emptyScanResult() {
  return {date:new Date().toISOString(),score:null,signal:'判定保留',coverage:false,coveragePercent:0,issues:[],good:[],observations:[],limitations:[],techs:[],thirdParties:[],expiries:[],categoryGrades:[],infrastructure:{items:[],tasks:[]},tasks:[],summary:'確認できた範囲だけを掲載しています。'};
}
// Only structured, already-redacted report data may be checkpointed. No HTML,
// response headers, credentials, exceptions or raw network logs are retained.
export function reportCheckpoint(result) {
  const keys=['date','score','technicalScore','customerVerdict','signal','coverage','coveragePercent','issues','good','observations','limitations','techs','thirdParties','extendedChecks','siteContext','expiries','categoryGrades','infrastructure','tasks','summary','upkeep','reputation','analysis','scoringIssues','ruleVersion','method','evaluation','completion'];
  return structuredClone(Object.fromEntries(keys.filter(key=>result[key] !== undefined).map(key=>[key,result[key]])));
}
export function hasUsefulCheckpoint(result) {
  return Boolean(result && ((result.method === 'hearing' && typeof result.evaluation?.policy === 'string') || result.coverage || ['issues','good','observations','techs'].some(key=>result[key]?.length) || result.infrastructure?.items?.length || result.tasks?.some(task=>task.state === 'completed')));
}
export function completeReport(row, checkpoint, {reason, stage, now = Date.now()} = {}) {
  const result={...emptyScanResult(),...reportCheckpoint(checkpoint || {})};
  result.issues=result.issues.filter(issue=>!isMailFinding(issue));
  if(result.extendedChecks){delete result.extendedChecks.mail;}
  result.tasks=result.tasks.filter(task=>task.key!=='mail');
  const failedTasks=(result.tasks || []).filter(task=>['timeout','error','interrupted'].includes(task.state));
  const partial=Boolean(reason || failedTasks.length);
  const kind=reason || (failedTasks.some(task=>task.state === 'timeout') ? 'timeout' : 'error');
  if (partial) {
    result.limitations=[...new Set([...result.limitations,interruptedReasons[kind] || interruptedReasons.error])];
    result.tasks=result.tasks.map(task=>['queued','running'].includes(task.state) ? {...task,state:task.state === 'queued' ? 'skipped' : reason === 'timeout' ? 'timeout' : reason === 'interrupted' ? 'interrupted' : 'error',reason:'未完了のため判定していません。'} : task);
  }
  result.completion={status:partial ? 'partial' : 'complete',reason:partial ? kind : null,stage:stage || checkpoint?.completion?.stage || failedTasks[0]?.key || null,finishedAt:new Date(now).toISOString()};
  if (row.assessment) {
    result.scoringIssues=technicalFindings(result);
    if (row.assessment.mode !== 'hearing') {
      const checked=Object.fromEntries((result.categoryGrades || []).map(group=>[group.key,group.grade]));
      Object.assign(result,scoreReport([...result.scoringIssues],row.config,result.coverage,checked));
      result.technicalScore=result.score;
      const customer=assessmentScore(result.technicalScore,row.assessment);
      result.score=customer.score;result.customerVerdict=customer.label;
    }
    if(isScopeAssessment(row.assessment)){const scoped=scopeReport({...row,result});result.score=scoped.score;result.customerVerdict=scoped.label;}
    result.ruleVersion=ruleVersion;
    result.method=row.assessment.mode === 'hearing' ? 'hearing' : row.assessment.inspection?'public-authorized':'public-passive';
    result.evaluation=evaluateAssessment(result,row.assessment);
  }
  return result;
}
export function completionNotice(result) {
  if (result?.completion?.status !== 'partial') return null;
  return {title:'一部の確認が未完了です',message:interruptedReasons[result.completion.reason] || interruptedReasons.error,detail:'確認済みの結果を保存しています。未完了の項目は「問題なし」と判定していません。'};
}
// The losing task is observed, and the abort signal prevents later network
// requests or saves. A non-cooperative promise cannot delay report recovery.
export async function withTimeLimit(run, milliseconds, controller, stage) {
  let timer;
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{const error=new ScanTimeoutError(stage);controller.abort(error);reject(error);},milliseconds);});
  try {return await Promise.race([Promise.resolve().then(()=>run(controller.signal)),timeout]);}
  finally {clearTimeout(timer);}
}
