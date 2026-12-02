import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const input = JSON.parse(fs.readFileSync(0, 'utf8'));
const text = String(input.text || '');
const widthMm = Number(input.widthMm || 80);
const sizePt = Number(input.sizePt || 10.5);
const leading = Number(input.leading || 1.95);
const tracking = Number(input.tracking || 0);
const family = input.fontFamily || 'Source Han Serif SC';
const fontFile = path.resolve(skillRoot, input.fontFile || 'assets/fonts/NotoSerifSC-VF.ttf');
const chrome = findChrome();
if (!chrome) { console.error('chrome not found; set CHROME_PATH'); process.exit(1); }
if (!fs.existsSync(fontFile)) { console.error('font not found: ' + fontFile); process.exit(1); }

const widthPx = widthMm / 25.4 * 96;
const tmp = path.join(os.tmpdir(), 'album-measure-' + process.pid + '.html');
const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const html = '<!doctype html><meta charset="utf-8"><style>@font-face{font-family:"' + family + '";src:url("' + pathToFileURL(fontFile).href + '");font-weight:200 900;font-display:block}.box{width:' + widthPx + 'px;font-family:"' + family + '",serif;font-size:' + sizePt + 'pt;line-height:' + leading + ';letter-spacing:' + tracking + 'em;white-space:pre-wrap;}</style><div class="box" id="b">' + escaped + '</div><script>setTimeout(function(){var b=document.getElementById("b");var r=document.createRange();r.selectNodeContents(b);var rects=[].slice.call(r.getClientRects());var tops=[];rects.forEach(function(x){if(!tops.some(function(t){return Math.abs(t-x.top)<2;}))tops.push(x.top);});var h=r.getBoundingClientRect().height;document.title="M:"+JSON.stringify({lines:tops.length,heightPx:Math.round(h*100)/100,heightMm:Math.round(h/96*25.4*100)/100});},900);</script>';
fs.writeFileSync(tmp, html, 'utf8');
const res = spawnSync(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--allow-file-access-from-files', '--dump-dom', '--virtual-time-budget=4000', pathToFileURL(tmp).href], { encoding: 'utf8', timeout: 20000 });
fs.rmSync(tmp, { force: true });
if (res.status !== 0) { console.error('chrome failed'); process.exit(1); }
const m = res.stdout.match(/<title>M:([^<]*)<\/title>/);
if (!m) { console.error('measure failed'); process.exit(1); }
console.log(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));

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
  var candidates = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  for (var i = 0; i < candidates.length; i++) if (fs.existsSync(candidates[i])) return candidates[i];
  return null;
}
