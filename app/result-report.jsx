import { Header } from './ui';
import { customerReportHtml } from '../lib/customer-report.mjs';
import { customerReportCss } from '../lib/customer-report-style.mjs';

export function ResultReport({ scan }) {
  return <><Header><a className="button small" href={`/api/scans/${scan.id}/pdf`}>PDFで保存</a></Header>
    <style>{customerReportCss}</style>
    <div dangerouslySetInnerHTML={{ __html: customerReportHtml(scan) }} />
  </>;
}
