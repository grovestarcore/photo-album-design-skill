import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { metaDir, metaFile, photosJson, outputDir } from './paths.mjs';

const args = process.argv.slice(2);
const project = path.resolve(args.find(function (a) { return !a.startsWith('--'); }) || process.cwd());
const deliver = args.includes('--deliver');
const errors = [];
const warnings = [];
const info = {};

function read(name) {
  var p = metaFile(project, name);
  if (!fs.existsSync(p)) { errors.push('missing ' + name); return null; }
  return fs.readFileSync(p, 'utf8');
}
const albumText = read('album.json');
const spreadsText = read('spreads.json');
const copyText = read('copy.json');
if (!albumText || !spreadsText || !copyText) { finish(); }

const album = JSON.parse(albumText);
const book = JSON.parse(spreadsText);
const copy = JSON.parse(copyText);
const spreads = book.spreads || [];
info.spreads = spreads.length;

const ids = new Set();
const elementIds = new Set();
const usedCopyIds = new Set();
const usedPhotos = new Map();
var elementsMode = 0;
spreads.forEach(function (sp) {
  if (!sp.id) errors.push('spread without id');
  if (ids.has(sp.id)) errors.push('duplicate spread id: ' + sp.id);
  ids.add(sp.id);
  if (sp.mode === 'elements') elementsMode++;
  if (['cover', 'chapter', 'closing'].includes(sp.role) && sp.mode !== 'elements') errors.push('key page must be elements: ' + sp.id);
  (sp.elements || []).forEach(function (el) {
    if (el.id) {
      if (elementIds.has(el.id)) errors.push('duplicate element id: ' + el.id);
      elementIds.add(el.id);
      if (el.text == null) usedCopyIds.add(el.id);
    }
    if (el.type === 'photo') {
      var p = path.join(project, el.src);
      if (!fs.existsSync(p)) errors.push('missing photo: ' + el.src);
      usedPhotos.set(el.src, (usedPhotos.get(el.src) || 0) + 1);
      if (!(el.w > 0) || !(el.h > 0)) errors.push('photo with bad size: ' + el.src + ' @' + sp.id);
    }
    if (el.type === 'text' && !el.id && el.text == null) errors.push('text without id/text in ' + sp.id);
    if (el.type === 'text' && !(el.h > 0)) errors.push('text with zero height: ' + (el.id || '') + ' @' + sp.id);
  });
});
if (elementsMode < 3) errors.push('elements spreads < 3: ' + elementsMode);

// orientation / crop check: a landscape photo must not sit in a portrait box (and vice versa)
var photoMetaPath = photosJson(project);
if (fs.existsSync(photoMetaPath) && album.size && album.size.width) {
  var pm = {};
  JSON.parse(fs.readFileSync(photoMetaPath, 'utf8')).photos.forEach(function (p) { pm[p.file] = p.ratio; });
  var pw = Number(album.size.width), ph = Number(album.size.height);
  spreads.forEach(function (sp) {
    (sp.elements || []).forEach(function (el) {
      if (el.type !== 'photo') return;
      var ratio = pm[path.basename(el.src)];
      if (!ratio) return;
      var boxW = el.w * (el.page === 'spread' ? 2 * pw : pw);
      var boxH = el.h * ph;
      var boxRatio = boxW / boxH;
      var keep = boxRatio > ratio ? ratio / boxRatio : boxRatio / ratio;
      // deliberate crops carry an explicit window; the subject guard is checked by crop_check.py
      if (el.fit === 'contain') return;   // letterboxed on purpose, nothing is cut
      if (el.crop) {
        if (keep < 0.6) warnings.push('deep crop ' + Math.round((1 - keep) * 100) + '% (subject protected): ' +
          path.basename(el.src) + ' @' + sp.id);
        return;
      }
      if (keep < 0.75) {
        errors.push('heavy crop ' + Math.round((1 - keep) * 100) + '%: ' + path.basename(el.src) + ' @' + sp.id +
          ' (photo ' + ratio.toFixed(2) + ' vs box ' + boxRatio.toFixed(2) + ')');
      } else if (keep < 0.8) {
        warnings.push('crop ' + Math.round((1 - keep) * 100) + '%: ' + path.basename(el.src) + ' @' + sp.id);
      }
    });
  });
}
info.elementsSpreads = elementsMode;
info.elementIds = elementIds.size;
usedPhotos.forEach(function (n, src) { if (n > 1) warnings.push('photo used ' + n + ' times: ' + src); });
var refCount = 0;
usedPhotos.forEach(function (n) { refCount += n; });
info.uniquePhotos = usedPhotos.size;
info.photoRefs = refCount;
info.usedCopyIds = usedCopyIds.size;

