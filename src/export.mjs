import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { metaFile, outputDir } from './paths.mjs';

const args = process.argv.slice(2);
const project = path.resolve(args.find(function (a) { return !a.startsWith('--'); }) || '.');
const flag = function (name, def) {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
};
const dpi = Number(flag('dpi', 300));
if (!Number.isFinite(dpi) || dpi < 72 || dpi > 1200) { console.error('--dpi must be 72–1200'); process.exit(1); }
const onlyPdf = args.includes('--pdf-only');
const onlyImages = args.includes('--images-only');
if (onlyPdf && onlyImages) { console.error('--pdf-only and --images-only are mutually exclusive'); process.exit(1); }
const chromeFlag = flag('chrome', null);

const skillRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const toolsDir = path.join(skillRoot, 'tools/pdf');
const require = createRequire(path.join(toolsDir, 'noop.js'));

const album = JSON.parse(fs.readFileSync(metaFile(project, 'album.json'), 'utf8'));
const book = JSON.parse(fs.readFileSync(metaFile(project, 'spreads.json'), 'utf8'));
const spreadsN = book.spreads.length;

const trimW = Number(album.size.width);
const trimH = Number(album.size.height);
const bleed = Number((album.print && album.print.bleed != null) ? album.print.bleed : 3);

function findChrome() {
  if (chromeFlag) return chromeFlag;
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  if (process.env.VIVLIOSTYLE_CHROME) return process.env.VIVLIOSTYLE_CHROME;
  const roots = [
    path.join(process.env.HOME || '', 'Library/Caches/ms-playwright'),
    path.join(process.env.HOME || '', '.cache/ms-playwright')
  ];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const d of fs.readdirSync(root).filter(function (x) { return x.startsWith('chromium_headless_shell-'); }).sort().reverse()) {
      for (const rel of ['chrome-headless-shell-mac-arm64/chrome-headless-shell',
                         'chrome-headless-shell-mac-x64/chrome-headless-shell',
                         'chrome-headless-shell-linux64/chrome-headless-shell']) {
        const p = path.join(root, d, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  for (const p of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// two PDFs: album.pdf (from album.html, for viewing) and print.pdf (from print.html, for the printer)
const screenHtml = path.join(project, 'album.html');
const printHtml = path.join(project, 'print.html');
const dataTime = Math.max.apply(null, ['album.json', 'spreads.json', 'copy.json'].map(function (f) {
  const p = metaFile(project, f);
  return fs.existsSync(p) ? fs.statSync(p).mtimeMs : 0;
}));

function renderIfStale(html, argsForRender) {
  if (fs.existsSync(html) && fs.statSync(html).mtimeMs >= dataTime) return;
  const r = spawnSync(process.execPath, [path.join(skillRoot, 'src/render.mjs'), project].concat(argsForRender, ['--out', path.basename(html)]),
    { cwd: project, encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(JSON.stringify({ stage: 'render', file: path.basename(html), log: ((r.stdout || '') + (r.stderr || '')).slice(-800) }, null, 2));
    process.exit(1);
  }
}

if (!onlyImages) renderIfStale(screenHtml, ['--edition', 'screen', '--embed']);
renderIfStale(printHtml, ['--edition', 'print']);

const outDir = outputDir(project);
fs.mkdirSync(outDir, { recursive: true });
const viewPdf = path.join(outDir, 'album.pdf');
const printPdf = path.join(outDir, 'print.pdf');
const pagesDir = path.join(outDir, 'pages');
const spreadsDir = path.join(outDir, 'spreads');

async function pdfFrom(htmlPath, pdfPath) {
  const { chromium } = require('playwright-core');
  const chrome = findChrome();
  if (!chrome) throw new Error('no chromium found; set --chrome <path>');
  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox', '--disable-gpu'] });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    await page.pdf({ path: pdfPath, printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
}

if (!onlyImages) {
  const t0 = Date.now();
  try {
    await pdfFrom(screenHtml, viewPdf);
    var viewMs = Date.now() - t0;
    const t1 = Date.now();
    await pdfFrom(printHtml, printPdf);
    var printMs = Date.now() - t1;
  } catch (err) {
    console.error(JSON.stringify({ stage: 'pdf', engine: 'chromium', error: String(err && err.message) }, null, 2));
    process.exit(1);
  }
}

if (!onlyPdf) {
  const { chromium } = require('playwright-core');
  const chrome = findChrome();
  if (!chrome) { console.error('no chromium found; set --chrome or CHROME_PATH'); process.exit(1); }
  fs.rmSync(spreadsDir, { recursive: true, force: true });
  fs.mkdirSync(spreadsDir, { recursive: true });
  fs.rmSync(pagesDir, { recursive: true, force: true });
  fs.mkdirSync(pagesDir, { recursive: true });

  const pxPerMm = dpi / 25.4;
  const pagePxW = Math.round(trimW * pxPerMm);
  const pagePxH = Math.round(trimH * pxPerMm);
  const bleedPx = Math.round(bleed * pxPerMm);
  const spreadCssW = (2 * trimW + 2 * bleed) * 96 / 25.4;
  const spreadCssH = (trimH + 2 * bleed) * 96 / 25.4;

  const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox', '--disable-gpu'] });
  let count = 0;
  try {
    const context = await browser.newContext({
      deviceScaleFactor: dpi / 96,
      viewport: { width: Math.ceil(spreadCssW) + 2, height: Math.ceil(spreadCssH) + 2 }
    });
    const page = await context.newPage();
    await page.goto(pathToFileURL(printHtml).href, { waitUntil: 'load' });
    await page.evaluate(function () { return document.fonts && document.fonts.ready; });
    await page.waitForFunction(function () {
      return Array.from(document.images).every(function (img) { return img.complete; });
    }, null, { timeout: 30000 }).catch(function () {});
    await page.waitForTimeout(800);
    // PNGs are inspection/delivery images; the print PDF keeps the crop marks
    await page.addStyleTag({ content: '.mark{display:none !important}' });
    const locator = page.locator('.spread');
    count = await locator.count();
    if (count !== spreadsN) throw new Error('spread count ' + count + ' != ' + spreadsN);
    for (let i = 0; i < count; i++) {
      const outPng = path.join(spreadsDir, 'spread-' + String(i + 1).padStart(2, '0') + '.png');
      await locator.nth(i).screenshot({ path: outPng, animations: 'disabled' });
    }
  } finally {
    await browser.close();
  }

  const py = process.env.PYTHON || 'python3';
  const crop = spawnSync(py, [path.join(skillRoot, 'src/crop_pages.py'), spreadsDir, pagesDir,
    String(pagePxW), String(pagePxH), String(bleedPx)], { encoding: 'utf8' });
  if (crop.status !== 0) {
    console.error(JSON.stringify({ stage: 'crop', log: ((crop.stdout || '') + (crop.stderr || '')).slice(-600) }, null, 2));
    process.exit(1);
  }

  const made = fs.readdirSync(pagesDir).filter(function (f) { return /^page-[0-9]+\.png$/.test(f); }).length;
  console.log(JSON.stringify({
    view_pdf: fs.existsSync(viewPdf) ? path.relative(project, viewPdf) : null,
    view_pdf_mb: fs.existsSync(viewPdf) ? Math.round(fs.statSync(viewPdf).size / 1048576) : null,
    view_seconds: viewMs ? Math.round(viewMs / 100) / 10 : null,
    print_pdf: fs.existsSync(printPdf) ? path.relative(project, printPdf) : null,
    print_pdf_mb: fs.existsSync(printPdf) ? Math.round(fs.statSync(printPdf).size / 1048576) : null,
    print_seconds: printMs ? Math.round(printMs / 100) / 10 : null,
    engine: 'chromium',
    spreads: count,
    pages: made,
    expected_pages: spreadsN * 2,
    images: path.relative(project, pagesDir),
    spread_images: path.relative(project, spreadsDir),
    dpi: dpi,
    page_px: [pagePxW, pagePxH]
  }, null, 2));
} else {
  console.log(JSON.stringify({
    view_pdf: fs.existsSync(viewPdf) ? path.relative(project, viewPdf) : null,
    view_pdf_mb: fs.existsSync(viewPdf) ? Math.round(fs.statSync(viewPdf).size / 1048576) : null,
    print_pdf: path.relative(project, printPdf), print_pdf_mb: Math.round(fs.statSync(printPdf).size / 1048576),
    engine: 'chromium'
  }, null, 2));
}
