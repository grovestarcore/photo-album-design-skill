import fs from 'node:fs';
import path from 'node:path';

/** Design data lives in <album>/meta (new layout) or <album> (old layout). */
export function metaDir(project) {
  const m = path.join(project, 'meta');
  return fs.existsSync(m) ? m : project;
}

export function metaFile(project, name) {
  const p = path.join(metaDir(project), name);
  return fs.existsSync(p) ? p : path.join(project, name);
}

/** photos.json is shared: <project>/../../_shared/photos.json or next to the album. */
export function photosJson(project) {
  const cands = [
    path.join(project, '..', '_shared', 'photos.json'),
    path.join(project, '..', '..', '_shared', 'photos.json'),
    path.join(path.dirname(project), 'photos.json'),
    path.join(project, 'photos.json')
  ];
  for (const p of cands) if (fs.existsSync(p)) return p;
  return cands[0];
}

/** Delivery artefacts go to <album>/output when it exists. */
export function outputDir(project) {
  const o = path.join(project, 'output');
  if (fs.existsSync(o)) return o;
  // new layout (meta/ present) always keeps delivery artefacts in output/
  if (fs.existsSync(path.join(project, 'meta'))) {
    fs.mkdirSync(o, { recursive: true });
    return o;
  }
  return project;
}
