import { idPattern } from './assessment.mjs';
import { normalize } from './target.mjs';
export function retryMetadata(scan, input, actor, now=Date.now()) {
  if (!scan?.assessment || !['external','hearing'].includes(scan.assessment.mode)) throw Error('企業・システムの登録画面から再診断してください。');
  if (!['failed','timed_out'].includes(scan.state) && !(scan.state === 'completed' && scan.result?.completion?.status === 'partial')) throw Error('失敗または一部未完了の診断だけを再実行できます。');
  if (!idPattern.test(input?.key || '')) throw Error('再診断の操作を読み込み直してください。');
  const assessment=structuredClone(scan.assessment);
  if (assessment.mode === 'external') {
    if (input.authorized !== true) throw Error('同じ対象・範囲の診断許可を再確認してください。');
    const url=normalize(scan.url);
    if (url.href !== assessment.scope?.url || !assessment.authorized) throw Error('診断対象の許可範囲を確認できません。');
    assessment.authorizedAt=now;
  }
  if(assessment.scope)delete assessment.scope.publicPolicyHost;
  assessment.actor=actor;
  return {companyId:scan.companyId,systemId:scan.systemId,assessment,retryOf:scan.id,retryKey:input.key};
}
