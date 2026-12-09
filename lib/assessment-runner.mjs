import { scanSite } from './scan.mjs';
import { classifyIndustryReport } from './industry-classification.mjs';
import { hearingOnlyResult } from './assessment.mjs';
import { badAddress } from './target.mjs';
import { LeaseLostError, completeReport, emptyScanResult, failureKind, hasUsefulCheckpoint, reportCheckpoint, withTimeLimit } from './scan-outcome.mjs';

export async function executeAssessment(row, {update,scan = scanSite,analyze = classifyIndustryReport,scanTimeoutMs = row.assessment?.inspection ? 100000 : 45000,analysisTimeoutMs = 10000}) {
  if (row.assessment?.mode === 'external' && (!row.assessment.authorized || !row.assessment.actor?.uid || row.assessment.scope?.url !== row.url)) throw Error('診断対象の許可範囲を確認できません。');
  let checkpoint=emptyScanResult(), accepting=true, storageFailed=false;
  const controller=new AbortController();
  const save=async change=>{
    try {
      if (!(await update(change))) throw new LeaseLostError();
    } catch(error) {storageFailed=true;accepting=false;controller.abort();throw error;}
  };
  const progress=async(step,issues,good,partial)=>{
    if (!accepting || controller.signal.aborted) throw new LeaseLostError();
    if (partial) checkpoint=reportCheckpoint(partial);
    await save({step,phase:'technical',result:{issuesCount:issues,goodCount:good},...(partial ? {checkpoint,checkpointAt:Date.now()} : {})});
  };
  let result;
  try {
    result=row.assessment?.mode === 'hearing'
      ? hearingOnlyResult('URLなし・許可未確認などのため、外部診断は対象外です。')
      : await withTimeLimit(signal=>scan(row,row.config,progress,{signal}),scanTimeoutMs,controller,'technical');
  } catch(error) {
    accepting=false;
    controller.abort();
    if (storageFailed || error instanceof LeaseLostError || error.message === badAddress) throw error;
    if (!hasUsefulCheckpoint(checkpoint)) throw error;
    result=completeReport(row,checkpoint,{reason:failureKind(error),stage:'technical'});
  }
  accepting=false;
  if (!result.tasks?.length) result.tasks=[{key:'technical',state:row.assessment?.mode === 'hearing' ? 'not_applicable' : result.coverage ? 'completed' : 'error'}];
  result=completeReport(row,result,{reason:result.completion?.status === 'partial' ? result.completion.reason : undefined});
  // Persist the full rule-based report before optional AI work. If the process
  // dies now, lease recovery can publish this exact result without re-scanning.
  result.tasks=[...result.tasks.filter(task=>task.key !== 'analysis'),{key:'analysis',state:'running'}];
  await save({step:4,phase:'analysis',checkpoint:reportCheckpoint(result),checkpointAt:Date.now()});
  const analysisController=new AbortController();
  try {
    // Pass a copy: an AI adapter cannot mutate saved severity, score or policy.
    result.analysis=await withTimeLimit(signal=>analyze(structuredClone(result),{assessment:row.assessment,signal}),analysisTimeoutMs,analysisController,'analysis');
    result.tasks=[...result.tasks.filter(task=>task.key !== 'analysis'),{key:'analysis',state:result.analysis?.status === 'ready' ? 'completed' : 'skipped'}];
  } catch(error) {
    result.analysis={status:'unavailable',checkedAt:new Date().toISOString(),failure:{reason:failureKind(error),stage:'analysis'}};
    result.tasks=[...result.tasks.filter(task=>task.key !== 'analysis'),{key:'analysis',state:failureKind(error)}];
    result=completeReport(row,result,{reason:failureKind(error),stage:'analysis'});
  }
  result=completeReport(row,result,{reason:result.completion?.status === 'partial' ? result.completion.reason : undefined,stage:result.completion?.stage});
  await save({step:5,phase:'finished',state:'completed',result});
  return result;
}
