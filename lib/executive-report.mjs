// Presentation only: never changes saved evaluations, severities, scores or evidence.
const policies = {
  '継続利用': { tone:'good', title:'必要な更新を続けながら、継続利用を', description:'今回の確認範囲で、直ちに見直しを必要とする問題は確認されていません。' },
  '修正・更新を推奨': { tone:'caution', title:'見つかった問題の修正・更新を進めましょう', description:'指摘事項を管理担当者と確認し、対応する内容と手順を整理しましょう。' },
  '継続利用に向けた見直しを推奨': { tone:'caution', title:'使い続けるために、技術と管理体制の見直しを', description:'今のシステムの課題を確認し、継続利用に必要な対応を整理しましょう。' },
  '再構築の検討を推奨': { tone:'danger', title:'維持の難しさを確認し、再構築も選択肢に', description:'修正・更新の制約を整理し、詳細調査のうえで今後の進め方を検討しましょう。' },
  '判断保留': { tone:'unknown', title:'情報を補ってから、今後の利用を判断しましょう', description:'確認できていない項目があります。追加情報を集めて判断の材料をそろえましょう。' },
};
export function statusTone(status) {
  if (['緊急対応','要対応','危険'].includes(status)) return 'danger';
  if (['要確認','注意'].includes(status)) return 'caution';
  if (['指摘なし','申告範囲で課題なし','安全'].includes(status)) return 'good';
  return 'unknown';
}
const severityRank = {critical:0,high:1,medium:2,low:3,info:4};
const managementActions = {
  securityUpdates:['安全性に関する更新を再開する','更新を行う担当者・頻度・保守契約の対象範囲を確認しましょう。'],
  restore:['バックアップからの復元を確かめる','復元テストを行う環境・担当者・手順を確認しましょう。'],
  backup:['バックアップの取得方法を決める','保存するデータ、取得頻度、保存先を担当者と確認しましょう。'],
  canFix:['修正を依頼できる窓口を確保する','不具合や障害が発生した際の連絡先と対応範囲を確認しましょう。'],
  maintenance:['保守・更新の対応範囲を確認する','契約の有無に加え、修正や更新を誰に依頼できるか確認しましょう。'],
  'company-regularReview':['定期的な点検の機会を設ける','確認する担当者と頻度を決め、点検した内容を記録しましょう。'],
};
export function executiveReport(scan) {
  const result = scan.result || {}, evaluation = result.evaluation;
  const findings = [...(result.issues || [])].sort((a,b)=>(severityRank[a.level] ?? 5)-(severityRank[b.level] ?? 5));
  const checks = evaluation?.checks || [];
  const gaps = checks.filter(row=>row.status === '要対応');
  const technical = findings.map(row=>({id:`technical-${row.id}`,source:'技術診断',tone:['critical','high'].includes(row.level) ? 'danger' : row.level === 'info' ? 'unknown' : 'caution',title:row.id === 'legacy-tls' ? '古い通信方式を見直す' : row.id === 'headers' ? 'ブラウザの保護設定を整える' : row.title,action:row.fix || '管理担当者と確認しましょう。',evidence:row.evidence,href:`#issue-${row.id}`,level:row.level}));
  const management = [...gaps].sort((a,b)=>{
    const order=['canFix','backup','restore','securityUpdates','maintenance'];
    const rank=key=>order.includes(key) ? order.indexOf(key) : order.length;
    return rank(a.key)-rank(b.key);
  }).map(row=>({id:`management-${row.key}`,source:'ヒアリング',tone:'caution',title:managementActions[row.key]?.[0] || `${row.label}の体制を見直す`,action:managementActions[row.key]?.[1] || '現在の状況と対応できる担当者を確認しましょう。',evidence:`${row.label}：${row.value}（回答者の申告）`,href:'#report-management'}));
  const urgent=technical.filter(row=>['critical','high'].includes(row.level));
  const candidates=[...urgent,...(!urgent.length && technical.length ? [technical[0]] : []),...management,...technical];
  const actions=[...new Map(candidates.map(row=>[row.id,row])).values()].slice(0,3);
  const unknowns=evaluation?.unknowns || result.limitations || [];
  const technicalStatus = evaluation?.technical || (result.signal === '安全' ? '指摘なし' : result.signal === '危険' ? '要対応' : result.signal === '注意' ? '要確認' : '未確認');
  const policy = evaluation?.policy || (technicalStatus === '未確認' ? '判断保留' : technicalStatus === '指摘なし' ? '継続利用' : '修正・更新を推奨');
  return {
    policy, ...(policies[policy] || policies['判断保留']), technicalStatus,
    managementStatus:evaluation?.management || '未確認', hasManagement:Boolean(evaluation),
    hasManagementAnswers:checks.some(row => row.status !== '未確認'),
    technicalCount:evaluation?.issueCount ?? findings.length, managementCount:evaluation?.managementIssueCount ?? gaps.length,
    checks, goodChecks:checks.filter(row=>row.status === '申告あり'),
    unknownChecks:checks.filter(row=>row.status === '未確認'), notApplicableChecks:checks.filter(row=>row.status === '該当なし'),
    gaps, actions, unknowns, findings,
    score:Number.isFinite(result.score) ? Math.max(0,Math.min(100,result.score)) : null,
    coverage:Number.isFinite(result.coveragePercent) ? Math.max(0,Math.min(100,result.coveragePercent)) : null,
    hearingOnly:scan.assessment?.mode === 'hearing',
  };
}

export function infrastructureReport(scan) {
  const items=scan.result.infrastructure?.items || [],hearing=scan.assessment?.systemHearing || {};
  const item=key=>items.find(row=>row.key === key);
  const cdn=item('cdn'),origin=item('origin'),ns=item('ns'),mail=item('mx');
  const originKnown=Boolean(origin?.value && origin.status !== '未確認');
  return {hearingOnly:scan.assessment?.mode === 'hearing',environment:hearing.environment || '稼働環境は未回答',
    cdn:{value:cdn?.value || 'CDN・プロキシ',status:cdn?.status || '未確認'},
    origin:{value:originKnown ? origin.value : 'オリジンサーバー',status:originKnown ? origin.status : '外部からは未確認',known:originKnown},
    facts:[{label:'利用サービス',value:Array.isArray(hearing.services) && hearing.services.length ? hearing.services.join('・') : '未回答',source:'ヒアリング'},
      {label:'サーバー管理',value:hearing.serverManager || '未回答',source:'ヒアリング'},
      {label:'DNS管理環境',value:ns?.value || '未確認',source:ns?.status || '未確認'},
      {label:'メール環境',value:mail?.value || '未確認',source:mail?.status || '未確認'}]};
}

// Keep only the requested appendix; all raw assessment and infrastructure data
// remain saved for analysis, history and future provider research.
export function reportAppendixSections(sections) {
  return sections.filter(section => section.title === '過去のヒアリング回答');
}
