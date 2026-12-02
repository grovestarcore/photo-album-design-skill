import fs from 'node:fs';
import path from 'node:path';
import { metaDir, metaFile, photosJson, outputDir } from './paths.mjs';

const args = process.argv.slice(2);
const project = path.resolve(args.find(function (a) { return !a.startsWith('--'); }) || process.cwd());
const opt = function (name, def) {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
};
const caliper = Number(opt('caliper', 0.15));          // mm per sheet
const binding = opt('binding', 'perfect');              // perfect | layflat
const signature = Number(opt('signature', 16));         // sheets per signature (creep)

const album = JSON.parse(fs.readFileSync(metaFile(project, 'album.json'), 'utf8'));
const book = JSON.parse(fs.readFileSync(metaFile(project, 'spreads.json'), 'utf8'));
const spreads = book.spreads.length;
const pages = spreads * 2;
const sheets = pages / 2;
const trimW = Number(album.size.width);
const trimH = Number(album.size.height);
const bleed = Number((album.print && album.print.bleed) || 3);
const spine = Math.round(sheets * caliper * 100) / 100;

const creep = [];
let pos = 0;
for (let s = 0; s < spreads; s++) {
  const sheet = Math.floor(s / 2);
  const inSig = sheet % signature;
  const sigStart = Math.floor(sheet / signature) * signature;
  const sheetsInSig = Math.min(signature, sheets - sigStart);
  const remaining = Math.max(0, sheetsInSig - inSig - 1);
  const shift = binding === 'layflat' ? 0 : Math.round(remaining * caliper * 100) / 100;
  creep.push({ spread: s + 1, sheet: sheet + 1, shiftMm: shift });
}

const spec = {
  trim: { width: trimW, height: trimH, unit: 'mm' },
  bleed,
  safe: Number(album.safe || 8),
  gutter: Number(album.gutter || 10),
  pages,
  sheets,
  paper: { caliper, gsm: Number(opt('gsm', 200)) },
  binding,
  signature,
  spineMm: spine,
  boardMm: Number(opt('board', 2.5)),
  coverSize: {
    width: Math.round((trimW * 2 + spine + 2 * bleed + 2 * 10) * 10) / 10,
    height: Math.round((trimH + 2 * bleed + 2 * 10) * 10) / 10
  },
  creep,
  notes: [
    'spine = sheets x caliper; confirm with the printer before imposing',
    'creep values are the inner shift to apply per spread; layflat binding ignores them',
    'cover size includes 10mm wrap on each side'
  ]
};

const reviewDir = path.join(project, 'review');
fs.mkdirSync(reviewDir, { recursive: true });
fs.writeFileSync(path.join(project, 'print-spec.json'), JSON.stringify(spec, null, 2) + '\n', 'utf8');

const md = ['# 印刷参数', '',
  '| 项 | 值 |', '| --- | --- |',
  '| 成品 | ' + trimW + ' x ' + trimH + ' mm |',
  '| 出血 | ' + bleed + ' mm |',
  '| 页数 / 印张 | ' + pages + ' / ' + sheets + ' |',
  '| 纸张 | ' + spec.paper.gsm + 'g，' + caliper + ' mm/张 |',
  '| 装订 | ' + binding + ' |',
  '| 书脊 | **' + spine + ' mm** |',
  '| 封面展开（含包边 10mm） | ' + spec.coverSize.width + ' x ' + spec.coverSize.height + ' mm |',
  '', '## 爬移（内边距补偿）', '',
  '| 跨页 | 印张 | 内移 mm |', '| --- | --- | --- |'];
creep.forEach(function (c) { md.push('| ' + c.spread + ' | ' + c.sheet + ' | ' + c.shiftMm + ' |'); });
md.push('', '> 爬移由印厂按实际纸张和装订方式复核；无线胶装按上表，锁线胶装约为一半。');
fs.writeFileSync(path.join(reviewDir, 'print-spec.md'), md.join('\n') + '\n', 'utf8');

console.log(JSON.stringify({ spineMm: spine, pages: pages, cover: spec.coverSize, binding: binding }, null, 2));