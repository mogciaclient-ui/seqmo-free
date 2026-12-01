import { executiveReport } from '../lib/executive-report.mjs';

export function ExecutiveSummary({ scan }) {
  const view = executiveReport(scan);
  const issues=scan.result.issues.length,good=scan.result.good.length;
  return <section className="report-overview"><div className="report-score" aria-label="公開範囲の参考スコア">
    <strong>{view.score ?? '—'}<small>{view.score === null ? '未評価' : '/ 100'}</small></strong>
    <span>参考スコア</span>
  </div><div className="report-counts"><h2>診断の概要</h2><div><span>改善が必要な項目</span><strong>{issues}<small>件</small></strong><i className="count-bar caution" /></div><div><span>確認できた対策</span><strong>{good}<small>件</small></strong><i className="count-bar positive" /></div></div></section>;
}