var copyIds = new Set();
var drafts = 0;
var emptyText = 0;
(copy.items || []).forEach(function (it) {
  if (copyIds.has(it.id)) errors.push('duplicate copy id: ' + it.id);
  copyIds.add(it.id);
  if (it.status !== 'confirmed') drafts++;
  if (!it.spread) errors.push('copy without spread: ' + it.id);
  if (!String(it.text || '').trim()) { emptyText++; errors.push('empty copy text: ' + it.id); }
  if (!['user', 'ai', 'mixed'].includes(it.source)) errors.push('bad copy source: ' + it.id + ' = ' + it.source);
  if (!usedCopyIds.has(it.id)) errors.push('copy item not used by any element: ' + it.id);
});
usedCopyIds.forEach(function (id) {
  if (!copyIds.has(id)) errors.push('element id without copy item: ' + id);
});
// caption hygiene: no duplicates, no trailing period, not too short
var captionTexts = (copy.items || []).filter(function (it) { return it.role === 'caption'; });
var seenCaps = {};
captionTexts.forEach(function (it) {
  var t = String(it.text || '').trim();
  if (!t) return;
  if (seenCaps[t]) warnings.push('caption duplicated: "' + t + '" (' + seenCaps[t] + ' & ' + it.id + ')');
  else seenCaps[t] = it.id;
  if (/[。！？.!?]$/.test(t)) warnings.push('caption ends with punctuation: ' + it.id + ' "' + t + '"');
  if (t.replace(/[\s，、,]/g, '').length < 4) warnings.push('caption too short: ' + it.id + ' "' + t + '"');
});

// gutter safety: the subject should not sit within 12mm of the fold
if (album.size && album.size.width) {
  var pwmm = Number(album.size.width);
  var spineSafe = Number(album.gutter || 10);
  spreads.forEach(function (sp) {
    (sp.elements || []).forEach(function (el) {
      if (el.type !== 'photo' || !el.focus) return;
      var pageX = el.page === 'spread' ? el.x : (el.page * 0.5 + el.x * 0.5);
      var pageW = el.page === 'spread' ? el.w : el.w * 0.5;
      var subject = pageX + el.focus[0] * pageW;
      var distMm = Math.abs(subject - 0.5) * 2 * pwmm;
      if (distMm < spineSafe) {
        warnings.push('subject ' + Math.round(distMm) + 'mm from the fold (<' + spineSafe + 'mm): ' +
          path.basename(el.src) + ' @' + sp.id);
      }
    });
  });
}

// font subset coverage: every character in the album must exist in the subset
var subsetManifest = path.join(project, 'assets/fonts-subset/manifest.json');
if (fs.existsSync(subsetManifest)) {
  var covered = JSON.parse(fs.readFileSync(subsetManifest, 'utf8')).text || '';
  var set = new Set();
  ['title', 'subtitle', 'date'].forEach(function (k) {
    if (typeof album[k] === 'string') String(album[k]).split('').forEach(function (c) { set.add(c); });
  });
  (copy.items || []).forEach(function (it) { String(it.text || '').split('').forEach(function (c) { set.add(c); }); });
  spreads.forEach(function (sp) {
    (sp.elements || []).forEach(function (el) {
      if (el.type === 'text' && typeof el.text === 'string') String(el.text).split('').forEach(function (c) { set.add(c); });
    });
  });
  var miss = Array.from(set).filter(function (ch) { return covered.indexOf(ch) < 0; });
  if (miss.length) errors.push('fonts-subset 缺 ' + miss.length + ' 个字（会回退系统字体）：' + miss.join(''));
}

