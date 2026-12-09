import { notFound, redirect } from 'next/navigation';
import { getScan } from '../../../../lib/db.mjs';
import { Header } from '../../../ui';
import { Progress } from '../../../forms';
export const dynamic='force-dynamic';
export default async function DemoScan({params}){
  const {id}=await params;
  const scan=await getScan(id);
  if(!scan)notFound();
  if(scan.state==='completed')redirect(`/1/scan/${id}/result`);
  return <><Header homeHref="/1" /><main className="diagnosis-entry progress-screen"><header className="entry-heading"><p>FREE SECURITY CHECK</p><h1>診断の進捗</h1><div>完了すると、診断結果を表示します。</div></header><Progress id={id} url={scan.url} initialState={scan.state} initialStep={scan.step} external={scan.assessment?.mode==='external'} resultHref={`/1/scan/${id}/result`} backHref="/1/freehearing" /></main></>;
}
