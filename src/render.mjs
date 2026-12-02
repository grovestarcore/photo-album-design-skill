import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { metaDir, metaFile, photosJson, outputDir } from './paths.mjs';

const args = process.argv.slice(2);
const valueFlags = new Set(['--edition', '--out', '--only', '--size']);
let project = null;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a.startsWith('--')) { if (valueFlags.has(a)) i++; continue; }
  if (!project) project = a;
}
project = path.resolve(project || process.cwd());
const edIdx = args.indexOf('--edition');
const edition = edIdx >= 0 ? (args[edIdx + 1] || 'screen') : 'screen';
if (['screen','print','pdf'].indexOf(edition) < 0) { console.error('edition must be screen, print or pdf'); process.exit(1); }
const only = args.indexOf('--only') >= 0 ? args[args.indexOf('--only') + 1] : null;
const embed = args.includes('--embed');
const allowFull = args.includes('--allow-full');
const imgIdx = args.indexOf('--images');
const images = imgIdx >= 0 ? (args[imgIdx + 1] || 'auto') : 'auto';
if (!['auto', 'web', 'full'].includes(images)) { console.error('--images must be auto, web or full'); process.exit(1); }
const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function usedChars() {
  var set = new Set();
  ['title', 'subtitle', 'date'].forEach(function (k) {
    if (typeof album[k] === 'string') String(album[k]).split('').forEach(function (c) { set.add(c); });
  });
  (copy.items || []).forEach(function (it) { String(it.text || '').split('').forEach(function (c) { set.add(c); }); });
  (book.spreads || []).forEach(function (sp) {
    (sp.elements || []).forEach(function (el) {
      if (el.type === 'text' && typeof el.text === 'string') String(el.text).split('').forEach(function (c) { set.add(c); });
    });
  });
  return Array.from(set).sort().join('');
}

function runPython(script, extraArgs) {
  var py = process.env.PYTHON || 'python3';
  var env = Object.assign({}, process.env);
  var libDirs = [
    path.join(skillRoot, '.pylibs'),
    path.join(skillRoot, '..', '.tooling', 'pylibs')
  ].filter(function (p) { return fs.existsSync(p); });
  if (libDirs.length) env.PYTHONPATH = libDirs.concat(env.PYTHONPATH ? [env.PYTHONPATH] : []).join(path.delimiter);
  return spawnSync(py, [path.join(skillRoot, 'src', script)].concat(extraArgs), { encoding: 'utf8', env: env, timeout: 300000 });
}

function prepareEmbedAssets() {
  var made = [];
  var embedDir = path.join(project, 'photos/embed');
  var embedReady = fs.existsSync(embedDir) && fs.readdirSync(embedDir).some(function (f) { return /\.jpe?g$/i.test(f); });
  if (embedReady) {
    try {
      var manifest = path.join(embedDir, 'manifest.json');
      var builtAt = fs.statSync(manifest).mtimeMs;
      var srcDir = fs.existsSync(path.join(project, 'photos/sources')) ? path.join(project, 'photos/sources') : path.join(project, 'photos');
      embedReady = !fs.readdirSync(srcDir).some(function (f) {
        return /\.(jpe?g|png|webp|tiff?)$/i.test(f) && fs.statSync(path.join(srcDir, f)).mtimeMs > builtAt;
      });
    } catch (e) {
      embedReady = false;
    }
  }
  if (!embedReady) {
    var r1 = runPython('make_web_images.py', [project, '--max', '1400', '--quality', '74', '--dest', 'photos/embed', '--force']);
    if (r1.status !== 0) {
      problems.push('photos/embed 生成失败：' + ((r1.stderr || r1.stdout || '').trim().split('\n').pop() || '需要 Pillow'));
    } else {
      made.push('photos/embed');
    }
  }
  var subsetDir = path.join(project, 'assets/fonts-subset');
  var fonts = (album.fonts || []);
  var needSubset = fonts.some(function (f) {
    return !fs.existsSync(path.join(subsetDir, path.basename(f.file, path.extname(f.file)) + '.woff'));
  });
  if (!needSubset) {
    var mf = path.join(subsetDir, 'manifest.json');
    var covered = fs.existsSync(mf) ? (JSON.parse(fs.readFileSync(mf, 'utf8')).text || '') : '';
    var missing = usedChars().split('').filter(function (ch) { return covered.indexOf(ch) < 0; });
    if (missing.length) {
      needSubset = true;
      warnings.push('字体子集缺 ' + missing.length + ' 个字，已重新生成');
    }
  }
  if (needSubset) {
    var r2 = runPython('subset_fonts.py', [project]);
    if (r2.status !== 0) {
      problems.push('字体子集生成失败：' + ((r2.stderr || r2.stdout || '').trim().split('\n').pop() || '需要 fontTools') +
        '（先 pip install --target .tooling/pylibs fonttools，或用 --allow-full 接受大文件）');
    } else {
      made.push('assets/fonts-subset');
    }
  }
  return made;
}

