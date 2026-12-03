import { notFound, redirect } from 'next/navigation';
import { getScan } from '../../../../lib/db.mjs';
import { HearingReview } from '../../../hearing-review';

export const dynamic = 'force-dynamic';

export default async function Hearing({ params }) {
  const { id } = await params;
  const scan = await getScan(id);
  if (!scan?.assessment) notFound();
  if (scan.state !== 'completed') redirect(`/scan/${id}`);
  return <HearingReview scan={scan} />;
}
