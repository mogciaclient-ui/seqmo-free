import Link from 'next/link';
import { Header } from './ui';
import { hearingQuestions, hearingAnswer } from '../lib/assessment-schema.mjs';

export function HearingReview({ scan }) {
  const a = scan.assessment;
  const sections = [
    { title: '企業の回答', company: true, version: a.companyHearingVersion, values: a.companyHearing, other: a.companyHearingOther },
    { title: 'システムの回答', company: false, version: a.systemHearingVersion, values: a.systemHearing, other: a.systemHearingOther },
  ];
  return <><Header /><main className="wrap result hearing-review">
    <Link className="entry-back" href={`/scan/${scan.id}/result`}>← 診断結果に戻る</Link>
    <h1>ヒアリング内容の確認</h1>
    <p>この診断で使用した回答です。確認専用のため、回答の変更や診断の開始はできません。</p>
    <section className="card"><h2>診断対象</h2><dl>
      <dt>企業名</dt><dd>{a.company.name}</dd>
      {a.company.industry && <><dt>業種</dt><dd>{a.company.industry}</dd></>}
      <dt>システム名</dt><dd>{a.system.name || '未回答'}</dd>
      <dt>URL</dt><dd>{scan.url || '未登録'}</dd>
    </dl></section>
    {sections.map(section => <section className="card" key={section.title}><h2>{section.title}</h2>
      <dl>{hearingQuestions(section.company, section.version).map(question => <div key={question.key}>
        <dt>{question.title}</dt><dd>{hearingAnswer(question, section.values, section.other)}</dd>
      </div>)}</dl>
    </section>)}
  </main></>;
}
