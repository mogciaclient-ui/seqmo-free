import { redirect } from 'next/navigation';
import { getDemoResult } from '../../../lib/demo.mjs';
import { ResultReport } from '../../result-report';
export const dynamic='force-dynamic';
export default async function DemoResult(){
  const scan=await getDemoResult();
  if(!scan)redirect('/1/freehearing');
  return <ResultReport scan={scan} homeHref="/1" pdfHref="/1/result/pdf" />;
}
