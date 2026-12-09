import { redirect } from 'next/navigation';
import { getDemoResult } from '../../../lib/demo.mjs';
import { Header } from '../../ui';
import { Progress } from '../../forms';
export const dynamic='force-dynamic';
export default async function DemoProgress(){
  const scan=await getDemoResult();
  if(!scan)redirect('/1/freehearing');
  return <><Header homeHref="/1" /><main className="diagnosis-entry progress-screen"><header className="entry-heading"><p>FREE SECURITY CHECK</p><h1>診断の進捗</h1><div>完了すると、診断結果を表示します。</div></header><Progress id={scan.id} url={scan.url} initialState="running" initialStep={0} replay resultHref="/1/result" backHref="/1/freehearing" /></main></>;
}
