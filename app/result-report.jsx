import { Header } from './ui';
import { customerReportHtml } from '../lib/customer-report.mjs';
import { customerReportCss } from '../lib/customer-report-style.mjs';

export function ResultReport({ scan, homeHref = '/', pdfHref, children }) {
  return <><Header homeHref={homeHref}>{children}<a className="button small" href={pdfHref || `/api/scans/${scan.id}/pdf`}>PDFで保存</a></Header>
    <style>{customerReportCss}</style>
    <div dangerouslySetInnerHTML={{ __html: customerReportHtml(scan) }} />
  </>;
}
