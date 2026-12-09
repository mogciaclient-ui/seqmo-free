export function pdfFilename(scan){
 const raw=scan.assessment?.company?.name || scan.host || '診断結果';
 const name=Array.from(String(raw).replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,'').trim().replace(/[. ]+$/g,'')).slice(0,100).join('') || '診断結果';
 const date=new Date(scan.result?.date || scan.started || Date.now());
 const valid=Number.isNaN(date.getTime())?new Date():date;
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(valid).replaceAll('-','');
 return `seQmo診断_${name}_${day}.pdf`;
}
export const pdfDisposition=scan=>`attachment; filename="seqmo-report.pdf"; filename*=UTF-8''${encodeURIComponent(pdfFilename(scan))}`;
