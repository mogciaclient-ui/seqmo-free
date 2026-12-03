import Link from 'next/link';
import { Header } from '../ui';
import { DiagnosisEntry } from '../diagnosis-entry';

export default function Hearing() {
  return <><Header /><main className="diagnosis-entry">
    <Link className="entry-back" href="/">← トップページ</Link>
    <header className="entry-heading"><p>FREE SECURITY CHECK</p><h1>ヒアリング</h1><div>企業とシステムの情報を入力してください。</div></header>
    <DiagnosisEntry />
  </main></>;
}
