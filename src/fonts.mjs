import fs from 'node:fs';
import path from 'node:path';
import { metaDir, metaFile, photosJson, outputDir } from './paths.mjs';

const args = process.argv.slice(2);
const project = path.resolve(args.find(function (a) { return !a.startsWith('--'); }) || '.');
const flag = function (name) {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : null;
};

const skillRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const catalog = JSON.parse(fs.readFileSync(path.join(skillRoot, 'assets/fonts/catalog.json'), 'utf8'));

// what each genre should feel like; the picker scores fonts against these moods
const GENRES = {
  wedding:     { moods: { elegant: 3, romantic: 3, classic: 2, quiet: 2 }, accent: 'ceremonial' },
  growth:      { moods: { warm: 3, gentle: 3, handwritten: 2, readable: 2 }, accent: 'literary' },
  graduation:  { moods: { modern: 3, editorial: 3, bold: 2, clean: 2 }, accent: null },
  anniversary: { moods: { classic: 3, timeless: 2, literary: 2, warm: 1, chinese: 1 }, accent: 'literary' },
  pet:         { moods: { playful: 3, round: 3, friendly: 2, modern: 1 }, accent: null },
  portrait:    { moods: { quiet: 3, elegant: 2, fashion: 2, "high-contrast": 2, artistic: 1 }, accent: 'artistic' }
};

const score = function (font, moods) {
  let s = 0;
  (font.mood || []).forEach(function (m) { s += moods[m] || 0; });
  return s;
};

const pick = function (role, moods, exclude) {
  const cands = catalog.fonts
    .filter(function (f) { return (f.roles || []).includes(role) && !(exclude || []).includes(f.family); })
    .map(function (f) { return { font: f, s: score(f, moods) }; })
    .sort(function (a, b) { return b.s - a.s; });
  return cands.length ? cands[0].font : null;
};

const genre = flag('suggest');
if (genre) {
  const spec = GENRES[genre];
  if (!spec) {
    console.error('unknown genre: ' + genre + ' (have: ' + Object.keys(GENRES).join(', ') + ')');
    process.exit(2);
  }
  const han = pick('han', spec.moods);
  const best = function (roles) {
    const list = catalog.fonts
      .filter(function (f) { return (f.roles || []).some(function (r) { return roles.includes(r); }); })
      .map(function (f) { return { font: f, s: score(f, spec.moods) }; })
      .sort(function (a, b) { return b.s - a.s; });
    return list[0] && list[0].s > 0 ? list[0] : null;
  };
  const disp = best(['latin-display']);
  const body = best(['latin']);
  const latin = (disp && body) ? (body.s > disp.s ? body.font : disp.font) : ((disp || body) || {}).font || null;
  const label = pick('label', spec.moods, [han && han.family, latin && latin.family]);
  const accent = spec.accent ? catalog.fonts.find(function (f) {
    return (f.roles || []).includes('han-accent') && (f.mood || []).includes(spec.accent);
  }) : null;

  const out = {
    genre: genre,
    moods: Object.keys(spec.moods).sort(function (a, b) { return spec.moods[b] - spec.moods[a]; }),
    fonts: [[han, 'han'], [latin, 'latin'], [label, 'label']].filter(function (x) { return x[0]; })
      .map(function (x) {
        return { family: x[0].family, file: x[0].file, role: x[1], style: x[0].style, why: x[0].mood.join('/') };
      }),
    accent: accent ? { family: accent.family, file: accent.file, use: '只做单字或落款' } : null,
    album_json: {
      fonts: [han, latin, label].filter(Boolean).map(function (f) {
        return { family: f.family, file: f.file, weight: f.weight };
      })
    }
  };
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}


