import { notFound, redirect } from 'next/navigation';
import { getScan } from '../../../../lib/db.mjs';
export const dynamic = 'force-dynamic';
// Preserve bookmarks; saved answers are now read-only in the report and PDF.
export default async function LegacyStaffMemo({params}) {
  const {id}=await params;
  const scan=await getScan(id);
  if(!scan || scan.state!=='completed')notFound();
  redirect(`/scan/${id}/result`);
}
