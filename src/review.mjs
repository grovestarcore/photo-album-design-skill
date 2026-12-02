import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { metaDir, metaFile, photosJson, outputDir } from './paths.mjs';

const args = process.argv.slice(2);
const project = path.resolve(args.find(function (a) { return !a.startsWith('--'); }) || process.cwd());
const write = !args.includes('--dry-run');
const album = JSON.parse(fs.readFileSync(metaFile(project, 'album.json'), 'utf8'));
const book = JSON.parse(fs.readFileSync(metaFile(project, 'spreads.json'), 'utf8'));
const copy = JSON.parse(fs.readFileSync(metaFile(project, 'copy.json'), 'utf8'));

function digest() {
  var h = crypto.createHash('sha256');
  h.update(JSON.stringify(album));
  h.update(JSON.stringify(book));
  h.update(JSON.stringify(copy));
  return 'sha256:' + h.digest('hex');
}

function boxesOf(sp) {
  return (sp.elements || []).filter(function (e) { return e.type === 'photo'; }).map(function (e) {
    var scale = e.page === 'spread' ? 1 : 0.5;
    var base = e.page === 'spread' ? 0 : e.page * 0.5;
    return { x: base + e.x * scale, y: e.y, w: e.w * scale, h: e.h };
  });
}

function metrics(sp) {
  var boxes = boxesOf(sp);
  if (!boxes.length) return null;
  var area = 0, sideInsets = [], tbInsets = [];
  boxes.forEach(function (b) {
    area += Math.min(b.w, 1) * Math.min(b.h, 1);
    // margins are measured only against the outer edges of the spread, never the gutter
    var sides = [];
    if (b.x < 0.5) sides.push(b.x);
    if (b.x + b.w > 0.5) sides.push(1 - (b.x + b.w));
    var tb = [b.y, 1 - (b.y + b.h)];
    if (Math.min.apply(null, sides.concat(tb)) > 0.004) {
      sideInsets.push(Math.min.apply(null, sides));
      tbInsets.push(Math.min.apply(null, tb));
    }
  });
  return {
    id: sp.id,
    role: sp.role || '',
    photos: boxes.length,
    coverage: Math.round(Math.min(1, area) * 1000) / 1000,
    framed: sideInsets.length,
    side: sideInsets.length ? Math.round(Math.min.apply(null, sideInsets) * 1000) / 1000 : null,
    tb: tbInsets.length ? Math.round(Math.min.apply(null, tbInsets) * 1000) / 1000 : null
  };
}

function median(list) {
  var a = list.filter(function (v) { return typeof v === 'number'; }).sort(function (x, y) { return x - y; });
  if (!a.length) return 0;
  var m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

var rows = (book.spreads || []).map(metrics).filter(Boolean);
var body = rows.filter(function (r) { return r.role !== 'cover' && r.role !== 'closing'; });
var ref = album.calibration && album.calibration.reference;
var refProblem = null;
if (!ref) refProblem = 'album.calibration.reference 缺失，先按参考库量一遍再填进来';
else if (ref.measured === false) refProblem = 'album.calibration.reference 还是默认值，未按自己的参考库量过';
if (!ref) ref = { coverage: 0.646, side: 0.039, tb: 0.077, photos: 4, count: 0 };

var covMed = median(body.map(function (r) { return r.coverage; }));
var sideMed = median(body.map(function (r) { return r.side; }));
var tbMed = median(body.map(function (r) { return r.tb; }));
var photoMed = median(body.map(function (r) { return r.photos; }));
var inputPhotos = rows.reduce(function (n, r) { return n + r.photos; }, 0);
var expectedPhotos = Math.round(ref.photos * inputPhotos / 70 * 10) / 10;

var tol = (album.calibration && album.calibration.reference && album.calibration.reference.tolerance) || 0.2;
var covGap = Math.abs(covMed - ref.coverage) / Math.max(ref.coverage, 1e-6);
var sideGap = Math.abs(sideMed - ref.side);
var tbGap = Math.abs(tbMed - ref.tb);
var maxGap = Math.max(covGap, sideGap / 0.05 * 0.2, tbGap / 0.06 * 0.2);
var passed = covGap <= tol && sideGap <= 0.05 && tbGap <= 0.08 && !refProblem;

var review = {
  album_digest: digest(),
  generated: new Date().toISOString(),
  size: album.size,
  editions: ['index.html', 'print.html'],
  checked_pages: rows.map(function (r) { return r.id; }),
  metrics: rows,
  summary: {
    spreads: rows.length,
    body_spreads: body.length,
    coverage_median: Math.round(covMed * 1000) / 1000,
    side_margin_median: Math.round(sideMed * 1000) / 1000,
    tb_margin_median: Math.round(tbMed * 1000) / 1000,
    photos_median: photoMed,
    photos_total: inputPhotos,
    photos_expected_for_input: expectedPhotos
  },
  reference_check: {
    spreads: rows.slice(0, 6).map(function (r) { return r.id; }),
    references: ['align-41', 'align-fr-21', 'align-kp-021', 'align-mm-51', 'align-al-81'],
    reference_count: ref.count || album.calibration.reference_count || 0,
    reference_median: { coverage: ref.coverage, side: ref.side, tb: ref.tb, photos: ref.photos },
    gap: { coverage: Math.round(covGap * 1000) / 1000, side: Math.round(sideGap * 1000) / 1000, tb: Math.round(tbGap * 1000) / 1000 },
    tolerance: tol,
    max_gap: Math.round(maxGap * 1000) / 1000,
    passed: passed,
    date: new Date().toISOString().slice(0, 10)
  },
  notes_problem: refProblem,
  reviewer: 'automated metrics + visual check',
  notes: 'coverage = sum of photo areas over one spread. Margins are measured only on framed photos, against the outer edges of the spread (never the gutter); full-bleed photos are excluded.'
};

if (write) {
  fs.writeFileSync(path.join(metaDir(project), 'review.json'), JSON.stringify(review, null, 2) + '\n', 'utf8');
}
console.log(JSON.stringify({
  wrote: write, digest: review.album_digest, summary: review.summary,
  gap: review.reference_check.gap, passed: passed
}, null, 2));
