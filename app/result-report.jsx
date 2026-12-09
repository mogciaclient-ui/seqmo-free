import { PdfDownload } from './pdf-download';
import { Header } from './ui';
import { customerReportHtml } from '../lib/customer-report.mjs';
import { customerReportCss } from '../lib/customer-report-style.mjs';

export function ResultReport({ scan, homeHref = '/', pdfHref, children }) {
  return <><Header homeHref={homeHref}>{children}<PdfDownload href={pdfHref || `/api/scans/${scan.id}/pdf`} /></Header>
    <style>{customerReportCss}</style>
    <div dangerouslySetInnerHTML={{ __html: customerReportHtml(scan) }} />
  </>;
}
