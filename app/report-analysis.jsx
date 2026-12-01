import { AnalysisRefresh } from './forms';

import { reportAnalysisContent } from '../lib/report.mjs';

function AnalysisDetail({ analysis }) {
  if (!analysis) return null;
  const { status } = analysis;
  const { sections: displayedSections, publications, providers, providerAnnouncements, hasAnalysis, hasContent } = reportAnalysisContent(analysis);
  if (!hasContent) return status === 'pending' && analysis.checkedAt ? <AnalysisRefresh checkedAt={analysis.checkedAt} /> : null;
  const byEvidence = new Map((analysis.evidence || []).map((row) => [row.id, row]));
  const bySource = new Map((analysis.sources || []).map((row) => [row.id, row]));
  return <section className="card result-section">
    <h2>{hasAnalysis ? '診断の解説' : '関連する公式情報'}</h2>
    {hasAnalysis && <>
      <p className="small-text">AIが整理した見解です。リスクと影響には推測が含まれます。</p>
      {displayedSections.map(({key,title,rows}) => {
        return rows.length > 0 && <div className="analysis-group" key={key}>
          <h3>{title}</h3>
          <ul>{rows.map(({ text, evidenceIds, sourceIds }, index) => <li key={index}>
            <p>{text}</p>
            <details className="small-text">
              <summary>根拠と出典</summary>
              <ul>{evidenceIds.map((id) => {
                const entry = byEvidence.get(id);
                if (!entry) return null;
                const label = entry.title || [entry.name, entry.version].filter(Boolean).join(' ');
                return <li key={id}>{entry.kind === 'finding' ? <a href={`#issue-${id}`}>{label}</a> : label}</li>;
              })}
            {sourceIds.map((id) => {
              const source = bySource.get(id);
              return source && <li key={id}><a href={source.url}>{source.title}</a></li>;
            })}</ul>
          </details>
        </li>)}</ul>
      </div>;
      })}
    </>}
    {providerAnnouncements.length > 0 && <div className="analysis-group provider-announcements"><h3>利用サービスの最近の発表</h3><p className="small-text">公開情報から推定したサービスの公式発表です。このサイトが影響対象かは別途確認が必要です。</p><ul>{providers.map(provider=><li key={provider.key}><strong>{provider.name}</strong>：{provider.roles.map(role=>`${role.label}（${role.confidence}）`).join(' ／ ')}</li>)}</ul><ul>{providerAnnouncements.map(source=><li key={source.id}><span className="small-text">{source.published} ／ {source.providerName}</span><p><a href={source.url}>{source.title}</a></p><span className="small-text">{source.status}</span></li>)}</ul></div>}
    {publications.length > 0 && <div className="analysis-group">
      <h3>公開されている更新・脆弱性情報</h3>
      <p className="small-text">公開されている版番号との照合結果です。実際の構成や配布元の修正状況によって影響は異なります。</p>
      {publications.length > 0 && <ul>{publications.map((source) => <li key={source.id}>
        {source.technology} {source.version} ／ <a href={source.url}>{source.title}</a>
        {source.latestVersion && <> ／ 公開版 {source.latestVersion}</>}
        {source.score != null && <> ／ CVSS {source.score}</>}
        {source.exploited && <> ／ CISAの既知の悪用リストに掲載</>}
        {source.published && <> ／ 公開日 {source.published}</>}
      </li>)}</ul>}
    </div>}
  </section>;
}

export function ReportAnalysis({ analysis }) {
  return <div id="report-ai"><AnalysisDetail analysis={analysis} /></div>;
}
