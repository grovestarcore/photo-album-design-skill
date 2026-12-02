# photo-album-design-skill

**English:** [README.en.md](README.en.md) · **Docs:** <https://grovestarcore.github.io/photo-album-design-skill/>

> AGPL-3.0 photo album design skill · 9 trim sizes · HTML / PDF / 300dpi PNG · Chromium · automated QA

把一组照片排成可交付的相册：**9 种开本、屏幕版 / 印刷版、300dpi 图片、逐页 QA**。

完整设计规则、版式配方和写作约束见 [SKILL.md](SKILL.md)；目录约定见
[references/directory-layout.md](references/directory-layout.md)。

## 能做什么

- 9 个固定开本：`08x08` `10x10` `12x12` `10x08` `11x08` `08x10` `08x11` `11x14` `a4`
- 单本 / 多开本项目均支持；多开本共用一套原片和 `meta`
- 屏幕版 `album.html`：照片 1400px、字体子集内嵌，单文件可发人
- 印刷版 `print.html`：原图、3mm 出血、裁切线
- PDF：`album.pdf`（客户版）+ `print.pdf`（印刷版）
- 300dpi PNG：`pages/` 单页 + `spreads/` 对开
- 自动检查：校准、逐页溢出/出界、缺图、裁切保护、页数平衡、字体子集覆盖

## 六种题材

`album.json` 的 `genre` 决定题材权重；详细色板/字体/版式权重见
[references/genre-packs.md](references/genre-packs.md)。

| genre | 场景 | 字体方向 |
| --- | --- | --- |
| `wedding` | 婚礼、婚纱照 | Noto Serif SC + Cormorant Garamond + IBM Plex Sans SC |
| `growth` | 成长记录、儿童 | LXGW WenKai GB + Lora + DM Sans |
| `graduation` | 毕业、校园 | Chiron Hei HK + Montserrat + DM Sans |
| `anniversary` | 结婚周年、家庭 | LXGW Zhuque Fangsong + EB Garamond + IBM Plex Sans SC |
| `pet` | 宠物 | Noto Sans SC + Nunito + DM Sans |
| `portrait` | 个人写真、人像 | Noto Serif SC + Playfair Display + IBM Plex Sans SC |

`node src/fonts.mjs --suggest <genre>` 可以查看题材对应的字体建议；
具体项目仍可在 `book.json` 用 `font_profile` 覆盖。

## 快速开始

### 1. 建项目并放入原片

```bash
python3 src/layout.py init albums/demo --photos /path/to/photos
# 原片会复制到 albums/demo/_shared/photos/sources，不是软链
```

### 2. 分析照片

```bash
python3 src/analyze_photos.py albums/demo/_shared/photos/sources \
  -o albums/demo/_shared/photos.json \
  --sheet albums/demo/_shared/overview.jpg
```

需要人脸/人体保护框时（macOS）：

```bash
bash tools/build_facebox.sh
python3 src/subjects.py albums/demo/_shared/photos/sources \
  --json albums/demo/_shared/photos.json --pad 0.08
```

### 3. 写版式并构建

按 [SKILL.md](SKILL.md) 的模板写项目自己的 `book.json` / `tools/make_book.py`，
然后：

```bash
cd albums/demo
bash tools/build_all.sh        # 9 个开本
```

构建链是：

```text
book.json
  → meta/album.json + spreads.json + copy.json
  → fonts + subset_fonts
  → render screen / print
  → review + pages + qa
```

## 目录结构

```text
albums/demo/
├── _shared/
│   ├── photos/sources/      原片拷贝
│   └── photos.json          分析结果
├── build/10x08/
│   ├── album.html           屏幕版
│   ├── print.html           印刷版
│   ├── meta/                album / spreads / copy / review
│   ├── review/              pages.json、shots、contact
│   ├── assets/fonts/        只链本项目选中的 3–4 套字体 + OFL
│   └── assets/fonts-subset/ 按实际文字生成的 WOFF + OFL + manifest
└── index.html               可选：开本总览
```

硬规则：

- 原片必须复制到 `photos/sources`，不能是软链。
- 根目录不放 `review/` 或 `gallery/`；review 只在 `build/<开本>/review/`。
- 只允许 `build/<开本>/photos`、`photos.json` 和 `assets/fonts/` 下的**逐个字体/OFL 软链**。
- `assets/fonts-subset/` 是每本项目生成物，**不在 skill 源码里**。

## 字体

