import { readableFinding, readableEvidence, readableProtection } from './report-copy.mjs';
import { findingContext } from './finding-context.mjs';
import { pdfExecutiveCover, executivePdfCss } from './pdf-executive.mjs';
import { executiveReport, reportAppendixSections } from './executive-report.mjs';
import { assessmentSections } from './assessment.mjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { diagnoseDate, findingImpact, guarantee, missingHeaderChecks, reportAiUse, severity } from './report.mjs';

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function issueTitle(issue) {
  const checks = missingHeaderChecks(issue);
  return checks.length ? `利用者を守る設定が${checks.length}件見つかりません` : readableFinding(issue).title;
}

function headerChecklist(issue) {
  const checks = missingHeaderChecks(issue);
  if (!checks.length) return '';
  return `<ul class="settings">${checks.map(({ title, risk }) =>
    `<li><strong>${escape(title)}：</strong>${escape(risk)}</li>`
  ).join('')}</ul>`;
}

export async function generatePdf(scan, { companyScans } = {}) {
  const logo = (await readFile(join(process.cwd(), 'public/seqmo-logo.png'))).toString('base64');
  const onVercel = process.env.VERCEL === '1';
  const fontDirectory = join(process.cwd(), 'node_modules/@fontsource-variable/noto-sans-jp');
  const fontCss = (await readFile(join(fontDirectory, 'index.css'), 'utf8')).replaceAll('url(./files/', 'url(https://pdf-font.invalid/');
  const serverChromium = onVercel && !process.env.SEQMO_CHROMIUM_PATH ? (await import('@sparticuz/chromium')).default : null;
  const browser = await chromium.launch({
    executablePath: process.env.SEQMO_CHROMIUM_PATH || await serverChromium?.executablePath(),
    args: serverChromium?.args,
    headless: true,
  });
  try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    page.setDefaultTimeout(20000);
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://pdf-font.invalid' &&
          /^\/noto-sans-jp-[\w-]+\.woff2$/.test(url.pathname)) {
        return route.fulfill({
          body: await readFile(join(fontDirectory, 'files', url.pathname.slice(1))),
          contentType: 'font/woff2',
          headers: { 'Access-Control-Allow-Origin': '*' },
        });
      }
      return route.abort();
    });
    const html = reportDocumentHtml(scan,{logo,fontCss,companyScans});
    await page.setContent(html);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    return await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<div></div>', footerTemplate: '<div style="margin:0 12mm;width:100%;border-top:1px solid #006bd6;padding-top:5px;font-size:9px;color:#006bd6;display:flex;justify-content:space-between"><b>seQmo.</b><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>' });
  } finally {
    await browser.close();
  }
}

