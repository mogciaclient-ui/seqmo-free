import { redirect, notFound } from 'next/navigation';
import { getScan } from '../../../../../lib/db.mjs';
export const dynamic='force-dynamic';
export default async function PreviousFinding({params}) {
 const {id,issueId}=await params,scan=await getScan(id);
 if(!scan || !scan.result?.issues?.some(issue=>issue.id===issueId))notFound();
 redirect(`/scan/${id}/result#issue-${encodeURIComponent(issueId)}`);
}