`assets/fonts/` 是 **20 套字体库**（约 144MB，全部 OFL-1.1，清单见 `catalog.json`）。
每本相册只选 3–4 套：

- 中文标题 / 中文正文
- 拉丁字体
- 小字 / 标签

本工作区的构建器支持 `book.json` 里的 `font_profile`：

| profile | 中文标题 | 中文正文 | 拉丁 | 标签 |
| --- | --- | --- | --- | --- |
| `quiet` | Noto Serif SC | Noto Serif SC | Cormorant Garamond | IBM Plex Sans SC |
| `classical` | LXGW WenKai GB | Noto Serif SC | EB Garamond | IBM Plex Sans SC |
| `editorial` | LXGW Zhuque Fangsong | Noto Serif SC | Cormorant Garamond | DM Sans |

`node src/fonts.mjs --auto <album> --write` 可以按照片/文案给建议；有明确风格时直接指定 profile。

单文件 HTML 只内嵌**用到的字**：

- `assets/fonts-subset/<font>.woff` 由 `subset_fonts.py` 生成
- 270 个字通常只有 200–500KB，而不是几十 MB
- 字体子集目录同时复制对应 `OFL-*.txt`

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `python3 src/layout.py init <album> --photos <dir>` | 建标准目录、复制原片、建 9 个开本 |
| `python3 src/layout.py check <album> --strict` | 检查目录/软链/索引 |
| `python3 src/analyze_photos.py ...` | 生成 `photos.json` + 总览图 |
| `bash tools/build_facebox.sh` | macOS 本地编译 Vision 检测器 |
| `python3 src/subjects.py ...` | 人脸/人体保护框 |
| `node src/fonts.mjs --auto <album>` | 字体建议 |
| `python3 src/subset_fonts.py <album>` | 生成字体子集 |
| `node src/render.mjs <album> --edition screen --embed` | 单文件屏幕版 |
| `node src/render.mjs <album> --edition print` | 印刷版 HTML |
| `node src/review.mjs <album>` | 校准指标 |
| `node src/pages.mjs <album>` | 逐页检查 |
| `node src/qa.mjs <album> --deliver` | 交付前总检查 |
| `node src/export.mjs <album> --dpi 300` | PDF + 300dpi PNG |
| `node src/export.mjs <album> --pdf-only` | 只出 PDF |
| `node src/export.mjs <album> --images-only` | 只出 PNG |
| `node src/shoot.mjs <album>` | 截图预览 |
| `node src/copy-io.mjs <album> --export/--import` | 文案 CSV/Markdown 往返 |
| `python3 src/crop_check.py <album>` | 裁切保护检查 |

## 依赖

- Node 20+
- Python 3.10+：`python3 -m pip install -r requirements.txt`
- 字体库已随包：`assets/fonts/`（20 套 OFL）
- PDF / 图片：`cd tools/pdf && npm install`（Playwright Core + Chromium）
- Chrome / Chromium；`CHROME_PATH` 对 `qa`、`shoot`、`export` 生效
- macOS 人脸检测：Xcode Command Line Tools；二进制需本地编译，不随仓库提交

## 测试与 CI

```bash
npm test          # bash tests/smoke.sh
```

覆盖：语法、layout、analyze、copy-io、字体子集、CSS 注入、Chromium PNG/PDF 导出、print creep。

CI：`.github/workflows/smoke.yml`

- Node 20 + Python 3.12
- `npm audit` + `pip-audit`
- Playwright Chromium
- smoke test

依赖更新：Dependabot 自动 PR 已关闭，安全审计仍由 CI 的 `npm audit` / `pip-audit` 执行。
npm registry 固定为官方 `registry.npmjs.org`（`.npmrc`）。

## 第三方与许可

- skill 自身：**AGPL-3.0-only**，见 [LICENSE](LICENSE) / [NOTICE](NOTICE)
- 字体：SIL OFL-1.1，不能按 AGPL 重新授权
- Playwright：Apache-2.0
- Chromium：BSD-3-Clause + 第三方 credits
- Apple Vision：macOS 系统框架，受 Apple SDK 条款约束
- 明细与再分发要求：[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

## 相关文档

- [SKILL.md](SKILL.md) — 完整设计流程与规则
- [references/directory-layout.md](references/directory-layout.md) — 目录与软链
- [references/spread-recipes.md](references/spread-recipes.md) — 版式配方
- [references/qa-checklist.md](references/qa-checklist.md) — 交付检查
- [references/print-handoff.md](references/print-handoff.md) — 印刷交接