// stale output: HTML older than the data it was built from
var dataFiles = ['album.json', 'spreads.json', 'copy.json'].map(function (f) { return metaFile(project, f); });
var newestData = Math.max.apply(null, dataFiles.filter(function (f) { return fs.existsSync(f); }).map(function (f) { return fs.statSync(f).mtimeMs; }));
['album.html', 'index.html', 'print.html'].forEach(function (f) {
  var p = path.join(project, f);
  if (fs.existsSync(p) && fs.statSync(p).mtimeMs < newestData) {
    warnings.push(f + ' is older than the data; re-run render.mjs');
  }
});

info.copyItems = (copy.items || []).length;
info.drafts = drafts;
info.emptyText = emptyText;
if (deliver && drafts) errors.push('draft copy items: ' + drafts);

if (!album.calibration || (album.calibration.reference_count || 0) < 3 || (album.calibration.rules || []).length < 3) {
  errors.push('calibration needs reference_count >= 3 and rules >= 3');
}
if (!album.size || !album.size.width || !album.size.height) errors.push('album.size missing');
if (!album.palette || !album.type) errors.push('album palette/type missing');

function canonical(obj) { return JSON.stringify(obj); }
function digest() {
  var h = crypto.createHash('sha256');
  h.update(canonical(album));
  h.update(canonical(book));
  h.update(canonical(copy));
  return 'sha256:' + h.digest('hex');
}
info.digest = digest();

var reviewPath = metaFile(project, 'review.json');
if (fs.existsSync(reviewPath)) {
  var review = JSON.parse(fs.readFileSync(reviewPath, 'utf8'));
  info.review = true;
  if (review.album_digest !== info.digest) (deliver ? errors : warnings).push('review digest mismatch');
  if (!review.reference_check || !review.reference_check.passed) (deliver ? errors : warnings).push('reference_check not passed');
  if (!Array.isArray(review.checked_pages) || !review.checked_pages.length) (deliver ? errors : warnings).push('review checked_pages empty');
} else {
  info.review = false;
  if (deliver) errors.push('review.json missing');
}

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
function runQA(file) {
  var chrome = findChrome();
  if (!chrome) { warnings.push('chrome not found; browser QA skipped'); return null; }
  if (!fs.existsSync(file)) { errors.push('missing ' + path.basename(file)); return null; }
  var url = pathToFileURL(file).href + '?qa=1';
  var res = spawnSync(chrome, ['--headless', '--no-sandbox', '--disable-gpu', '--dump-dom', '--virtual-time-budget=6000', url], { encoding: 'utf8', timeout: 60000, maxBuffer: 512 * 1024 * 1024 });
  if (res.status !== 0) { warnings.push('browser QA failed: ' + path.basename(file)); return null; }
  var m = res.stdout.match(/<title>QA:([^<]*)<\/title>/);
  if (!m) { warnings.push('QA title missing: ' + path.basename(file)); return null; }
  var json = m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  try { return JSON.parse(json); } catch (e) { warnings.push('QA JSON parse failed'); return null; }
}
var screen = fs.existsSync(path.join(project, 'album.html')) ? path.join(project, 'album.html') : path.join(project, 'index.html');
if (fs.existsSync(screen)) info.screenQA = runQA(screen);
var print = path.join(project, 'print.html');
if (fs.existsSync(print)) info.printQA = runQA(print);
[['screenQA', info.screenQA], ['printQA', info.printQA]].forEach(function (pair) {
  if (pair[1] && pair[1].issues && pair[1].issues.length) {
    pair[1].issues.forEach(function (i) { errors.push(pair[0] + ' ' + i.type + ' ' + (i.spread || '') + ' ' + (i.id || i.src || '')); });
  }
});

function finish() {
  var out = { project: project, deliver: deliver, errors: errors, warnings: warnings, info: info };
  console.log(JSON.stringify(out, null, 2));
  process.exit(errors.length ? 1 : 0);
}
finish();
