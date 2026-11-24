import { notFound, redirect } from 'next/navigation';
import { getScan } from '../../../../lib/db.mjs';
import { ResultReport } from '../../../result-report';

export const dynamic = 'force-dynamic';

export default async function Result({ params }) {
  const { id } = await params;
  const scan = await getScan(id);
  if (!scan) notFound();
  if (scan.state !== 'completed') redirect(`/scan/${id}`);
  return <ResultReport scan={scan} />;
}
