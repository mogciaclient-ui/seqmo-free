import { customerReport, customerReportHtml, customerDisclaimer } from './customer-report.mjs';
import { customerReportCss, scopeReportCss } from './customer-report-style.mjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export async function generatePdf(scan, { companyScans } = {}) {
  const logo = (await readFile(join(process.cwd(), 'public/seqmo-logo.png'))).toString('base64');
  const onVercel = process.env.VERCEL === '1';
  const fontDirectory = join(process.cwd(), 'node_modules/@fontsource/noto-sans-jp');
  const fontCss = (await Promise.all(['400.css','700.css'].map(file=>readFile(join(fontDirectory,file),'utf8')))).join('\n').replaceAll("'Noto Sans JP'","'Noto Sans JP PDF'").replaceAll('font-display: swap','font-display: block').replaceAll('url(./files/','url(https://pdf-font.invalid/');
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

export function reportHtml(scan,{logo='',fontCss=''}={}) {
 return `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${fontCss} body{margin:0} ${customerReportCss} ${scopeReportCss} @media print{.customer-report,.customer-report *{font-family:'Noto Sans JP PDF',sans-serif!important;letter-spacing:normal!important;font-synthesis:none}} @page{size:A4;margin:12mm 12mm 16mm}</style></head><body>${customerReportHtml(scan,{print:true,logo,consultationUrl:process.env.SEQMO_CONSULTATION_URL})}</body></html>`;
}
export function reportDocumentHtml(scan,{companyScans,logo='',fontCss=''}={}) {
 if(!companyScans?.length)return reportHtml(scan,{logo,fontCss});
 const reports=companyScans.map(row=>customerReportHtml(row,{print:true,logo,consultationUrl:process.env.SEQMO_CONSULTATION_URL})).join('<div style="break-before:page"></div>');
 const overview=`<section class="customer-report" style="break-after:page;padding:24px"><p class="cr-kicker">COMPANY SYSTEM REPORT</p><h1>企業全体の診断概要</h1><p>${escape(companyScans[0].assessment?.company?.name)}</p>${companyScans.map(row=>{const v=customerReport(row);return `<article class="cr-finding"><h2>${escape(row.assessment?.system?.name || row.url)}</h2><p>${v.score===null?'':`参考スコア ${v.score} ／ ${v.label} ／ `}優先項目 ${v.cards.length}件</p></article>`;}).join('')}<p>${customerDisclaimer}</p></section>`;
 return reportHtml(scan,{logo,fontCss}).replace(/<body>[\s\S]*<\/body>/,`<body>${overview}${reports}</body>`);
}