// --- automatic choice from the album's own material ---
const autoAlbum = flag('auto');
if (autoAlbum) {
  const dir = path.resolve(autoAlbum);
  const albumJ = JSON.parse(fs.readFileSync(metaFile(dir, 'album.json'), 'utf8'));
  let photos = [];
  let copy = [];
  try { photos = JSON.parse(fs.readFileSync(photosJson(dir), 'utf8')).photos || []; } catch (e) {}
  try { copy = JSON.parse(fs.readFileSync(metaFile(dir, 'copy.json'), 'utf8')).items || []; } catch (e) {}

  const avg = function (arr) { return arr.length ? arr.reduce(function (a, b) { return a + b; }, 0) / arr.length : 0; };
  const luma = avg(photos.map(function (p) { return p.luma || 0.5; }));
  const sat = avg(photos.map(function (p) { return p.saturation || 0.4; }));
  const warm = avg(photos.map(function (p) { return p.warmth || 0; }));
  const contrast = avg(photos.map(function (p) { return p.contrast || 0.4; }));
  const portraitShare = photos.length ? photos.filter(function (p) { return p.orientation === 'portrait'; }).length / photos.length : 0;
  const copyLen = avg(copy.filter(function (c) { return ['body', 'subtitle', 'quote', 'caption'].includes(c.role); }).map(function (c) { return c.text.length; }));
  const chapters = new Set(JSON.parse(fs.readFileSync(metaFile(dir, 'spreads.json'), 'utf8')).spreads.map(function (s) { return s.chapter; }).filter(Boolean)).size;

  const moods = {};
  const bump = function (k, v) { moods[k] = (moods[k] || 0) + v; };
  const why = [];

  if (luma < 0.40) { bump('quiet', 3); bump('elegant', 2); why.push('照片偏暗（luma ' + luma.toFixed(2) + '）→ 安静、克制'); }
  else if (luma > 0.62) { bump('clean', 2); bump('modern', 2); why.push('照片偏亮（luma ' + luma.toFixed(2) + '）→ 干净、现代'); }
  if (sat > 0.45) { bump('classic', 2); bump('ceremonial', 1); why.push('饱和度高（' + sat.toFixed(2) + '）→ 庄重、仪式感'); }
  if (warm > 0.03) { bump('warm', 2); bump('romantic', 1); }
  else if (warm < -0.03) { bump('quiet', 1); bump('editorial', 1); why.push('整体偏冷（warmth ' + warm.toFixed(2) + '）→ 冷调编辑感'); }
  if (contrast > 0.55) { bump('high-contrast', 2); bump('fashion', 1); why.push('反差大（' + contrast.toFixed(2) + '）→ 强对比标题'); }
  if (portraitShare > 0.55) { bump('elegant', 1); bump('fashion', 1); why.push('竖图为主（' + Math.round(portraitShare * 100) + '%）→ 肖像感'); }
  if (copyLen > 24) { bump('readable', 3); bump('literary', 2); why.push('文案偏长（均 ' + copyLen.toFixed(0) + ' 字）→ 可读性优先'); }
  else if (copyLen > 0 && copyLen < 10) { bump('quiet', 2); bump('literary', 1); why.push('文案很短（均 ' + copyLen.toFixed(0) + ' 字）→ 留白、诗性'); }
  if (chapters >= 6) { bump('editorial', 1); }

  const g = GENRES[albumJ.genre] || GENRES.wedding;
  Object.keys(g.moods).forEach(function (k) { bump(k, g.moods[k]); });

  const bestOf = function (roles, exclude) {
    const list = catalog.fonts
      .filter(function (f) { return (f.roles || []).some(function (r) { return roles.includes(r); }); })
      .filter(function (f) { return !(exclude || []).includes(f.family); })
      .map(function (f) { return { font: f, s: score(f, moods) }; })
      .sort(function (a, b) { return b.s - a.s; });
    return list[0] || null;
  };

  const han = bestOf(['han']);
  const disp = bestOf(['latin-display']);
  const body = bestOf(['latin']);
  const latin = (disp && body) ? (body.s > disp.s ? body : disp) : (disp || body);
  const label = bestOf(['label'], [han.font.family, latin.font.family]);
  const accentRank = catalog.fonts
    .filter(function (f) { return (f.roles || []).includes('han-accent'); })
    .map(function (f) { return { font: f, s: score(f, moods) }; })
    .sort(function (a, b) { return b.s - a.s; });
  const accent = (g.accent && accentRank.length && accentRank[0].s > 0) ? accentRank[0].font : null;


  // --- token level assignment: every type token gets the family its role needs ---
  const ROLES = {
    display: 'han-display', chapter: 'han-display', subtitle: 'han-body',
    quote: 'han-body', body: 'han-body', caption: 'han-body',
    label: 'label', micro: 'label', folio: 'label', latin: 'latin'
  };
  const wantAccentDisplay = ['wedding', 'anniversary', 'portrait'].includes(albumJ.genre) &&
    accent && String(albumJ.title || '').length <= 5;

  const hanFam = han.font.family;
  const latinFam = latin.font.family;
  const labelFam = label.font.family;
  const accentFam = wantAccentDisplay ? accent.family : null;

  const tokenFont = function (token) {
    const role = ROLES[token] || 'han-body';
    if (role === 'label') return labelFam;
    if (role === 'latin') return latinFam;
    if (role === 'han-display' && accentFam && (token === 'display' || token === 'chapter')) return accentFam;
    return hanFam;
  };
  const tokenWeight = function (token) {
    if (token === 'display') return accentFam ? 400 : 260;
    if (token === 'chapter') return 300;
    return 400;
  };

  const picked = [han, latin, label].map(function (x) {
    return { family: x.font.family, file: x.font.file, weight: x.font.weight, score: x.s, style: x.font.style };
  });

  const result = {
    album: path.basename(dir),
    genre: albumJ.genre,
    signals: {
      photos: photos.length, luma: Number(luma.toFixed(2)), saturation: Number(sat.toFixed(2)),
      warmth: Number(warm.toFixed(3)), contrast: Number(contrast.toFixed(2)),
      portrait_share: Number(portraitShare.toFixed(2)), copy_avg_len: Number(copyLen.toFixed(1)), chapters: chapters
    },
    derived_moods: Object.keys(moods).sort(function (a, b) { return moods[b] - moods[a]; })
      .map(function (k) { return k + ':' + moods[k]; }),
    reasons: why,
    fonts: picked,
    accent: accent ? { family: accent.family, file: accent.file } : null
  };

  if (args.includes('--write')) {
    const families = picked.slice();
    if (accentFam) {
      const a = catalog.fonts.find(function (f) { return f.family === accentFam; });
      families.push({ family: a.family, file: a.file, weight: a.weight, score: null, style: a.style });
    }
    albumJ.fonts = families.map(function (f) { return { family: f.family, file: f.file, weight: f.weight }; });
    albumJ.type = albumJ.type || {};
    if (!albumJ.type.latin) albumJ.type.latin = { font: latinFam, size: 40, leading: 1.1, tracking: 0.08, weight: 300 };
    ['display','chapter','subtitle','quote','body','caption','label','micro','folio','latin'].forEach(function (t) {
      if (!albumJ.type[t]) return;
      albumJ.type[t].font = tokenFont(t);
      if (tokenWeight(t) !== 400 || t === 'display') albumJ.type[t].weight = tokenWeight(t);
    });
    albumJ.fontDecision = {
      auto: true, moods: result.derived_moods, reasons: why,
      tokens: Object.keys(albumJ.type).reduce(function (acc, k) { acc[k] = albumJ.type[k].font; return acc; }, {})
    };
    fs.writeFileSync(metaFile(dir, 'album.json'), JSON.stringify(albumJ, null, 2) + '\n', 'utf8');
    result.written = true;
    result.tokens = albumJ.fontDecision.tokens;
  }
  console.log(JSON.stringify(result, null, 2));
  process.exit(0);
}

