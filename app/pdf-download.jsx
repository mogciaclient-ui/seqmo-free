'use client';
import {useRef,useState} from 'react';
export function PdfDownload({href}){
 const pending=useRef(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 return <span className="pdf-download"><button type="button" className="button small" disabled={busy} aria-busy={busy} onClick={async()=>{
  if(pending.current)return;pending.current=true;setBusy(true);setError('');
  try{
   const response=await fetch(href,{cache:'no-store'});
   if(!response.ok)throw Error('PDFを生成できませんでした。');
   const blob=await response.blob();if(!/application\/pdf/i.test(response.headers.get('content-type') || ''))throw Error('PDFを生成できませんでした。');
   const disposition=response.headers.get('content-disposition') || '',encoded=/filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
   const name=encoded?decodeURIComponent(encoded):'seqmo-report.pdf';
   const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(reason){setError(reason.message || 'PDFを生成できませんでした。');}finally{pending.current=false;setBusy(false);}
 }}>{busy?'PDFを生成中…':'PDFで保存'}</button>{busy&&<span className="small-text" role="status">PDFを生成しています…</span>}{error&&<span className="error" role="alert">{error}</span>}</span>;
}
