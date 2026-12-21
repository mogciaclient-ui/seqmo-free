import {reportRules} from './report-rules.mjs';
import {scopeReport,isScopeAssessment} from './scope-report.mjs';
import { isMailFinding } from './grading.mjs';
import { hearingRisk } from './hearing-risk.mjs';
import { interviewContext } from './interview.mjs';
import { normalize } from './target.mjs';
import { domainFor } from './domain-checks.mjs';

import { purposes, usageTypes, informationTypes, defaultServices, companyQuestions, systemQuestions, legacyCompanyQuestions, legacySystemQuestions, hearingQuestions, hearingVersion, hearingAnswer, otherSelected } from './assessment-schema.mjs';
export * from './assessment-schema.mjs';
export const ruleVersion = 'seqmo-free-4.0';
export const idPattern = /^[a-f0-9-]{36}$/i;
const text = (input, key, max = 200) => {
  const value = input?.[key] ?? '';
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u0008]/.test(value)) throw Error(`${key}の入力を確認してください。`);
  return value.trim();
};
export function parseCompany(input) {
  const row = Object.fromEntries(['name','industry','referral','note'].map(key => [key,text(input,key,key === 'note' ? 2000 : 200)]));
  if (!row.name) throw Error('企業名を入力してください。');
  return row;
}
export function parseServices(input) {
  if (!Array.isArray(input) || !input.length || input.length > 40 || input.some(v => typeof v !== 'string' || !v.trim() || v.length > 80)) throw Error('サービス名を1〜40件、各80文字以内で指定してください。');
  return [...new Set([...input.map(v => v.trim()),'その他','分からない'])];
}
export function parseAnswers(input, questions) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('ヒアリング回答を確認してください。');
  const result = {};
  if (Object.keys(input).some(key => !questions.some(q => q.key === key))) throw Error('未対応の質問が含まれています。');
  for (const question of questions) {
    const value = input[question.key];
    if (value === undefined || value === '' || Array.isArray(value) && !value.length) { if(question.required) throw Error(`${question.title}に回答してください。`); continue; }
    const values = question.multiple ? value : [value];
    if (!Array.isArray(values) || values.length > question.options.length || values.some(v => ![...question.options,'未確認','該当しない'].includes(v))) throw Error(`${question.title}の回答を確認してください。`);
    if (!values.length) continue;
    if (question.required && values.some(v=>!question.options.includes(v))) throw Error(`${question.title}に回答してください。`);
    const exclusive = question.exclusive || ['不明','分からない','未確認','該当しない','特にない','特に不満はない'];
    if (values.length > 1 && values.some(v => exclusive.includes(v))) throw Error('不明・該当なし等は単独で選択してください。');
    result[question.key] = question.multiple ? [...new Set(values)] : value;
  }
  return result;
}
export function parseHearingOther(input, answers, questions) {
  if (input === undefined) return {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('その他の内容を確認してください。');
  const supported = questions.filter(q => q.other);
  if (Object.keys(input).some(key => !supported.some(q => q.key === key))) throw Error('未対応の自由記入項目が含まれています。');
  const result = {};
  for (const question of supported) {
    const value = text(input, question.key, 500);
    if (value && otherSelected(answers[question.key])) result[question.key] = value;
  }
  return result;
}
export function parseSystem(input) {
  const row = Object.fromEntries(['name','purpose','usageType','url','introduced','users','importance','note'].map(key => [key,text(input,key,key === 'note' ? 2000 : key === 'url' ? 2048 : 200)]));
  if (input.hearingVersion >= 3) {
    if (!row.url) throw Error('公開サイトのURLを入力してください。');
    row.purpose = ({ホームページ:'Webサイト',HP:'Webサイト',EC:'ECサイト',顧客管理:'顧客管理',業務管理:'社内業務管理',その他:'その他'})[input.hearing?.systemType] || '';
  } else if (!row.name || !purposes.includes(row.purpose) || !usageTypes.includes(row.usageType)) throw Error('システム名・用途・利用形態を入力してください。');
  if (row.importance && !['高','中','低','不明'].includes(row.importance)) throw Error('重要度を確認してください。');
  let externalEligible = false;
  if (row.url) {
    let url;
    try { url = new URL(/^[A-Za-z][A-Za-z\d+.-]*:\/\//.test(row.url) ? row.url : `https://${row.url}`); }
    catch { throw Error('URLの形式を確認してください。'); }
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw Error('認証情報を含まないHTTP(S)のURLを入力してください。');
    url.search = ''; url.hash = '';
    row.url = url.href;
    try { row.url = normalize(row.url).href; externalEligible = true; } catch { /* Internal URLs can be registered for hearing-only assessments. */ }
  }
  if (input.hearingVersion >= 3 && !row.name) row.name=row.url ? new URL(row.url).hostname : row.purpose || '診断対象のシステム';
  const info = input.hearingVersion >= 3 ? input.hearing?.information || [] : input.information || [];
  const allowedInformation = input.hearingVersion >= 3 ? hearingQuestions(false,input.hearingVersion).find(q => q.key === 'information').options : informationTypes;
  if (!Array.isArray(info) || info.length > allowedInformation.length || info.some(v => !allowedInformation.includes(v)) || info.length > 1 && info.some(v => ['特にない','分からない','公開情報のみ'].includes(v))) throw Error('取り扱う情報を確認してください。');
  return { ...row, externalEligible, information:[...new Set(info)] };
}
export function assessmentContext(company, system, input, actor, now = Date.now()) {
  if (!company || !system || system.companyId !== company.id) throw Error('企業・システムを確認してください。');
  if (!['external','hearing'].includes(input.mode)) throw Error('診断方法を選択してください。');
  let url;
  if (input.mode === 'external') {
    if (input.authorized !== true) throw Error('対象と範囲の診断許可を確認してください。');
    url = normalize(system.url);
  }
  const {hearing, ...systemInfo} = system;
  return { ...(system.hearingVersion>=4?{reportRulesSnapshot:structuredClone(reportRules(process.env.SEQMO_REPORT_PARTNER))}:{}),company:{name:company.name,industry:company.industry || ''},system:systemInfo,
    companyHearing:company.hearing || {}, systemHearing:hearing || {},
    companyHearingVersion:company.hearingVersion || 2, systemHearingVersion:system.hearingVersion || 2,
    companyHearingOther:company.hearingOther || {}, systemHearingOther:system.hearingOther || {}, respondent:system.respondent,
    answeredAt:system.answeredAt, companyAnsweredAt:company.answeredAt,companyRespondent:company.respondent,
    mode:input.mode,actor,authorized:input.mode === 'external',authorizedAt:url ? now : null,
    scope:url ? {url:url.href,host:url.hostname,ports:[80,443],methods:['GET','TLS_HANDSHAKE'],publicDnsDomain:domainFor(url.hostname)} : null };
}
export const technicalFindings = result => (result.issues || []).filter(i => !['domain-expiry','url-reputation'].includes(i.id) && !isMailFinding(i));
export function hearingOnlyResult(reason) {
  return { date:new Date().toISOString(), score:null, signal:'判定保留', coverage:false, coveragePercent:0, issues:[], good:[], observations:[], limitations:[reason,'技術診断は実施していません。'], techs:[], thirdParties:[], expiries:[], categoryGrades:[], summary:'ヒアリングに基づく管理状況の確認です。技術的な安全性は未確認です。' };
}
const unknown = v => !v || ['不明','分からない','未確認'].includes(v);
export function evaluateAssessment(result, context) {
  const s = context.systemHearing || {}, c = context.companyHearing || {};
  if(isScopeAssessment(context)){
    const v=scopeReport({assessment:context,result});
    const checks=v.items.filter(i=>i.source==='ヒアリング'&&i.key!=='cms').map(i=>({key:i.key,label:i.label,value:i.detail,status:i.status==='good'?'申告あり':i.status==='bad'?'要対応':'未確認',source:'ヒアリングによる申告'}));
    return {version:ruleVersion,policy:v.conclusion,reasons:v.priority?.evidence || [],technical:v.publicCounts.bad?'要対応':v.publicCounts.unknown?'未確認':'指摘なし',management:v.internalCounts.bad?'要対応':v.internalCounts.unknown?'未確認':'申告範囲で課題なし',checks,unknowns:v.items.filter(i=>i.status==='unknown').map(i=>`${i.label}は未確認です。`),impact:v.priority?[v.priority.impact]:[],issueCount:v.publicCounts.bad,managementIssueCount:checks.filter(i=>i.status==='要対応').length,scope:'公開情報とヒアリングの回答',disclaimer:'内部の安全性や被害の有無は未検証です。'};
  }
  const checks = context.systemHearingVersion >= 3 ? [
    ['manager','システムの管理者','管理者不在'],['securityMaintenance','安全性の点検・更新','実施していない'],['incidentSupport','問題発生時の対応先','対応先なし'],
  ].map(([key,label,negative]) => ({key,label,value:s[key] || '未確認',status:unknown(s[key]) ? '未確認' : s[key] === negative ? '要対応' : '申告あり',source:'ヒアリングによる申告'})) : [
    ['maintenance','保守契約','なし'],['canFix','修正対応','できない'],['securityUpdates','安全性の更新','いいえ'],['canUpgrade','バージョンアップ','いいえ'],['backup','バックアップ','いいえ'],['restore','復元確認','いいえ'],['export','データ取り出し','いいえ'],['incidentContact','障害時の連絡先','いいえ'],['activityLogs','操作履歴の確認','いいえ'],['records','対応記録','いいえ'],['supportAwareness','サポート状況の把握','いいえ'],['pastAssessment','過去の安全性診断','いいえ'],['runtimeUpdates','実行環境の更新','行われていない'],['contractor','サーバー契約者',null],['serverManager','サーバー管理者',null],['consoleAccess','管理画面へのアクセス',null],
  ].map(([key,label,negative]) => ({ key,label,value:s[key] || '未確認',status:unknown(s[key]) ? '未確認' : s[key] === '該当しない' ? '該当なし' : s[key] === negative ? '要対応' : '申告あり',source:'ヒアリングによる申告' }));
  const companyChecks = (context.companyHearingVersion >= 3 ? [['itStaff','社内のIT担当者','いない'],['securityReview','定期的な安全性確認','確認していない']] : [['administrator','社内管理担当者','いない'],['regularReview','定期的な安全性確認','いいえ'],['incidentContact','企業の相談先','いいえ'],['securityRecords','対策の記録','いいえ']]).map(([key,label,negative]) => ({key:`company-${key}`,label,value:c[key] || '未確認',status:unknown(c[key]) ? '未確認' : c[key] === '該当しない' ? '該当なし' : (c[key] === negative || key==='securityReview' && c[key]==='問題発生時のみ') ? '要対応' : '申告あり',source:'ヒアリングによる申告'}));
  checks.push(...companyChecks);
  if(hearingRisk(context).combined) checks.push({key:'combined-management-risk',label:'長期利用・個人情報・定期点検の不足',value:'5年以上の利用と個人情報等の取り扱いがあり、確認は問題発生時のみ、または未実施',status:'要対応',source:'ヒアリングによる申告'});
  const gaps = checks.filter(v => v.status === '要対応');
  const ended = (result.techs || []).some(t => t.eol?.status === 'ended' && t.version && t.confidence === 'confirmed');
  const rebuildFacts = [ended && '公開情報で版を確認した技術のサポート終了',s.canUpgrade === 'いいえ' && 'バージョンアップ不可との申告',s.securityUpdates === 'いいえ' && '安全性の更新なしとの申告',s.maintenance === 'なし' && '保守契約なしとの申告',s.canFix === 'できない' && '修正依頼先なしとの申告'].filter(Boolean);
  const findings = technicalFindings(result);
  const candidates = (result.analysis?.sources || []).filter(row => row.kind === 'advisory');
  const uncertain = checks.filter(v => v.status === '未確認').map(v => `${v.label}を確認してください。`);
  let policy = '継続利用';
  if (ended && s.canFix === 'できない' && s.canUpgrade === 'いいえ' && rebuildFacts.length >= 4) policy = '再構築の検討を推奨';
  else if (gaps.length || ended) policy = '継続利用に向けた見直しを推奨';
  else if (findings.length || candidates.length) policy = '修正・更新を推奨';
  else if (!result.coverage || uncertain.length || (result.limitations || []).length) policy = '判断保留';
  const internal = ['ログイン後の画面','ソースコード','内部ネットワーク','データベース内部','権限設定','操作履歴','バックアップの実態'];
  const unknowns = [...new Set([...uncertain,...(result.limitations || []),...internal.map(v => `${v}は未検証です。`),...(result.infrastructure?.items || []).filter(row=>row.status === '未確認').map(row=>`${row.label}は未確認です。`),...(result.analysis?.lookups || []).filter(row=>row.status !== 'checked').map(row=>`${row.technology} ${row.version}の脆弱性情報は${row.status === 'partial' ? '一部のみ確認' : '未確認'}です。`),...(result.analysis?.omitted > 0 ? ['未照合の技術があります。版番号や照合対応範囲を追加確認してください。'] : [])])];
  const reasons = policy === '再構築の検討を推奨' ? rebuildFacts : [...candidates.map(row => `${row.title}：公開版との照合による該当可能性（未検証）`),...gaps.map(v => `${v.label}：${v.value}（申告）`),...findings.map(i => i.title)];
  const impact = [];
  if (s.businessImpact === '大きく影響する' || s.impact === '大きな影響' || context.system?.importance === '高') impact.push('障害が発生した場合、業務が停止する可能性があります。');
  if (s.backup === 'いいえ' || s.restore === 'いいえ') impact.push('データ消失時に、復旧が難しくなる可能性があります。');
  if (s.canFix === 'できない' || s.incidentSupport === '対応先なし') impact.push('修正や復旧の対応が遅れる可能性があります。');
  if (findings.length && context.system?.information?.some(v => ['個人情報','顧客情報','社内情報','決済情報','従業員情報','決済関連情報','社内機密情報'].includes(v))) impact.push('指摘事項の影響範囲によっては、情報の保護や関係者への説明が必要となる可能性があります。');
  return {version:ruleVersion, policy, reasons, technical:findings.some(i=>i.level === 'critical') ? '緊急対応' : findings.some(i=>i.level === 'high') ? '要対応' : findings.some(i=>['medium','low'].includes(i.level)) || candidates.length ? '要確認' : findings.length ? '参考情報' : !result.coverage ? '未確認' : '指摘なし', management:gaps.length ? '要対応' : uncertain.length ? '未確認' : '申告範囲で課題なし', checks, unknowns, impact, issueCount:findings.length, managementIssueCount:gaps.length, scope:'公開URLの低負荷な外部確認とヒアリング。内部の安全性・被害の有無は未検証。', disclaimer:'対応方針は追加確認のための目安です。再構築の必要性や安全性を断定するものではありません。' };
}
// WebとPDFが同一のデータと順序を使用する。
export function assessmentSections(scan) {
  const savedAnswers=interviewContext(scan.interview);
  const legacy=savedAnswers.length ? [{title:'過去のヒアリング回答',lines:savedAnswers.map(({title,value})=>`${title}：${value}（過去の回答・保存時の内容）`)}] : [];
  if (!scan.assessment || !scan.result?.evaluation) return legacy;
  const a = scan.assessment, e = scan.result.evaluation;
  const companyItems = hearingQuestions(true,a.companyHearingVersion), systemItems = hearingQuestions(false,a.systemHearingVersion);
  const answers = (questions, values, other = {}) => questions.map(q => `${q.title}：${hearingAnswer(q,values,other)}（ヒアリング）`);
  return [
    {title:'診断概要',lines:[
      `企業名：${a.company.name}`,`システム名：${a.system.name}`,
      a.system.purpose && `用途：${a.system.purpose}`,
      a.system.usageType && `利用形態：${a.system.usageType}`,
      `診断方法：${a.mode === 'hearing' ? 'ヒアリングのみ（技術診断は未実施）' : '公開範囲の外部診断'}`,
      a.respondent && `回答者：${a.respondent}`,
      Number.isFinite(a.answeredAt) && `回答記録：${new Intl.DateTimeFormat('ja-JP',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tokyo'}).format(a.answeredAt)}（日本時間）`,
    ].filter(Boolean)},
    {title:'総合所見・今後の対応方針',lines:[e.policy,...e.reasons,e.disclaimer]},
    {title:'総合評価',lines:[`技術的な安全性：${e.technical}`,`維持・管理体制：${e.management}`,`技術指摘：${e.issueCount}件 ／ 管理課題：${e.managementIssueCount}件 ／ 未確認：${e.unknowns.length}件`,`判定できた分野：${scan.result.coveragePercent || 0}%`,`診断・評価ルール：${scan.result.ruleVersion || e.version}`]},
    {title:'サーバー・稼働環境',lines:[...(scan.result.infrastructure?.items || []).map(v => `${v.label}：${v.value || '未確認'}（${v.status}）${v.evidence ? ` ／ 根拠：${v.evidence}` : ''}`),...answers((a.systemHearingVersion >= 3 ? [] : legacySystemQuestions).filter(q => ['environment','services','contractor','serverManager','consoleAccess','mailDependency','runtimeUpdates'].includes(q.key)),a.systemHearing),'CDNの公開IPはオリジンサーバーのIPを示すとは限りません。IPの所在地はデータ保管場所を示しません。']},
    {title:'維持・管理体制',lines:e.checks.map(v => `${v.label}：${v.value} ／ ${v.status}（${v.source}）`)},
    {title:'管理体制の良い点（申告）',lines:e.checks.filter(v=>['あり','できる','はい','定期的に行われている'].includes(v.value)).length ? e.checks.filter(v=>['あり','できる','はい','定期的に行われている'].includes(v.value)).map(v=>`${v.label}：${v.value}（ヒアリングによる申告・実態は未検証）`) : ['良い点として記録できる具体的な申告はまだありません。対策がないと判断したものではありません。']},
    {title:'想定される事業への影響',lines:e.impact.length ? [...e.impact,'上記は仮定に基づく影響です。被害の発生を確認したものではありません。'] : ['事業への影響を判断するための追加確認が必要です。']},
    {title:'企業全体の対策・利用状況',lines:[`企業回答者：${a.companyRespondent || '未確認'} ／ 回答日：${a.companyAnsweredAt ? new Intl.DateTimeFormat('ja-JP',{dateStyle:'medium',timeZone:'Asia/Tokyo'}).format(a.companyAnsweredAt) : '未確認'}`,...answers(companyItems,a.companyHearing,a.companyHearingOther),...answers(a.systemHearingVersion >= 3 ? systemItems : legacySystemQuestions.filter(q => ['age','impact','futureUse','concerns'].includes(q.key)),a.systemHearing,a.systemHearingOther),'UTM・ウイルス対策や使い勝手は技術的な安全性の点数に反映していません。']},
    {title:'既知の脆弱性情報との照合',lines:scan.result.analysis?.sources?.filter(row => row.kind === 'advisory').length ? scan.result.analysis.sources.filter(row => row.kind === 'advisory').map(row => `${row.title} ／ ${row.technology} ${row.version} ／ 該当可能性あり（実際の悪用可能性は未検証） ／ ${row.description || '概要は参照元を確認'} ／ 公表：${row.published || '未確認'} ／ 重大度：${row.score ?? '未確認'} ／ 悪用報告：${row.exploited ? 'CISA KEV掲載' : '未確認'} ／ 修正版：${row.fixedVersion || '未確認'} ／ 対応：実際の版・延長サポート・バックポートの適用状況を管理担当者に確認 ／ 参照：${row.url}`) : scan.result.analysis?.lookups?.some(row=>row.status === 'checked') ? ['照合できた技術・版について候補はありませんでした。未照合の技術や脆弱性の有無は未確認です。'] : ['版番号や照合情報が不足しているため、既知の脆弱性への該当は未確認です。']},
    {title:'未確認事項・追加確認',lines:e.unknowns},
    ...legacy,
  ];
}