// --- validation of an existing album ---
let album;
try {
  album = JSON.parse(fs.readFileSync(metaFile(project, 'album.json'), 'utf8'));
} catch (e) {
  console.error('cannot read album.json in ' + project);
  process.exit(2);
}
const declared = album.fonts || [];
const problems = [];
const warnings = [];
const families = declared.map(function (f) { return f.family; });

const accentFamilies = declared.filter(function (f) {
  const hit = catalog.fonts.find(function (c) { return c.file === f.file; });
  return hit && (hit.roles || []).includes('han-accent') &&
    !(hit.roles || []).some(function (r) { return r === 'han' || r === 'latin' || r === 'label'; });
}).map(function (f) { return f.family; });
const mainCount = declared.length - accentFamilies.length;
if (mainCount > 3) warnings.push('declared ' + mainCount + ' main fonts (>3): ' + families.join(', '));
if (new Set(families).size !== families.length) problems.push('duplicate family in album.fonts');

declared.forEach(function (f) {
  const hit = catalog.fonts.find(function (c) { return c.file === f.file; });
  if (!hit) warnings.push('font file not in catalog: ' + f.file + ' (' + f.family + ')');
  else if (hit.family !== f.family) problems.push('family/file mismatch: ' + f.family + ' vs ' + hit.family);
  const p1 = path.join(project, f.file);
  const p2 = path.join(skillRoot, f.file);
  if (!fs.existsSync(p1) && !fs.existsSync(p2)) problems.push('missing font file: ' + f.file);
});

const used = new Set();
Object.keys(album.type || {}).forEach(function (k) {
  const fam = album.type[k].font;
  if (fam && families.length && !families.includes(fam)) problems.push('type."' + k + '" uses undeclared family: ' + fam);
  if (fam) used.add(fam);
});

const displayFam = album.type && album.type.display && album.type.display.font;
const bodyFam = album.type && (album.type.body || album.type.quote) && (album.type.body || album.type.quote).font;
if (displayFam && bodyFam && displayFam === bodyFam) {
  const dw = album.type.display.weight;
  const bw = (album.type.body || album.type.quote).weight;
  if (String(dw) === String(bw)) warnings.push('display and body share "' + displayFam + '" at the same weight');
}

console.log(JSON.stringify({
  fonts: declared.map(function (f) { return f.family + ' (' + path.basename(f.file) + ')'; }),
  used_by_tokens: Array.from(used),
  unlisted_roles: declared.filter(function (f) {
    const hit = catalog.fonts.find(function (c) { return c.file === f.file; });
    return hit && !(hit.roles || []).some(function (r) { return r !== 'han-accent'; });
  }).length,
  problems: problems,
  warnings: warnings
}, null, 2));
if (problems.length) process.exit(1);