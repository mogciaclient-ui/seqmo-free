import { readableFinding } from './report-copy.mjs';
export const guarantee = 'この無料診断は、外から見える公開情報とヒアリングの回答をもとにしたもので、システム内部の安全性を保証するものではありません。';
export const diagnoseDate = (value) => new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo', dateStyle: 'long',
}).format(new Date(value));
export const severity = { critical: '緊急', high: '高', medium: '中', low: '低', info: '情報' };
export const stages = ['サイトに接続', '通信の暗号化（SSL）', 'ブラウザ側の守り', 'ドメイン登録の期限', 'レポートの作成'];

const headerChecks = [
  {
    name: 'Content-Security-Policy', title: '不正なプログラムの動作を抑える設定',
    purpose: 'サイトが使ってよいプログラムや素材の配信元を限定する設定です。',
    risk: '改ざんされた場合に、偽の入力画面を表示したり、入力情報を盗んだりするプログラムの動作を抑えにくい状態です。',
    action: '必要なプログラムだけ動かせるよう担当者に設定を依頼し、表示やフォームへの影響を確認してください。',
  },
  {
    name: 'フレーム表示制限', title: '別サイトへの埋め込みの制限',
    purpose: '別のサイトに画面を埋め込まれ、意図しない操作へ誘導されるリスクを減らします。',
    risk: '別サイトに画面を重ねて表示されると、利用者が気づかずにボタンを押すおそれがあります。',
    action: '他サイトへの埋め込みが必要か確認し、許可するサイトを担当者に限定してもらってください。',
  },
  {
    name: 'X-Content-Type-Options', title: 'ファイルの種類の誤認を防ぐ設定',
    purpose: '画像などのファイルを、ブラウザが誤ってプログラムとして扱うのを防ぐ設定です。',
    risk: '画像などのファイルをプログラムと誤認し、不正な処理を動かしてしまうおそれがあります。',
    action: 'ファイルの種類を正しく指定し、誤認を防ぐ設定を担当者に追加してもらってください。',
  },
  {
    name: 'Referrer-Policy', title: '外部サイトに伝える閲覧元のURLを制限する設定',
    purpose: 'ページ移動などの際に、参照元のURLをどこまで相手に伝えるか制御します。',
    risk: 'ページのアドレスに顧客番号や検索内容などが含まれると、外部サイトに伝わるおそれがあります。',
    action: 'アクセス解析などへの影響を確かめ、外部に伝える情報を担当者に制限してもらってください。',
  },
  {
    name: 'HSTS', title: 'このサイトへの接続をHTTPSに限定する設定',
    purpose: '設定を受け取ったブラウザが、そのサイトへ以後HTTPSで接続するようにします。',
    risk: '暗号化しないアドレスを開いたとき、ブラウザ側で安全な通信に切り替える設定がありません。',
    action: 'HTTPSで正常に使えることを確認し、このサイトへの接続をHTTPSに限定する設定を担当者に依頼してください。',
  },
];

export function missingHeaderChecks(issue) {
  if (issue?.id !== 'headers') return [];
  const prefix = 'HTTPS応答で未検出の設定: ';
  if (typeof issue.evidence !== 'string' || !issue.evidence.startsWith(prefix)) return [];
  const names = new Set(issue.evidence.slice(prefix.length).split('、').map((name) => name.trim()));
  return headerChecks.filter(({ name }) => names.has(name));
}

export function findingImpact(issue) { return readableFinding(issue).impact; }

export function protectionBenefit(item) {
  if (item.includes('サーバーの証明書を検証できました')) {
    return 'ブラウザと接続先の間で送る内容を第三者に読まれにくくし、接続先が指定されたドメインであることを確かめられます。';
  }
  if (item.startsWith('HTTPから同じホストのHTTPSに転送')) {
    return '利用者がHTTPのURLを開いても、ページの閲覧を暗号化された接続に切り替えられます。';
  }
  if (item.includes('埋め込みのWeb参照') && item.endsWith('はHTTPSでした。')) {
    return '確認した素材の参照は暗号化されるため、通信経路で書き換えられるリスクを抑えられます。';
  }
  if (item.includes('公開情報上のサポート期間内')) {
    return '対象の系列は、提供元から修正を受けられる期間内です。';
  }
  return '';
}

export const reportAiUse = '検出と判定は、取得した情報と診断ルールに基づきます。公開情報をAIで分析し、各項目の影響や対応を補足しています。';

function nextStep(result) {
  const issue = result.issues[0];
  if (!issue) {
    return result.coverage
      ? '公開ページの確認結果を記録し、ログイン後の画面や社内から使う機能は必要に応じて別途確認してください。'
      : '対象URLとアクセス制限を確認し、公開ページで確認できなかった項目を整理してください。';
  }
  const missing = missingHeaderChecks(issue);
  if (missing.length) {
    return `最初に、公開ページの応答で確認できなかった保護設定${missing.length}項目を、制作・運用の担当者と確認してください。設定後はページの動作を確認してから再診断してください。`;
  }
  return issue.fix;
}

export function reportPriority(result) {
  const priority = nextStep(result);
  return result.techs?.some(({ eol }) => eol?.status === 'ended')
    ? `${priority} サポート終了版を使用している場合は、更新や再構築の必要性を確認してください。`
    : priority;
}

