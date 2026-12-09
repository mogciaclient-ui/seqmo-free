import { pdfDisposition } from '../../../../lib/pdf-filename.mjs';
import { getDemoResult } from '../../../../lib/demo.mjs';
import { generatePdf } from '../../../../lib/pdf.mjs';
import { reserveCounter } from '../../../../lib/db.mjs';
export const runtime='nodejs';
export async function GET(){
  const scan=await getDemoResult();
  if(!scan)return new Response('診断が見つからないか、閲覧期限が切れています。',{status:404});
  const now=Date.now();
  if(!(await reserveCounter(`demo-pdf:${Math.floor(now/3600000)}`,10,now+3600000)))return new Response('時間をおいてお試しください。',{status:429});
  try{
    const pdf=await generatePdf(scan);
    return new Response(new Uint8Array(pdf),{headers:{'Content-Type':'application/pdf','Content-Disposition':pdfDisposition(scan),'Cache-Control':'no-store'}});
  }catch{return new Response('PDFを作成できませんでした。時間をおいてお試しください。',{status:503});}
}
