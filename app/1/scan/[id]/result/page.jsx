import { notFound, redirect } from 'next/navigation';
import { getScan } from '../../../../../lib/db.mjs';
import { saveDemoResult } from '../../../../../lib/demo.mjs';
export const dynamic='force-dynamic';
export default async function SaveDemoResult({params}){
  const {id}=await params;
  const scan=await getScan(id);
  if(!scan)notFound();
  if(scan.state!=='completed')redirect(`/1/scan/${id}`);
  if(await saveDemoResult(scan))redirect('/1/result');
  redirect(`/scan/${id}/result`);
}
