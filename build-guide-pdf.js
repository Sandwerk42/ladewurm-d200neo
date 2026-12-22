// Baut die Anleitung zum Herunterladen als PDF, aus denselben Texten und Bildern wie in der App. Braucht Playwright mit Chromium.
const path = require('path');
const { chromium } = require('playwright');
const { chapters } = require('./build-guide.js');
const version = process.argv[2];
if (!version) throw new Error('Aufruf: node build-guide-pdf.js Version');

const STYLE = `
  @page{size:A4;margin:16mm 16mm 18mm}
  body{font:10.5pt/1.45 "Noto Sans",Roboto,Arial,sans-serif;color:#2a1d14;margin:0}
  h1{font-size:24pt;margin:0}
  .sub{color:#715d4d;margin:2pt 0 14pt}
  h2{font-size:15pt;margin:0 0 6pt;color:#a8481f;break-after:avoid}
  section{margin:0 0 16pt;break-inside:avoid}
  section::after{content:"";display:block;clear:both}
  section.sheet{break-before:auto}
  section.first-sheet{break-before:page}
  img{float:right;width:44mm;margin:0 0 6pt 14pt;border:1px solid #dccfc2;border-radius:6pt}
  p,ul,ol{margin:0 0 7pt}
  ul,ol{padding-left:16pt}
  li{margin-bottom:3pt}
  table{width:100%;border-collapse:collapse;margin:0 0 8pt;font-size:9.5pt}
  th,td{text-align:left;vertical-align:top;padding:4pt 5pt;border-bottom:1px solid #dccfc2}
  th{background:#f6f1ec}`;

(async () => {
  const browser = await chromium.launch();
  for (const [file, lang, name, sub] of [
    ['GUIDE.md', 'en', 'Ladewurm-Guide.pdf', 'Unofficial battery app for the SkyRC D200neo, version'],
    ['ANLEITUNG.md', 'de', 'Ladewurm-Anleitung.pdf', 'Inoffizielle Akku-App für das SkyRC D200neo, Version']]) {
    const { title, list } = chapters(file);
    let sheets = 0;
    const body = list.map(({ name: heading, html }) => {
      const sheet = /^(Data sheet|Datenblatt)/.test(heading);
      return `<section class="${sheet ? (sheets++ ? 'sheet' : 'first-sheet') : ''}"><h2>${heading}</h2>${html}</section>`;
    }).join('');
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>${title}</title><style>${STYLE}</style><h1>${title}</h1><p class="sub">${sub} ${version}</p>${body}</html>`);
    await page.pdf({ path: path.join(__dirname, 'guide', name), preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: '<div style="width:100%;text-align:center;font-size:8px;color:#715d4d"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' });
  }
  await browser.close();
})();