export function reportHtml(scan, {logo="",fontCss=""} = {}) {
  const { result } = scan;
  const appendix = reportAppendixSections(assessmentSections(scan)).filter(section=>section.title !== '診断概要');
  return `<!DOCTYPE html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
      ${fontCss}
      *{box-sizing:border-box}
      body{background:#f1f9fc;color:#202428;font:11px 'Noto Sans JP Variable',system-ui,sans-serif;line-height:1.7;margin:0;padding:12px 12px 0}
      .report-header{padding:4px 0 0;margin-bottom:12px}
      .report-logo{display:block;width:100px;height:auto}
      .eyebrow{color:#2176ba;letter-spacing:.12em;font-size:9px;font-weight:900;margin-top:18px}
      .report-url{color:#647082;overflow-wrap:anywhere}
      .report-date{color:#647082;font-size:10px;margin:5px 0 10px}
      section{background:white;border:1px solid #69717a;border-radius:12px;box-shadow:0 3px 10px rgb(32 36 40 / 5%);padding:15px;margin:0 0 14px;break-inside:avoid}
      h1{font-size:24px;line-height:1.4;margin:4px 0 8px;font-weight:900}
      h2{font-size:15px;margin:0 0 9px;font-weight:900;break-after:avoid}
      h3{font-size:12px;margin:12px 0 6px;break-after:avoid}
      p{margin:5px 0;overflow-wrap:anywhere} a{color:#2176ba;overflow-wrap:anywhere}
      article{background:white;border:1px solid #dfe6eb;border-radius:9px;padding:10px;margin:8px 0;break-inside:avoid}
      .grade{display:inline-block;border:1px solid #d9e2e7;border-radius:8px;padding:5px 8px;margin:3px}
      .grade-good{background:#edf9f4}.grade-caution{background:#fff9e1}.grade-bad{background:#fff0f4}
      .grade-unchecked{background:#f2f5f7}.grade-not_applicable{background:repeating-linear-gradient(135deg,#f2f5f7 0 4px,#fff 4px 8px)}
      .settings{margin:5px 0 0;padding-left:18px}
      .settings li{margin:6px 0;break-inside:avoid;overflow-wrap:anywhere}
      .critical,.high{background:#fff0f4}.medium,.low{background:#fff9e1}
      .good{background:white;break-inside:auto}.good article{background:#edf9f4}
      .assessment{break-inside:avoid}.assessment p{break-inside:avoid}.compact-lines{columns:2;column-gap:22px}.analysis{break-inside:auto}.analysis article{background:#f5fafd}
      .score{font-size:30px;font-weight:900;display:flex;align-items:center;gap:12px;margin:5px 0 12px}
      .signal{display:inline-flex;flex-direction:column;gap:3px;border:1px solid #69717a;border-radius:12px;padding:4px}
      .lamp{width:9px;height:9px;border:1px solid #69717a;border-radius:50%;background:#eef2f4}
      .danger{background:#ff789b}.caution{background:#ffe56e}.safe{background:#93dec7}
      .next{background:#fff9e1}.muted,small{color:#647082} small{font-size:9px}
      ${executivePdfCss}
      .report-document-heading{display:flex;align-items:center;justify-content:space-between;gap:22px;padding:5px 0 17px;margin-bottom:20px;border-bottom:1px solid #cfdee8}.report-subject{flex:1;min-width:0}.report-brand{display:flex;align-items:center;gap:14px;margin-bottom:13px;color:#647586;font-size:9px}.report-brand .report-logo{width:88px;height:auto}.report-subject-line{display:flex;align-items:center;flex-wrap:wrap;gap:12px}.report-subject-line h1{font-size:22px;margin:0;overflow-wrap:anywhere}.report-subject-line>span{font-size:10px;color:#647586;border:1px solid #d6e1e9;border-radius:5px;padding:3px 8px;background:white}.report-metadata{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:8px;color:#647586;font-size:9px}.pdf-compact-score{display:flex;flex-direction:column;align-items:center;flex:none;color:#528fb6}.pdf-compact-score .pdf-ring{width:78px;height:78px}.pdf-compact-score small{font-size:8px}.heading-count{font-size:10px;color:#718392;font-weight:500;margin-left:7px}.confirmed-protections{margin-top:18px;border-color:#cfe3d7;break-inside:auto}.confirmed-protections ul{list-style:none;margin:0;padding:0}.confirmed-protections li{display:flex;gap:9px;background:#f1f8f3;padding:9px 10px;border-radius:6px;margin:6px 0;break-inside:avoid}.confirmed-protections li>span{color:#328361;font-weight:900;flex:none}.report-scope{font-size:9px;color:#718392;margin-top:16px}
      .provider-news-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9px;margin:12px 0}.provider-news-table th{text-align:left;color:#657789;padding:6px;border-bottom:1px solid #cfdde7}.provider-news-table td{padding:7px 6px;vertical-align:top;border-bottom:1px solid #e1e9ee;overflow-wrap:anywhere}.provider-news-table th:first-child{width:70px}.provider-news-table th:nth-child(2){width:88px}.provider-news-table tr{break-inside:avoid}.provider-news-table small{display:block;font-size:8px}
      .technology-publications{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 16px}.technology-publications>p{margin:0;font-size:9px;break-inside:avoid}
      .finding-context,.finding-sources{margin-top:9px;padding-top:8px;border-top:1px solid #d9e3eb;font-size:10px}.finding-context>strong,.finding-sources>strong{font-size:9px;color:#496c88}.finding-sources p{font-size:9px}
      @page{size:A4;margin:12mm} @media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
      body{background:#fff;color:#0b1b2c;font-size:11px}.report-document-heading{border-bottom:2px solid #0877db}.report-brand{color:#071c36;font-size:17px;font-weight:800}.report-overview{display:flex;align-items:center;gap:28px;background:#f4f7fc;border:0;border-radius:10px;padding:18px 24px;margin:0 0 24px;break-inside:avoid}.pdf-compact-score{padding-right:27px;border-right:1px solid #ccd8e8}.pdf-compact-score .pdf-ring{width:132px;height:132px;color:#0679df}.pdf-compact-score>small{order:-1;color:#0b1b2c;font-size:11px;font-weight:700}.report-counts{flex:1;max-width:320px}.report-counts h2{font-size:12px;margin:0 0 16px}.report-counts>div{display:flex;align-items:center;flex-wrap:wrap;justify-content:space-between;margin-top:14px;gap:5px}.report-counts strong{font-size:23px;color:#07315c}.report-counts small{font-size:10px;margin-left:4px}.count-bar{display:block;width:100%;height:10px;background:#e5ebf2;border-radius:10px;position:relative;overflow:hidden}.count-bar:before{content:'';display:block;width:100%;height:100%;border-radius:10px;background:#f3b851}.count-bar.positive:before{background:#4ca9ff;width:100%}.pdf-details>h2{font-size:18px;margin:0 0 14px;color:#08233f}.report-card{padding:0;margin:0 0 12px;background:white;border:1px solid #cbd6e5;border-radius:9px;overflow:hidden;break-inside:avoid}.finding-heading{display:flex;align-items:center;gap:8px;background:linear-gradient(90deg,#edf4ff,#fafcff);padding:7px 10px 7px 0;line-height:1.5}.finding-heading>strong{flex:1;font-size:12px}.finding-number{background:linear-gradient(135deg,#268ce9,#0752aa);color:white;font-size:17px;text-align:center;min-width:29px;align-self:stretch;margin:-7px 0;padding:6px 0;border-radius:7px 5px 5px 0}.severity,.finding-confidence{font-size:8px;padding:2px 7px;border-radius:6px;white-space:nowrap}.severity{background:#fff0c5}.severity.info,.finding-confidence{background:#d9ecff;color:#08447b}.finding-rows{margin:0;padding:3px 10px 4px 35px}.finding-rows>div{display:grid;grid-template-columns:76px 1fr;gap:10px;padding:5px 0;border-bottom:1px solid #d5deea}.finding-rows>div:last-child{border-bottom:0}.finding-rows dt{font-weight:700;border-right:1px solid #bac9db;color:#0c315b}.finding-rows dd{margin:0;line-height:1.65;overflow-wrap:anywhere}.settings{padding-left:14px;margin:0}.settings li{margin:0 0 4px;line-height:1.6}.finding-supplement{display:grid;grid-template-columns:2fr 1fr;background:#edf4ff;padding:10px 12px;gap:14px;border-top:1px solid #d4e2f5}.finding-supplement>div+div{border-left:1px solid #a9bdd6;padding-left:12px}.finding-supplement strong{font-size:9px}.finding-supplement p{font-size:9px;margin:4px 0;line-height:1.65}.confirmed-protections{border:0;padding:0;margin-top:18px}.confirmed-protections h2{font-size:18px;color:#08233f}.confirmed-protections ul{border:1px solid #cbd6e5;border-radius:9px;padding:3px 12px}.confirmed-protections li{background:white;border-radius:0;padding:7px 0;margin:0;border-bottom:1px solid #d4deea}.confirmed-protections li:last-child{border:0}.confirmed-protections li>span{color:#0064c7}.report-scope{color:#37516e}.report-scope:first-of-type{background:#eaf3ff;padding:9px 12px;border-radius:8px}
      .print-layout{width:100%;border-collapse:collapse;table-layout:fixed}.print-layout>thead>tr>td,.print-layout>tbody>tr>td{padding:0;border:0;vertical-align:top}.print-layout thead{display:table-header-group}.print-layout .report-document-heading{display:block;margin-bottom:18px}.report-brand{margin-bottom:6px;font-size:16px}.report-brand .report-logo{width:83px}.report-subject-line h1{font-size:16px}.report-metadata{margin-top:4px;font-size:8px}@media print{@page{margin:12mm 12mm 16mm}}

    </style><body><table class="print-layout" role="presentation"><thead><tr><td><header class="report-document-heading"><div class="report-subject"><div class="report-brand"><img class="report-logo" src="data:image/png;base64,${logo}" alt="seQmo." width="1808" height="495"><span>システム診断レポート</span></div><div class="report-subject-line"><h1>${escape(scan.assessment?.company.name || scan.host || scan.url || 'システム診断')}</h1>${scan.assessment?.system.name ? `<span>${escape(scan.assessment.system.name)}</span>` : ''}</div><div class="report-metadata">${scan.url ? `<a href="${escape(scan.url)}">${escape(scan.url)}</a>` : ''}<span>診断日：${escape(diagnoseDate(result.date))}</span></div></div></header></td></tr></thead><tbody><tr><td>
    <section class="report-overview">${pdfExecutiveCover(scan)}<div class="report-counts"><h2>診断の概要</h2><div><span>改善が必要な項目</span><strong>${result.issues.length}<small>件</small></strong><i class="count-bar caution"></i></div><div><span>確認できた対策</span><strong>${result.good?.length || 0}<small>件</small></strong><i class="count-bar positive"></i></div></div></section><div class="pdf-details">
    <h2>改善が必要な項目 <span class="heading-count">${result.issues.length}件</span></h2>
    ${result.issues.map((issue,index) => {
      const context=findingContext(result,issue);
      const impact=missingHeaderChecks(issue).length ? headerChecklist(issue) : escape(context.note && !context.sources.length ? context.note : findingImpact(issue));
      return `<article id="issue-${escape(issue.id)}" class="report-card"><div class="finding-heading"><span class="finding-number">${index+1}</span><strong>${escape(issueTitle(issue))}</strong><span class="severity ${escape(issue.level)}">${escape(severity[issue.level])}</span><span class="finding-confidence">${escape(issue.confidence)}</span></div><dl class="finding-rows"><div><dt>必要な対応</dt><dd>${escape(context.action)}</dd></div><div><dt>影響</dt><dd>${impact}</dd></div><div><dt>検出根拠</dt><dd>${escape(readableEvidence(issue))}</dd></div></dl>${context.sources.length ? `<aside class="finding-supplement"><div><strong>公式情報を踏まえた補足</strong><p>${escape(context.note)}</p></div><div><strong>関連する公式情報</strong>${context.sources.map(source=>`<p>${escape(source.published || '')} <a href="${escape(source.url)}">${escape(source.title)}</a></p>`).join('')}</div></aside>` : ''}</article>`;
    }).join('') || '<p>今回の確認範囲では指摘はありませんでした。</p>'}

    ${result.good?.length ? `<section class="confirmed-protections"><h2>確認できた対策 <span class="heading-count">${result.good.length}件</span></h2><ul>${result.good.map(item=>`<li><span>✓</span>${escape(readableProtection(item))}</li>`).join('')}</ul></section>` : ''}
    ${appendix.map(section => `<section class="assessment"><h2>${escape(section.title)}</h2><div class="assessment-lines">${section.lines.map(line => `<p>${escape(line)}</p>`).join('')}</div></section>`).join('')}
    <p class="report-scope">${result.analysis?.status === 'ready' ? '公開情報をAIで分析しています。' : ''}${escape(guarantee)}</p></div></td></tr></tbody></table></body></html>`;
}

