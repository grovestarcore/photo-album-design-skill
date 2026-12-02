import fs from 'node:fs';
import path from 'node:path';
import { metaDir, metaFile, photosJson, outputDir } from './paths.mjs';

const args = process.argv.slice(2);
const project = path.resolve(args.find(function (a) { return !a.startsWith('--'); }) || '.');
const album = JSON.parse(fs.readFileSync(metaFile(project, 'album.json'), 'utf8'));
const book = JSON.parse(fs.readFileSync(metaFile(project, 'spreads.json'), 'utf8'));
const photos = (function () {
  const f = photosJson(project);
  return JSON.parse(fs.readFileSync(f, 'utf8')).photos || [];
})();
const meta = {};
photos.forEach(function (p) { meta[p.file] = p; });

const pw = Number(album.size.width);
const ph = Number(album.size.height);
const gutter = Number(album.gutter || 10);
const pureTextMax = Number(album.pureTextMax != null ? album.pureTextMax : 2);
const issues = [];
const pureText = [];
const layoutSigs = [];

function boxAspect(el) {
  return (el.w * pw) / (el.h * ph);
}
function visible(el, p) {
  const ba = boxAspect(el);
  const pa = p.ratio || 1;
  const vfX = Math.min(1, ba / pa);
  const vfY = Math.min(1, pa / ba);
  return { vfX: vfX, vfY: vfY, keep: vfX * vfY, ba: ba, pa: pa };
}

book.spreads.forEach(function (sp) {
  const per = { 0: [], 1: [] };
  const texts = { 0: 0, 1: 0 };
  (sp.elements || []).forEach(function (el) {
    if (el.type === 'photo') {
      const name = path.basename(el.src);
      const p = meta[name];
      if (el.page === 'spread') { per[0].push({ el: el, p: p, name: name }); per[1].push({ el: el, p: p, name: name }); }
      else if (per[el.page]) per[el.page].push({ el: el, p: p, name: name });
      if (!p) { issues.push({ spread: sp.id, page: el.page, kind: 'no-metadata', detail: name }); return; }
      const shortMm = Math.min(el.w * pw, el.h * ph);
      if (shortMm < 40) issues.push({ spread: sp.id, page: el.page, kind: 'tiny-photo', detail: name + ' ' + Math.round(shortMm) + 'mm' });
      const v = visible(el, p);
      if (el.crop || el.fit === 'contain') return;   // deliberate crop / letterbox, subject verified by crop_check.py
      if (v.keep < 0.80) issues.push({ spread: sp.id, page: el.page, kind: 'crop', detail: name + ' keep ' + v.keep.toFixed(2) });
      if (!el.focus) { issues.push({ spread: sp.id, page: el.page, kind: 'no-focus', detail: name }); return; }
      const fx = el.focus[0], fy = el.focus[1] || 0.5;
      const mx = (1 - v.vfX) / 2 + 0.015;
      const my = (1 - v.vfY) / 2 + 0.015;
      if (v.vfX < 1 && (fx < mx || fx > 1 - mx)) issues.push({ spread: sp.id, page: el.page, kind: 'subject-cut-x', detail: name + ' focus ' + fx.toFixed(2) + ' window ' + mx.toFixed(2) + '..' + (1 - mx).toFixed(2) });
      if (v.vfY < 1 && (fy < my || fy > 1 - my)) issues.push({ spread: sp.id, page: el.page, kind: 'subject-cut-y', detail: name + ' focus ' + fy.toFixed(2) });
      const subjX = el.page === 'spread' ? el.x + el.focus[0] * el.w : el.page * 0.5 + (el.x + el.focus[0] * el.w) * 0.5;
      const dist = Math.abs(subjX - 0.5) * 2 * pw;
      if (dist < gutter) issues.push({ spread: sp.id, page: el.page, kind: 'gutter', detail: name + ' ' + Math.round(dist) + 'mm' });
    }
    if (el.type === 'text') texts[el.page] = (texts[el.page] || 0) + 1;
  });

  [0, 1].forEach(function (pg) {
    const list = per[pg] || [];
    if (!list.length && !texts[pg]) issues.push({ spread: sp.id, page: pg, kind: 'blank-page', detail: '' });
    const contentText = (sp.elements || []).filter(function (e) {
      return e.type === 'text' && e.page === pg && ['micro', 'folio'].indexOf(e.style) < 0;
    }).map(function (e) { return String(e.text || ''); }).join('').replace(/[\s·.、]/g, '').length;
    if (!list.length && contentText < 4) issues.push({ spread: sp.id, page: pg, kind: 'blank-page', detail: 'no photo, ' + contentText + ' content chars' });
    if (!list.length && contentText >= 4 && sp.role !== 'cover' && sp.role !== 'closing') {
      pureText.push({ spread: sp.id, page: pg, role: sp.role || '' });
    }
    const area = list.reduce(function (s, x) { return s + x.el.w * x.el.h; }, 0);
    // a plate page is a small picture plus a quote: the white space is the design
    const sparseLimit = sp.role === 'chapter' ? 0.12
      : (sp.layout === 'plate' ? 0.10 : (list.length >= 3 ? 0.24 : 0.28));
    if (list.length && area < sparseLimit) issues.push({ spread: sp.id, page: pg, kind: 'sparse', detail: 'photo area ' + area.toFixed(2) });
    if (list.length > 4) issues.push({ spread: sp.id, page: pg, kind: 'too-many', detail: String(list.length) });
    const names = list.map(function (x) { return x.name; });
    const dup = names.filter(function (n, i) { return names.indexOf(n) !== i; });
    if (dup.length) issues.push({ spread: sp.id, page: pg, kind: 'duplicate-photo', detail: dup.join(',') });
    // a single-photo content page must carry a caption; cover, closing and
    // chapter title pages are exempt because they already carry display text
    const textsOnPage = (sp.elements || []).filter(function (e) { return e.type === 'text' && e.page === pg; });
    const hasCaption = textsOnPage.some(function (e) { return e.style === 'caption'; });
    const hasTitleText = textsOnPage.some(function (e) { return e.style === 'chapter' || e.style === 'display'; });
    const exemptRole = sp.role === 'cover' || sp.role === 'closing';
    const spreadHasCaption = (sp.elements || []).some(function (e) { return e.type === 'text' && e.style === 'caption'; });
    if (list.length >= 1 && !spreadHasCaption && !hasTitleText && !exemptRole) {
      issues.push({ spread: sp.id, page: pg, kind: 'missing-caption',
                    detail: (list.length === 1 ? list[0].name : list.length + ' photos') });
    }

    const groups = list.map(function (x) { return x.p && x.p.group; }).filter(function (g) { return g != null; });
    if (new Set(groups).size !== groups.length) issues.push({ spread: sp.id, page: pg, kind: 'similar-pair', detail: 'group ' + groups.join('/') });
  });
  layoutSigs.push([0, 1].map(function (pg) {
    return per[pg].map(function (x) {
      return [x.el.x.toFixed(2), x.el.y.toFixed(2), x.el.w.toFixed(2), x.el.h.toFixed(2)].join(',');
    }).sort().join(';');
  }).join('|'));
});

