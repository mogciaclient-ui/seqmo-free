import Link from 'next/link';
import { Header } from './ui';
import { DiagnosisEntry } from './diagnosis-entry';

export function CompanyWorkspace({data}) {
  return <><Header /><main className="diagnosis-entry system-workspace">
    <Link className="entry-back" href="/">← トップページ</Link>
    <header className="entry-heading"><p>FREE SECURITY CHECK</p><h1>ヒアリング</h1><div>{data.company.name} ／ 企業とシステムの情報を入力してください。</div></header>
    <DiagnosisEntry company={data.company} system={data.systems[0]} />
  </main></>;
}
