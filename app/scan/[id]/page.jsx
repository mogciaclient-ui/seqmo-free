import { notFound, redirect } from 'next/navigation';
import { getScan } from '../../../lib/db.mjs';
import { Header } from '../../ui';
import { Progress } from '../../forms';

export const dynamic = 'force-dynamic';

export default async function ScanPage({ params }) {
  const { id } = await params;
  const scan = await getScan(id);
  if (!scan) notFound();
  if (scan.state === 'completed') redirect(`/scan/${id}/result`);
  return <><Header /><main className="diagnosis-entry progress-screen"><header className="entry-heading"><p>FREE SECURITY CHECK</p><h1>診断の進捗</h1><div>完了すると、診断結果を表示します。</div></header><Progress id={id} url={scan.url} initialState={scan.state} initialStep={scan.step} canRetry={Boolean(scan.assessment)} external={scan.assessment?.mode === 'external'} /></main></>;
}