export function expiryLabel(expiry) {
  if (expiry.notApplicable) return '対象外（共有ドメイン）';
  if (!Number.isFinite(expiry.daysLeft) || !expiry.date) return '未確認';
  const days = expiry.daysLeft < 0 ? `期限から${Math.abs(expiry.daysLeft)}日経過` : `あと${expiry.daysLeft}日`;
  return `${days}（${expiry.date}・診断日時点）`;
}

export function serviceCounts(services) {
  return Object.entries(services.reduce((counts, { kind }) => {
    counts[kind] = (counts[kind] || 0) + 1;
    return counts;
  }, Object.create(null)));
}

export const technologyConfidence = { confirmed: '確定', likely: '可能性が高い', possible: '可能性あり' };
export const lifecycleLabels = { supported: 'サポート中', ending_soon: 'まもなく終了', ended: 'サポート終了' };

function ageLabel(date, timestamp) {
  const from = new Date(date + 'T00:00:00Z');
  const now = new Date(timestamp);
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(now.getTime()) || from > now) return '';
  const monthDifference = (now.getUTCFullYear() - from.getUTCFullYear()) * 12 + now.getUTCMonth() - from.getUTCMonth();
  const months = Math.max(0, monthDifference - Number(now.getUTCDate() < from.getUTCDate()));
  if (months < 1) return '1か月未満';
  const years = Math.floor(months / 12);
  return [years && `${years}年`, months % 12 && `${months % 12}か月`].filter(Boolean).join('');
}

export function technologyLifecycle(entry, date) {
  const eol = entry.eol;
  if (!eol) return [];
  const release = eol.versionReleased || eol.seriesReleased;
  const age = release ? ageLabel(release, date) : '';
  const endedAgo = eol.status === 'ended' && eol.date ? ageLabel(eol.date, date) : '';
  const lifecycle = eol.date ? `${eol.officialSupport ? '公式サポート終了日' : 'サポート終了日'} ${eol.date}${endedAgo ? `（診断時点で終了から${endedAgo}）` : ''}`
    : eol.status === 'ended' ? '終了日の記載なし' : '終了日の公表なし';
  const supportNote = eol.officialSupport && eol.status === 'ended' ? '古い系列にも修正が提供される場合があります。'
    : eol.securityOnly ? '通常サポートは終了し、セキュリティ対応の期間中です。' : '';
  return [release && `${eol.versionReleased ? 'この版' : '系列'}の公開日 ${release}${age ? `（診断時点で${age}経過）` : ''}`, lifecycle, supportNote].filter(Boolean);
}

export const analysisSectionTitles = {
  overview: 'サイト全体の総評',
  risks: '特に注意すべきリスク',
  relationships: '指摘どうしの関連',
  businessImpact: '想定される事業への影響',
  improvements: '推奨する改善内容',
  services: '利用サービスに関する見解',
  unknowns: '追加で確認すべきこと',
};

export const reportAnalysisSectionTitles = Object.fromEntries(Object.entries(analysisSectionTitles).filter(([key]) => !['businessImpact','unknowns'].includes(key)));

const retiredLimitation = '管理画面と同意前の通信は未確認です。';

export function visibleLimitations(items = []) {
  return items.filter((item) => item !== retiredLimitation);
}

export function visibleAnalysisRows(analysis, key) {
  const rows = analysis.sections?.[key] || [];
  if (key !== 'unknowns') return rows;
  const retiredIds = new Set((analysis.evidence || [])
    .filter(({ kind, title }) => kind === 'limitation' && title === retiredLimitation)
    .map(({ id }) => id));
  return rows.filter(({ evidenceIds }) => !evidenceIds.length || evidenceIds.some((id) => !retiredIds.has(id)));
}

// Public-source references can remain useful even when optional AI generation fails.
export function reportAnalysisContent(analysis) {
  const sections = analysis?.status === 'ready' ? Object.entries(reportAnalysisSectionTitles).map(([key,title])=>({key,title,rows:visibleAnalysisRows(analysis,key)})).filter(section=>section.rows.length) : [];
  const publications = (analysis?.sources || []).filter(source=>['advisory','release'].includes(source.kind));
  const providers=analysis?.providers || [];
  const providerAnnouncements=(analysis?.sources || []).filter(source=>source.kind==='provider_announcement');
  return {sections,publications,providers,providerAnnouncements,hasAnalysis:sections.length > 0,hasContent:sections.length > 0 || publications.length > 0 || providerAnnouncements.length > 0};
}

export function domainExpirySummary(scan) {
  if (scan.assessment?.mode === 'hearing') return '';
  const expiry = scan.result.expiries?.find(row => row.kind === 'domain');
  if (expiry?.notApplicable) return '共有ドメインのため、登録期限の確認は対象外です。';
  if (expiry?.date) return `登録期限：${expiry.date}（${expiry.source || '公開RDAP'}の情報）。契約先の管理画面でも更新予定と自動更新の設定を確認してください。`;
  return 'ドメインの登録期限は公開情報から確認できませんでした。契約先の管理画面で契約期限と自動更新の設定を確認してください。';
}