export function reportDocumentHtml(scan,{companyScans,logo='',fontCss=''} = {}) {
  if (!companyScans?.length) return reportHtml(scan,{logo,fontCss});
  const rows=companyScans;
  let html=reportHtml(rows[0],{logo,fontCss});
  const overview=`<section class="pdf-company-summary"><p class="eyebrow">COMPANY SYSTEM REPORT</p><h1>企業全体の診断概要</h1><p>${escape(rows[0].assessment?.company.name || '')}</p><p>各システムの最新の完了済み診断を掲載しています。</p>${rows.map(row=>{
    const view=executiveReport(row);
    return `<article><div><h2>${escape(row.assessment?.system.name || row.url)}</h2><small>${escape(diagnoseDate(row.result.date))}</small></div><div class="pdf-company-states"><p>技術：${escape(view.technicalStatus)}</p><p>技術指摘 ${view.technicalCount}件</p></div></article>`;
  }).join('')}<p>${escape(guarantee)}</p></section>`;
  const rest=rows.slice(1).map(row=>`<div style="break-before:page">${reportHtml(row,{logo,fontCss}).match(/<body>([\s\S]*)<\/body>/)[1]}</div>`).join('');
  return html.replace('<body>',`<body>${overview}`).replace('</body>',`${rest}</body>`);
}
