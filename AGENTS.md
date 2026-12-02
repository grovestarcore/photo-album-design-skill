# AGENTS.md

Guidance for AI coding agents and automation working in this repository.

## What this is

`photo-album-design-skill` is an AGPL-3.0 design system and CLI toolkit for
turning a photo set into a photo album in nine trim sizes. It produces:

- screen HTML (`album.html`, embedded photos + font subsets)
- print HTML (`print.html`, full images + bleed + crop marks)
- customer PDF (`album.pdf`) and print PDF (`print.pdf`)
- 300dpi page PNGs and spread PNGs

The full design rules live in [SKILL.md](SKILL.md); directory rules in
[references/directory-layout.md](references/directory-layout.md).

## Install

```bash
python3 -m pip install -r requirements.txt
npm --prefix tools/pdf install
```

Requires Node 20+, Python 3.10+, Chrome/Chromium (or `CHROME_PATH`).
Face/body detection additionally requires macOS and:

```bash
bash tools/build_facebox.sh
```

The compiled `tools/facebox` binary is intentionally ignored; do not commit it.

## Verify

```bash
npm test                 # smoke test: syntax, layout, analyze, fonts, render, export, QA helpers
```

Do not mark work complete if `npm test` fails.

## Build one album

```bash
python3 src/layout.py init albums/demo --photos /path/to/photos
python3 src/analyze_photos.py albums/demo/_shared/photos/sources \
  -o albums/demo/_shared/photos.json \
  --sheet albums/demo/_shared/overview.jpg
# write book.json + tools/build_all.sh for that project (see SKILL.md)
cd albums/demo && bash tools/build_all.sh
```

## Long-running work

300dpi export of a 30-page album takes 1–2 minutes per size. Do not run all
27 exports in one blocking tool call and wait for it: the harness caps a single
wait at 10 minutes.

- Build/export **one size per job** (or at most one album).
- Start it in the background and poll with a non-blocking status check.
- Use `build_all.sh <album> --only <size>` for builds.
- Use `export_one.sh <album> <size>` for a single size export.
- Only wait when the remaining time is known to be under the cap.

## Hard constraints

- Never put client photos or client album outputs in this repository.
- `photos/sources` must be real copies, never symlinks.
- Do not commit `assets/fonts-subset/`; it is generated per build.
- Do not relicense fonts: they are SIL OFL-1.1, not AGPL.
- Keep `LICENSE`, `NOTICE` and `THIRD_PARTY_NOTICES.md` intact.
- PDF/PNG export uses Chromium; no MuPDF dependency.
- Tests and CI must stay green.

## Key files

| Path | Purpose |
| --- | --- |
| `src/render.mjs` | screen/print HTML renderer |
| `src/export.mjs` | PDF and 300dpi PNG export |
| `src/layout.py` | project layout init/check |
| `src/analyze_photos.py` | photo analysis + metadata |
| `src/subjects.py` | face/body keep boxes (macOS) |
| `src/qa.mjs`, `src/review.mjs`, `src/pages.mjs` | quality gates |
| `src/subset_fonts.py` | per-build font subset |
| `tests/smoke.sh` | CI smoke suite |
| `.github/workflows/smoke.yml` | CI |
| `docs/` | GitHub Pages landing pages |

## License

AGPL-3.0-only. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