// page count should follow the photo count: about one page per two photos
const targetPages = Number(album.targetPages || Math.round((photos.length * 2 / 3) / 2) * 2);
const pageCount = book.spreads.length * 2;
if (photos.length && Math.abs(pageCount - targetPages) > targetPages * 0.15) {
  issues.push({ spread: '', page: '', kind: 'page-count',
                detail: pageCount + ' pages vs target ' + targetPages + ' (photos ' + photos.length + ')' });
}

// three spreads in a row with the same slot geometry means the book is running one template
let run = 1;
for (let i = 1; i < layoutSigs.length; i++) {
  if (layoutSigs[i] && layoutSigs[i] === layoutSigs[i - 1]) run++;
  else run = 1;
  if (run >= 3) {
    issues.push({ spread: book.spreads[i].id, page: '', kind: 'layout-repeat',
                  detail: 'same slot geometry for ' + run + ' spreads' });
  }
}

// a chapter page without a picture reads as a title sheet, not a spread: always flag it
pureText.filter(function (p) { return p.role === 'chapter'; }).forEach(function (p) {
  issues.push({ spread: p.spread, page: p.page, kind: 'chapter-text-only',
                detail: 'chapter text page has no photo; add a second chapter photo' });
});
// quiet pages are allowed, but only a couple per book
if (pureText.length > pureTextMax) {
  pureText.slice(pureTextMax).forEach(function (p) {
    issues.push({ spread: p.spread, page: p.page, kind: 'text-only',
                  detail: pureText.length + ' text-only pages, max ' + pureTextMax });
  });
}

function copyText(id) { return null; }
const summary = issues.reduce(function (acc, i) { acc[i.kind] = (acc[i.kind] || 0) + 1; return acc; }, {});
fs.mkdirSync(path.join(project, 'review'), { recursive: true });
fs.writeFileSync(path.join(project, 'review', 'pages.json'), JSON.stringify({ spreads: book.spreads.length, issues: issues, summary: summary }, null, 2) + '\n');
console.log(JSON.stringify({ spreads: book.spreads.length, issues: issues.length, summary: summary }, null, 2));
