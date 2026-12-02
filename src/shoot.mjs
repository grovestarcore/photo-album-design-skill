import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { metaDir, metaFile, photosJson, outputDir } from './paths.mjs';

const args = process.argv.slice(2);
const project = path.resolve(args.find(function (a) { return !a.startsWith('--'); }) || process.cwd());
const outIdx = args.indexOf('--out');
const only = args.indexOf('--only') >= 0 ? args[args.indexOf('--only') + 1] : null;
const scale = Number(args.indexOf('--scale') >= 0 ? args[args.indexOf('--scale') + 1] : 2);
const size = args.indexOf('--size') >= 0 ? args[args.indexOf('--size') + 1] : null;
const outDir = path.resolve(project, outIdx >= 0 ? args[outIdx + 1] : 'review/shots');
const renderer = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'render.mjs');
const album = JSON.parse(fs.readFileSync(metaFile(project, 'album.json'), 'utf8'));
const book = JSON.parse(fs.readFileSync(metaFile(project, 'spreads.json'), 'utf8'));
if (size) {
  var m = size.match(/^([0-9.]+)x([0-9.]+)$/);
  if (!m) { console.error('bad --size'); process.exit(1); }
  album.size = { width: Number(m[1]), height: Number(m[2]) };
}
const spreadWpx = Math.round(album.size.width / 25.4 * 96 * 2);
const spreadHpx = Math.round(album.size.height / 25.4 * 96);
const chrome = findChrome();
if (!chrome) { console.error('chrome not found; set CHROME_PATH'); process.exit(1); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'album-shoot-'));
fs.mkdirSync(outDir, { recursive: true });
if (!only) {
  fs.readdirSync(outDir).filter(function (f) { return f.endsWith('.png'); })
    .forEach(function (f) { fs.rmSync(path.join(outDir, f), { force: true }); });
}
const results = [];
const spreads = (book.spreads || []).filter(function (s) { return !only || s.id === only; });
spreads.forEach(function (sp) {
  var html = path.join(tmp, sp.id + '.html');
  var renderArgs = [renderer, project, '--only', sp.id, '--out', html];
  if (size) renderArgs.push('--size', size);
  var r = spawnSync(process.execPath, renderArgs, { encoding: 'utf8' });
  if (r.status !== 0) { results.push({ id: sp.id, error: 'render failed' }); return; }
  var png = path.join(outDir, sp.id + '.png');
  var shot = spawnSync(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--force-device-scale-factor=' + scale, '--window-size=' + spreadWpx + ',' + spreadHpx, '--virtual-time-budget=5000', '--screenshot=' + png, pathToFileURL(html).href], { encoding: 'utf8', timeout: 30000 });
  results.push({ id: sp.id, ok: shot.status === 0 && fs.existsSync(png), png: png });
});
fs.rmSync(tmp, { recursive: true, force: true });
console.log(JSON.stringify({ outDir: outDir, scale: scale, spreads: results }, null, 2));
if (results.some(function (r) { return !r.ok; })) process.exit(1);

function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  var cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  if (fs.existsSync(cache)) {
    var dirs = fs.readdirSync(cache).filter(function (d) { return d.indexOf('chromium_headless_shell-') === 0; });
    for (var j = 0; j < dirs.length; j++) {
      var base = path.join(cache, dirs[j], 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell');
      if (fs.existsSync(base)) return base;
    }
  }
  var candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ];
  for (var i = 0; i < candidates.length; i++) if (fs.existsSync(candidates[i])) return candidates[i];
  return null;
}
