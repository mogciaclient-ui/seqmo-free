import { PdfDownload } from './pdf-download';
import { Header } from './ui';
import { customerReportHtml } from '../lib/customer-report.mjs';
import { customerReportCss, scopeReportCss } from '../lib/customer-report-style.mjs';

export function ResultReport({ scan, homeHref = '/', pdfHref, children }) {
  return <><Header homeHref={homeHref}>{children}<PdfDownload href={pdfHref || `/api/scans/${scan.id}/pdf`} /></Header>
    <style>{customerReportCss+scopeReportCss}</style>
    <div dangerouslySetInnerHTML={{ __html: customerReportHtml(scan,{pdfHref:pdfHref || `/api/scans/${scan.id}/pdf`,consultationUrl:process.env.SEQMO_CONSULTATION_URL}) }} />
  </>;
}
