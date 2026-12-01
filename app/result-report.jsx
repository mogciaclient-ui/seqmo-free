import { readableFinding, readableEvidence, readableProtection } from '../lib/report-copy.mjs';
import { findingContext } from '../lib/finding-context.mjs';
import { RetryScan } from './forms';
import { ExecutiveSummary } from './executive-summary';
import { executiveReport, reportAppendixSections } from '../lib/executive-report.mjs';
import { ReportIcon } from './report-icons';
import Link from 'next/link';
import { assessmentSections } from '../lib/assessment.mjs';
import { StaffNote } from './assessment-forms';
import { diagnoseDate, findingImpact, guarantee, missingHeaderChecks, reportAiUse, severity } from '../lib/report.mjs';
import { Header, Badge } from './ui';


function AssessmentSection({ section }) {
  return <details className="report-disclosure"><summary>{section.title}<span>{section.lines.length}項目</span></summary><ul>{section.lines.map((line,index)=><li key={index}>{line}</li>)}</ul></details>;
}
const issueTones = { critical: 'pink', high: 'pink', medium: 'yellow', low: 'yellow', info: 'neutral' };

function IssueRow({ issue, result, number }) {
  const context=findingContext(result,issue),checks=missingHeaderChecks(issue),tone=issueTones[issue.level];
  const impact=checks.length ? <ul className="setting-impact">{checks.map(({name,title,risk})=><li key={name}><strong>{title}：</strong>{risk}</li>)}</ul> : context.note && !context.sources.length ? context.note : findingImpact(issue);
  return <article id={`issue-${issue.id}`} className="finding executive-finding report-card">
    <div className="finding-heading"><span className="finding-number">{number}</span><strong>{checks.length ? `利用者を守る設定が${checks.length}件見つかりません` : readableFinding(issue).title}</strong><Badge tone={tone}>{severity[issue.level]}</Badge><span className="finding-confidence">{issue.confidence || '確度未確認'}</span></div>
    <dl className="finding-rows"><div><dt>必要な対応</dt><dd>{context.action}</dd></div><div><dt>影響</dt><dd>{impact}</dd></div><div><dt>検出根拠</dt><dd>{readableEvidence(issue)}</dd></div></dl>
    {context.sources.length > 0 && <aside className="finding-supplement"><div><strong>公式情報を踏まえた補足</strong><p>{context.note}</p></div><div><strong>関連する公式情報</strong><ul>{context.sources.map(source=><li key={source.id}>{source.published} <a href={source.url}>{source.title}</a></li>)}</ul></div></aside>}
  </article>;
}

export function ResultReport({ scan }) {
  const { id, result } = scan;
  const view = executiveReport(scan);
  const subject = scan.assessment?.company.name || scan.host || scan.url || 'システム診断';
  return <>
    <Header><a className="button small" href={`/api/scans/${id}/pdf`}>PDFで保存</a></Header>
    <main className="wrap result executive-report">
      <header className="report-document-heading">
        <div className="report-subject"><p className="report-kicker">システム診断レポート</p><div className="report-subject-line"><h1>{subject}</h1>{scan.assessment?.system.name && <span>{scan.assessment.system.name}</span>}</div><div className="report-metadata">{scan.url && <a href={scan.url}>{scan.url}</a>}<span>診断日：{diagnoseDate(result.date)}</span></div></div>

      </header>
      <ExecutiveSummary scan={scan} />
      <nav className="report-nav" aria-label="診断結果の項目"><a href="#report-findings">改善が必要な項目</a>{result.good.length > 0 && <a href="#report-protections">確認できた対策</a>}</nav>
      <section className="executive-section findings-section" id="report-findings"><div className="section-heading"><div><p className="report-kicker">TECHNICAL FINDINGS</p><h2>改善が必要な項目 <span className="heading-count">{result.issues.length}</span></h2></div><span className="section-caption">確認できた事実と可能性を区別</span></div>
        {view.findings.map((issue,index)=><IssueRow key={issue.id} issue={issue} result={result} number={index+1} />)}
        {!result.issues.length && <p>{result.coverage ? '今回の確認範囲では指摘はありませんでした。' : '技術的な安全性は未確認です。未確認は「問題なし」を意味しません。'}</p>}

      </section>
      {result.good.length > 0 && <section className="executive-section protections-section" id="report-protections"><div className="section-heading"><h2>確認できた対策 <span className="heading-count">{result.good.length}</span></h2></div><ul className="report-protections">{result.good.map(item=><li key={item}><ReportIcon name="check" size={19} /><span>{readableProtection(item)}</span></li>)}</ul></section>}
      <section className="executive-section report-detail-area" id="report-details">
      {scan.assessment && <p className="report-history-link"><Link href={`/admin/companies/${scan.companyId}`}>企業・システム一覧と過去の診断を見る →</Link></p>}
      {reportAppendixSections(assessmentSections(scan)).filter(section=>section.title !== '診断概要').map(section=><AssessmentSection key={section.title} section={section} />)}
      {scan.assessment && <details className="report-disclosure"><summary>担当者の補足所見を記録する</summary><StaffNote id={id} /></details>}
      {result.completion?.status === 'partial' && scan.assessment && <details className="report-disclosure"><summary>診断をやり直す</summary><RetryScan id={id} external={scan.assessment.mode === 'external'} /></details>}
      <p className="small-text">{guarantee}</p>{result.analysis?.status === 'ready' && <p className="small-text">{reportAiUse}</p>}
      </section>
    </main>
  </>;
}
