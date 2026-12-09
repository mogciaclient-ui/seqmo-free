import Link from 'next/link';
import { Header } from '../../ui';
import { DiagnosisEntry } from '../../diagnosis-entry';
import { getDemoResult } from '../../../lib/demo.mjs';
export const dynamic='force-dynamic';
export default async function DemoHearing(){
  const saved=await getDemoResult();
  return <><Header homeHref="/1" /><main className="diagnosis-entry">
    <Link className="entry-back" href="/1">← トップページ</Link>
    <header className="entry-heading"><p>FREE SECURITY CHECK</p><h1>ヒアリング</h1><div>企業とシステムの情報を入力してください。</div></header>
    <DiagnosisEntry demo savedDemo={Boolean(saved)} />
  </main></>;
}
