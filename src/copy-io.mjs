import fs from 'node:fs';
import path from 'node:path';
import { metaFile } from './paths.mjs';

const args = process.argv.slice(2);
const project = path.resolve(args.find(function (a) { return !a.startsWith('--'); }) || process.cwd());
const mode = args.includes('--export') ? 'export' : args.includes('--import') ? 'import' : null;
if (!mode) { console.error('usage: node src/copy-io.mjs <album-dir> --export|--import'); process.exit(1); }

const copyPath = metaFile(project, 'copy.json');
const copy = JSON.parse(fs.readFileSync(copyPath, 'utf8'));
const csvPath = path.join(project, 'copy-review.csv');
const mdPath = path.join(project, 'copy.md');

function q(v) {
  var s = String(v == null ? '' : v);
  if (/[",\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}
function parseCSV(text) {
  var rows = [], row = [], cur = '', inQ = false;
  for (var i = 0; i < text.length; i++) {
    var c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQ = false;
      else cur += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
  }
  if (cur.length || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(function (r) { return r.some(function (v) { return v !== ''; }); });
}
function exportAll() {
  var head = ['id', 'spread', 'role', 'source', 'status', 'text'];
  var lines = [head.join(',')];
  copy.items.forEach(function (it) {
    lines.push([it.id, it.spread, it.role, it.source, it.status, it.text].map(q).join(','));
  });
  fs.writeFileSync(csvPath, lines.join('\n') + '\n', 'utf8');

  var bySpread = {};
  copy.items.forEach(function (it) { (bySpread[it.spread] || (bySpread[it.spread] = [])).push(it); });
  var md = ['# 文案确认', ''];
  Object.keys(bySpread).sort().forEach(function (sp) {
    md.push('## ' + sp);
    md.push('');
    bySpread[sp].forEach(function (it) {
      md.push('- [' + it.status + '] ' + it.id + '（' + it.role + ' / ' + it.source + '）');
      md.push('  ' + String(it.text).replace(/\n/g, '\n  '));
    });
    md.push('');
  });
  fs.writeFileSync(mdPath, md.join('\n'), 'utf8');
  console.log(JSON.stringify({ exported: copy.items.length, csv: csvPath, md: mdPath }, null, 2));
}
function importAll() {
  var rows = parseCSV(fs.readFileSync(csvPath, 'utf8'));
  var head = rows.shift();
  var want = ['id', 'spread', 'role', 'source', 'status', 'text'];
  if (head.join(',') !== want.join(',')) throw new Error('bad header: ' + head.join(','));
  var map = new Map(copy.items.map(function (i) { return [i.id, i]; }));
  var seen = new Set(), diff = [];
  rows.forEach(function (r, idx) {
    if (r.length !== 6) throw new Error('row ' + (idx + 2) + ' has ' + r.length + ' fields');
    var id = r[0], spread = r[1], role = r[2], source = r[3], status = r[4], text = r[5];
    var it = map.get(id);
    if (!it) throw new Error('unknown id: ' + id);
    if (seen.has(id)) throw new Error('duplicate id: ' + id);
    seen.add(id);
    if (it.spread !== spread || it.role !== role) throw new Error('cannot change spread/role: ' + id);
    if (!['draft', 'confirmed'].includes(status)) throw new Error('bad status: ' + id);
    var before = { text: it.text, status: it.status };
    if (text !== it.text) {
      it.text = text;
      it.status = 'draft';
      it.editedByUser = true;
      diff.push({ id: id, field: 'text', from: before.text, to: text, status: 'draft' });
    } else if (status !== it.status) {
      it.status = status;
      diff.push({ id: id, field: 'status', from: before.status, to: status });
    }
  });
  copy.items.forEach(function (it) {
    if (!seen.has(it.id)) diff.push({ id: it.id, field: 'missing', from: it.status, to: 'draft' });
  });
  fs.writeFileSync(copyPath, JSON.stringify(copy, null, 2) + '\n', 'utf8');
  var reviewDir = path.join(project, 'review');
  fs.mkdirSync(reviewDir, { recursive: true });
  fs.writeFileSync(path.join(reviewDir, 'copy-diff.json'), JSON.stringify(diff, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ imported: rows.length, changed: diff.length, diff: diff }, null, 2));
}

try {
  if (mode === 'export') exportAll();
  else importAll();
} catch (e) {
  console.error('copy-io: ' + e.message);
  process.exit(1);
}