const album = JSON.parse(fs.readFileSync(metaFile(project, 'album.json'), 'utf8'));
const sizeIdx = args.indexOf('--size');
if (sizeIdx >= 0) {
  const m = String(args[sizeIdx + 1] || '').match(/^([0-9.]+)x([0-9.]+)$/);
  if (!m) { console.error('invalid --size, use WIDTHxHEIGHT in mm'); process.exit(1); }
  album.size = { width: Number(m[1]), height: Number(m[2]), unit: 'mm' };
}
const book = JSON.parse(fs.readFileSync(metaFile(project, 'spreads.json'), 'utf8'));
const copy = JSON.parse(fs.readFileSync(metaFile(project, 'copy.json'), 'utf8'));
const copyMap = new Map(copy.items.map(function (i) { return [i.id, i]; }));
const problems = [];
const warnings = [];
var prepared = [];
if (embed && !allowFull) prepared = prepareEmbedAssets();

const trimW = Number(album.size.width);
const trimH = Number(album.size.height);
const pageMode = edition === 'pdf';
const bleed = (edition === 'print' || pageMode) ? Number((album.print && album.print.bleed != null) ? album.print.bleed : 3) : 0;
const spreadWmm = pageMode ? trimW + bleed * 2 : trimW * 2 + bleed * 2;
const spreadHmm = trimH + bleed * 2;
const MM = 96 / 25.4;
const spreadWpx = spreadWmm * MM;
const spreadHpx = spreadHmm * MM;
const trimWpx = trimW * MM;
const trimHpx = trimH * MM;
const bleedPx = bleed * MM;

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// album JSON is editable input; never let a style value break out of its declaration
function safeCss(v, fallback) {
  var s = String(v == null ? '' : v).trim();
  if (!s || /[;{}<>"'\\\u0000-\u001f]/.test(s) || /url\s*\(/i.test(s)) return fallback;
  return s;
}
function num(v, fallback) {
  var n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function color(name) {
  var v = safeCss(album.palette[name] || name || 'inherit', 'inherit');
  // only real color syntax, never url()/var()/expression(); a palette value must not fetch
  if (/^(#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\([0-9.,%\s/+-]+\)|[a-zA-Z]+|transparent|currentColor)$/i.test(v)) return v;
  return 'inherit';
}
function rgb(hex) {
  var h = String(hex).replace('#', '');
  if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
  var n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(',');
}
function pct(n) { return (Math.round(n * 100000) / 1000) + '%'; }
function relUrl(outFile, target) {
  var r = path.relative(path.dirname(outFile), target).split(path.sep).join('/');
  return encodeURI(r || path.basename(target));
}
var warnedNoEmbed = false;
var warnedNoSubset = false;
var embeddedBytes = 0;
function dataUri(file) {
  var ext = path.extname(file).toLowerCase();
  var mime = ext === '.woff' ? 'font/woff' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.ttf' ? 'font/ttf' : 'image/jpeg';
  var buf = fs.readFileSync(file);
  embeddedBytes += buf.length;
  return 'data:' + mime + ';base64,' + buf.toString('base64');
}
function subsetFont(file) {
  var cand = path.join(project, 'assets/fonts-subset', path.basename(file, path.extname(file)) + '.woff');
  return fs.existsSync(cand) ? cand : null;
}
function resolveAsset(p) {
  var a = path.resolve(project, p);
  if (fs.existsSync(a)) return a;
  var b = path.resolve(skillRoot, p);
  if (fs.existsSync(b)) return b;
  return null;
}
function pos(el) {
  var isSpread = el.page === 'spread';
  if (pageMode) {
    var l = el.x * trimWpx, t = el.y * trimHpx, w = el.w * trimWpx, h = el.h * trimHpx;
    l += bleedPx; t += bleedPx;
    if (el.page === 0 && el.x <= 0.001) { l = 0; w += bleedPx; }
    if (el.page === 1 && el.x + el.w >= 0.999) { w += bleedPx; }
    if (el.y <= 0.001) { t = 0; h += bleedPx; }
    if (el.y + el.h >= 0.999) { h += bleedPx; }
    return 'left:' + pct(l / spreadWpx) + ';top:' + pct(t / spreadHpx)
      + ';width:' + pct(w / spreadWpx) + ';height:' + pct(h / spreadHpx) + ';';
  }
  if (!isSpread && el.page !== 0 && el.page !== 1) { problems.push('invalid page on element'); }
  var left = isSpread ? el.x * 2 * trimWpx : el.page * trimWpx + el.x * trimWpx;
  var top = el.y * trimHpx;
  var width = el.w * (isSpread ? 2 * trimWpx : trimWpx);
  var height = el.h * trimHpx;
  if (edition === 'print') {
    left += bleedPx; top += bleedPx;
    if (!isSpread && el.page === 0 && el.x <= 0.001) { left = 0; width += bleedPx; }
    if (!isSpread && el.page === 1 && el.x + el.w >= 0.999) { width += bleedPx; }
    if (isSpread && el.x <= 0.001) { left = 0; width += bleedPx; }
    if (isSpread && el.x + el.w >= 0.999) { width += bleedPx; }
    if (el.y <= 0.001) { top = 0; height += bleedPx; }
    if (el.y + el.h >= 0.999) { height += bleedPx; }
  }
  return 'left:' + pct(left / spreadWpx) + ';top:' + pct(top / spreadHpx)
    + ';width:' + pct(width / spreadWpx) + ';height:' + pct(height / spreadHpx) + ';';
}
function textOf(el) {
  var raw = el.text != null ? el.text : (copyMap.get(el.id) || {}).text;
  if (raw == null) { problems.push('missing copy id: ' + el.id); return ''; }
  return String(raw).replace(/\\n/g, '\n');
}
function textStyle(el) {
  var t = album.type[el.style] || {};
  var size = num(el.size, num(t.size, 10));
  var leading = num(el.leading, num(t.leading, 1.5));
  var tracking = num(el.tracking != null ? el.tracking : t.tracking, 0);
  var weight = num(el.weight, num(t.weight, 300));
  var col = color(el.color || t.color || 'ink');
  var font = safeCss(el.font || t.font || 'Source Han Serif SC', 'Source Han Serif SC');
  var align = ['left', 'right', 'center', 'justify', 'start', 'end'].includes(el.align)
    ? el.align : (el.vertical ? 'start' : 'left');
  var s = "font-family:'" + font + "',serif;font-size:" + size + 'pt;line-height:' + leading + ';letter-spacing:' + tracking + 'em;font-weight:' + weight + ';color:' + col + ';text-align:' + align + ';';
  if (el.vertical) s += 'writing-mode:vertical-rl;text-orientation:upright;';
  if (el.onPhoto) {
    // text sitting on a photo: halo in the opposite tone + soft shadow, so it never melts into the picture
    var light = (el.color || t.color || 'ink') === 'ink';
    var halo = light ? 'rgba(248,244,236,.72)' : 'rgba(20,18,15,.55)';
    // outline only; thinner on small text so the stroke does not swallow the glyph
    var stroke = size >= 24 ? 0.7 : (size >= 12 ? 0.45 : 0.28);
    s += 'paint-order:stroke fill;-webkit-text-stroke:' + stroke + 'px ' + halo + ';';
  }
  if (el.opacity != null) s += 'opacity:' + num(el.opacity, 1) + ';';
  return s;
}
function elementHTML(el, outFile) {
  var p = pos(el);
  var z = el.z != null ? 'z-index:' + num(el.z, 1) + ';' : '';
  if (el.type === 'photo') {
    var graded = path.join(project, 'photos/graded', path.basename(el.src, path.extname(el.src)) + '.jpg');
    var src = fs.existsSync(graded) ? graded : resolveAsset(el.src);
    if (!src) { problems.push('missing photo: ' + el.src); return ''; }
    if (embed) {
      var emb = path.join(project, 'photos/embed', path.basename(el.src, path.extname(el.src)) + '.jpg');
      if (fs.existsSync(emb)) src = emb;
      else if (!allowFull) {
        problems.push('photos/embed 缺失且无法自动生成；先跑 make_web_images.py --max 1400 --dest photos/embed');
      } else if (!warnedNoEmbed) {
        warnedNoEmbed = true;
        warnings.push('--allow-full：单文件正在内嵌原图，文件会很大');
      }
    }
    var wantWeb = !embed && (images === 'web' || (images === 'auto' && edition === 'screen'));
    if (wantWeb) {
      var web = path.join(project, 'photos/web', path.basename(el.src, path.extname(el.src)) + '.jpg');
      if (fs.existsSync(web)) src = web;
      else if (images === 'auto') {
        var webFallback = path.join(project, 'photos/embed', path.basename(el.src, path.extname(el.src)) + '.jpg');
        if (fs.existsSync(webFallback)) src = webFallback;
      }
    }
    var fit = ['cover', 'contain'].includes(el.fit) ? el.fit : 'cover';
    var focus = Array.isArray(el.focus) ? [num(el.focus[0], 0.5), num(el.focus[1], 0.5)] : [0.5, 0.5];
    // el.crop = [x0, y0, w, h] in source fractions: the exact window we chose to show.
    // Turn it into object-position so the browser crops the same window.
    if (el.crop) {
      var cw = Math.max(0.02, el.crop[2]);
      var chh = Math.max(0.02, el.crop[3]);
      var fx = cw >= 0.999 ? 0.5 : Math.min(1, Math.max(0, el.crop[0] / (1 - cw)));
      var fy = chh >= 0.999 ? 0.5 : Math.min(1, Math.max(0, el.crop[1] / (1 - chh)));
      focus = [fx, fy];
      fit = 'cover';
    }
    var imgStyle = 'object-fit:' + fit + ';object-position:' + (focus[0] * 100) + '% ' + (focus[1] * 100) + '%;';
    var extra = 'background:' + color(el.bg || 'paper') + ';';
    if (el.radius) extra += 'border-radius:' + num(el.radius, 0) + 'mm;';
    var imgSrc = embed ? dataUri(src) : relUrl(outFile, src);
    return '<figure class="el ph" style="' + p + z + extra + '"><img src="' + esc(imgSrc) + '" alt="' + esc(el.alt || '') + '" style="' + imgStyle + '" /></figure>';
  }
  if (el.type === 'panel') {
    var op = num(el.opacity, 1);
    return '<div class="el panel" style="' + p + z + 'background:' + color(el.color || 'paper') + ';opacity:' + op + ';"></div>';
  }
  if (el.type === 'scrim') {
    var c = rgb(color(el.color || 'ink'));
    var a = num(el.strength, 0.5);
    var dirs = { right: '90deg', left: '270deg', up: '0deg', down: '180deg' };
    var g = 'linear-gradient(' + (dirs[el.direction] || '90deg') + ', rgba(' + c + ',' + a + ') 0%, rgba(' + c + ',0) 100%)';
    return '<div class="el scrim" style="' + p + z + 'background:' + g + ';"></div>';
  }
  if (el.type === 'rule') {
    var h = el.h <= 0.002 ? '1px' : pct(el.h);
    return '<div class="el rule" style="' + p + z + 'height:' + h + ';background:' + color(el.color || 'line') + ';"></div>';
  }
  if (el.type === 'text') {
    var text = textOf(el);
    if (!text) problems.push('empty text: ' + (el.id || 'inline'));
    var cls = 'el tx' + (el.vertical ? ' vertical' : '');
    var valign = el.valign ? 'justify-content:' + (el.valign === 'center' ? 'center' : el.valign === 'bottom' ? 'flex-end' : 'flex-start') + ';' : '';
    return '<div class="' + cls + '" style="' + p + z + textStyle(el) + valign + '" data-style="' + esc(el.style || '') + '" data-id="' + esc(el.id || '') + '">' + esc(text).split('\n').join('<br>') + '</div>';
  }
  problems.push('unknown element type: ' + el.type);
  return '';
}

const outArg = args.indexOf('--out') >= 0 ? args[args.indexOf('--out') + 1] : null;
const out = outArg ? path.resolve(project, outArg) : path.join(project, only ? 'review/' + only + '.html' : (edition === 'print' ? 'print.html' : pageMode ? 'pdf.html' : 'index.html'));

const chosen = book.spreads.filter(function (s) { return !only || s.id === only; });
if (!chosen.length) { console.error('spread not found: ' + only); process.exit(1); }
const elementsCount = chosen.reduce(function (n, s) { return n + (s.elements || []).length; }, 0);

const fontFaces = (album.fonts || []).map(function (f) {
  var file = resolveAsset(f.file);
  if (!file) { problems.push('missing font: ' + f.file); return ''; }
  var sub = embed ? subsetFont(file) : null;
  if (embed && !sub && !allowFull) {
    problems.push('assets/fonts-subset 缺失且无法自动生成；先跑 subset_fonts.py（需要 fontTools）或用 --allow-full');
  } else if (embed && !sub && !warnedNoSubset) {
    warnedNoSubset = true;
    warnings.push('--allow-full：正在内嵌完整字体，文件会很大');
  }
  var use = sub || file;
  var fmt = sub ? 'woff' : 'truetype';
  var url = embed ? dataUri(use) : relUrl(out, use);
  return '@font-face{font-family:"' + safeCss(f.family, 'serif') + '";src:url("' + url + '") format("' + fmt + '");font-weight:' + safeCss(f.weight, '400') + ';font-style:normal;font-display:block;}';
}).join('\n');

var crops = '';
if ((edition === 'print' || pageMode) && bleed > 0) {
  crops = [
    '<div class="mark tl-h"></div>', '<div class="mark tl-v"></div>',
    '<div class="mark tr-h"></div>', '<div class="mark tr-v"></div>',
    '<div class="mark bl-h"></div>', '<div class="mark bl-v"></div>',
    '<div class="mark br-h"></div>', '<div class="mark br-v"></div>'
  ].join('');
}

var css = [
  ':root{',
  '--paper:' + color('paper') + ';--ink:' + color('ink') + ';--muted:' + color('muted') + ';--line:' + color('line') + ';--accent:' + color('accent') + ';--deep:' + color('deep') + ';',
  '--pw:' + (trimWpx * 2) + 'px;--ph:' + trimHpx + 'px;--zoom:1;--wall:#E7E1D5;',
  '}',
  fontFaces,
  '*{box-sizing:border-box}',
  'html,body{margin:0;padding:0}',
  'body{background:var(--wall);color:var(--ink);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;}',
  '.toolbar{position:fixed;z-index:99;top:0;left:0;right:0;height:64px;display:flex;align-items:center;justify-content:space-between;padding:0 28px;background:rgba(244,239,229,.86);backdrop-filter:blur(10px);border-bottom:1px solid rgba(36,33,28,.08);font-family:"IBM Plex Sans SC",sans-serif;}',
  '.brand{display:flex;align-items:baseline;gap:14px;}',
  '.brand b{font-family:"Source Han Serif SC",serif;font-weight:400;font-size:17px;letter-spacing:.14em;}',
  '.brand span{font-size:10px;letter-spacing:.18em;color:var(--muted);}',
  '.tools{display:flex;gap:8px;}',
  '.tools button{border:1px solid rgba(36,33,28,.18);background:transparent;color:var(--ink);font:11px "IBM Plex Sans SC",sans-serif;letter-spacing:.08em;padding:7px 12px;border-radius:999px;cursor:pointer;}',
  '.tools button:hover{background:rgba(36,33,28,.06)}',
  '.stage{padding:96px 32px 80px;display:flex;flex-direction:column;align-items:center;gap:54px;}',
  '.book{zoom:var(--zoom);}',
  '.spread{position:relative;width:' + spreadWpx + 'px;height:' + spreadHpx + 'px;background:var(--paper);overflow:hidden;box-shadow:0 28px 70px rgba(42,32,18,.20);isolation:isolate;}',
  '@media screen{.spread::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:80;background:linear-gradient(90deg,rgba(60,45,25,0) 49.2%,rgba(60,45,25,.09) 50%,rgba(255,255,255,.05) 50.4%,rgba(60,45,25,0) 51%);}}',
  '.el{position:absolute;}',
  '.ph{margin:0;overflow:hidden;background:#D8D0C2;}',
  '.ph img{display:block;width:100%;height:100%;}',
  '.panel,.scrim{pointer-events:none;}',
  '.tx{display:flex;flex-direction:column;overflow:visible;white-space:normal;text-wrap:pretty;}',
  '.tx.vertical{display:block;white-space:normal;}',
  '.rule{width:auto;}',
  '.mark{position:absolute;background:#000;z-index:90;}',
  '.tl-h{left:0;top:' + bleed + 'mm;width:' + bleed + 'mm;height:.25pt;}',
  '.tl-v{left:' + bleed + 'mm;top:0;width:.25pt;height:' + bleed + 'mm;}',
  '.tr-h{right:0;top:' + bleed + 'mm;width:' + bleed + 'mm;height:.25pt;}',
  '.tr-v{right:' + bleed + 'mm;top:0;width:.25pt;height:' + bleed + 'mm;}',
  '.bl-h{left:0;bottom:' + bleed + 'mm;width:' + bleed + 'mm;height:.25pt;}',
  '.bl-v{left:' + bleed + 'mm;bottom:0;width:.25pt;height:' + bleed + 'mm;}',
  '.br-h{right:0;bottom:' + bleed + 'mm;width:' + bleed + 'mm;height:.25pt;}',
  '.br-v{right:' + bleed + 'mm;bottom:0;width:.25pt;height:' + bleed + 'mm;}',
  '@page{size:' + spreadWmm + 'mm ' + spreadHmm + 'mm;margin:0;}',
  '.page-tag.left{left:14px;right:auto;}',
  '.page-tag{position:absolute;top:10px;right:14px;z-index:90;font:10px/1 "IBM Plex Sans SC",sans-serif;letter-spacing:.24em;color:rgba(33,30,25,.5);border:1px solid rgba(33,30,25,.2);padding:4px 9px;border-radius:999px;background:rgba(244,239,229,.78);}',
  '@media print{',
  '.page-tag{display:none!important;}',
  'html,body{background:#fff;}',
  '.toolbar{display:none!important;}',
  '.stage{padding:0;gap:0;display:block;}',
  '.book{zoom:1!important;}',
  '.spread{box-shadow:none;margin:0;break-after:page;page-break-after:always;}',
  '.spread:last-child{break-after:auto;page-break-after:auto;}',
  '.spread::after{display:none;}',
  '}',
  '@media (prefers-reduced-motion: reduce){*{scroll-behavior:auto!important;transition:none!important;animation:none!important;}}',
  edition === 'print' ? '.spread{box-shadow:none;} body{background:#fff;} .stage{padding:0;gap:0;display:block;} .book{zoom:1;}' : ''
].join('\n');
if (only) css += '\n.stage{padding:0;gap:0;display:block;} .book{zoom:1!important;} .spread{box-shadow:none;} body{background:#fff;}';
if (pageMode) css += '\n.stage{padding:0;gap:0;display:block;} .book{zoom:1!important;} .spread{box-shadow:none;margin:0;} body{background:#fff;}';

var viewer = [
  '(function(){',
  'var book=document.getElementById("book"); if(!book) return;',
  'var W=' + spreadWpx + ', mode="fit";',
  'function set(z){document.documentElement.style.setProperty("--zoom",z);}',
  'function fit(){var z=Math.min(1,(window.innerWidth-80)/W);mode="fit";set(z);}',
  'function full(){mode="full";set(1);}',
  'window.addEventListener("resize",function(){if(mode==="fit")fit();});',
  'var fb=document.getElementById("fit"), ub=document.getElementById("full"), pb=document.getElementById("print");',
  'if(fb)fb.addEventListener("click",fit); if(ub)ub.addEventListener("click",full); if(pb)pb.addEventListener("click",function(){window.print();});',
  'document.addEventListener("keydown",function(e){if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;var ss=[].slice.call(document.querySelectorAll(".spread"));if(!ss.length)return;var idx=0,best=1e9;ss.forEach(function(s,i){var r=s.getBoundingClientRect();var d=Math.abs(r.top+r.height/2-window.innerHeight/2);if(d<best){best=d;idx=i;}});var n=Math.max(0,Math.min(ss.length-1,idx+(e.key==="ArrowRight"?1:-1)));ss[n].scrollIntoView({behavior:"smooth",block:"center"});});',
  'fit();',
  '})();'
].join('\n');

var qa = '(function(){if(location.search.indexOf("qa=1")<0)return;function run(){var issues=[];var ss=[].slice.call(document.querySelectorAll(".spread"));ss.forEach(function(s){var sr=s.getBoundingClientRect();s.querySelectorAll(".tx").forEach(function(t){if(t.scrollHeight>t.clientHeight+2||t.scrollWidth>t.clientWidth+2){issues.push({type:"text-overflow",spread:s.id,id:t.getAttribute("data-id")||"",sh:t.scrollHeight,ch:t.clientHeight,sw:t.scrollWidth,cw:t.clientWidth});}var r=t.getBoundingClientRect();if(r.left<sr.left-1||r.right>sr.right+1||r.top<sr.top-1||r.bottom>sr.bottom+1){issues.push({type:"out-of-bounds",spread:s.id,id:t.getAttribute("data-id")||""});}});s.querySelectorAll("img").forEach(function(img){if(!img.complete||!img.naturalWidth){issues.push({type:"image",spread:s.id,src:img.getAttribute("src")});}});});document.title="QA:"+JSON.stringify({spreads:ss.length,issues:issues});}window.addEventListener("load",run);setTimeout(run,1200);})();';

var toolbar = (!only && edition !== 'print') ? '<header class="toolbar"><div class="brand"><b>' + esc(album.title) + '</b><span>' + esc(album.subtitle) + ' / ' + esc(album.date) + '</span></div><div class="tools"><button id="fit">适合窗口</button><button id="full">100%</button><button id="print">打印</button></div></header>' : '';

var html = [
  '<!doctype html>',
  '<html lang="zh-CN">',
  '<head>',
  '<meta charset="utf-8" />',
  '<meta name="viewport" content="width=device-width, initial-scale=1" />',
  '<title>' + esc(album.title) + ' · ' + esc(album.subtitle) + '</title>',
  '<style>' + css + '</style>',
  '</head>',
  '<body' + ((edition === 'print' || pageMode) ? ' class="print"' : '') + '>',
  toolbar,
  '<main class="stage"><div class="book" id="book">' + chosen.map(function (sp) {
  var tag = '';
  if (edition === 'screen') {
    if (sp.role === 'cover') tag = '<div class="page-tag left">封底</div><div class="page-tag">封面</div>';
    else if (sp.role === 'closing') tag = '<div class="page-tag">封底</div>';
  }
  if (!pageMode) return '<section class="spread" id="' + esc(sp.id) + '" data-role="' + esc(sp.role || '') + '">' + (sp.elements || []).map(function (el) { return elementHTML(el, out); }).join('') + tag + crops + '</section>';
  return [0, 1].map(function (pg) {
    var els = (sp.elements || []).filter(function (el) { return el.page === pg || el.page === 'spread'; });
    return '<section class="spread" id="' + esc(sp.id) + '-p' + (pg + 1) + '" data-role="' + esc(sp.role || '') + '">' + els.map(function (el) { return elementHTML(el, out); }).join('') + crops + '</section>';
  }).join('');
}).join('') + '</div></main>',
  '<script>' + qa + '</script>',
  '<script>' + viewer + '</script>',
  '</body></html>'
].join('\n');

if (problems.length) {
  console.error(JSON.stringify({ problems: problems, warnings: warnings }, null, 2));
  process.exit(1);
}
var modeCount = chosen.filter(function (s) { return s.mode === 'elements'; }).length;
if (modeCount < 3) warnings.push('elements spreads < 3');
['cover', 'chapter', 'closing'].forEach(function (role) {
  chosen.filter(function (s) { return s.role === role; }).forEach(function (s) { if (s.mode !== 'elements') warnings.push(role + ' must be elements: ' + s.id); });
});
if (!album.calibration || (album.calibration.reference_count || 0) < 3 || (album.calibration.rules || []).length < 3) warnings.push('calibration: need reference_count >= 3 and rules >= 3');

if (embed && embeddedBytes > 30 * 1024 * 1024) {
  warnings.push('单文件 ' + Math.round(embeddedBytes / 1024 / 1024) + 'MB，偏大；检查 photos/embed（照片）与 assets/fonts-subset（字体）是否都生成过');
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html, 'utf8');
console.log(JSON.stringify({ out: out, edition: edition, spreads: chosen.length, elements: elementsCount, bleedMm: bleed, prepared: prepared, warnings: warnings }, null, 2));
