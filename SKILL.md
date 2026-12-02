---
name: photo-album-design-skill
description: 把一组照片设计成影楼级排版的相册 HTML。支持 9 种开本、屏幕版与印刷版、六种题材、外部参考校准、文案确认、逐页 QA。成品是 HTML，不生成 PDF。
---

# 相册排版

把照片集合变成一本可浏览、可打印的相册 HTML。设计由 AI 完成，几何、字体、裁切、页边距和质检由确定性脚本完成。

## 何时使用

- 用户给一组照片，要一本婚礼、成长、毕业、周年、宠物或写真相册。
- 需要屏幕浏览版，或需要带出血/裁切线的印刷版 HTML。
- 需要统一版式、可回改 JSON、可逐页 QA，而不是一次性的网页。

## 不适用

- 只要单张海报、社交媒体九宫格、视频或 H5 动效。
- 需要修图、调色、换背景、生成新照片。
- 需要 PDF 拼版、书脊实测、装订爬移；这些交给印厂。
- 需要上纸打样；质量用参考对照与逐页目检判定。

## 交付物

- `album.html`：**交付主文件**。单文件，照片和字体全部内嵌，拷到任何地方都能看。封面/封底右上角有 `封面` / `封底` 小标签，只在屏幕上显示（`@media print` 隐藏，两个 PDF 里都没有）。
- `index.html`（可选）：单本是屏幕预览版（图片走 `photos/web/`）；多开本项目里是开本总览，封面以 data URI 内嵌。
- `print.html`：印刷版 HTML，原图 + 出血 + 裁切线；交印厂，不出 PDF。
- `album.json` / `spreads.json` / `copy.json` / `review.json`：可回改的数据。
- `review/`：照片总览、校准记录、截图、QA 结果。

多开本项目在 `build/<开本>/` 下重复同一套文件，根目录只放 `_shared/`、`build/`、`tools/`、README 和可选的 `index.html`。

## 目录约定（固定）

新项目先跑 `src/layout.py init`，已有项目跑 `check`；不要手搓目录，也不要在单个项目里临时换结构。完整树、迁移和理由见
[references/directory-layout.md](references/directory-layout.md)。

**单本**

```text
my-album/
├── photos/{sources,embed}/
├── photos.json
├── meta/{album,spreads,copy,review}.json
├── review/{overview.jpg,pages.json,contact.jpg,shots/}
├── assets/fonts/{选中的字体.ttf, OFL-*.txt}  # 3–4 套，指向 skill 字体库
├── album.html
└── print.html
```

**多开本**

```text
albums/<project>/
├── index.html                     可选：开本总览，封面内嵌
├── _shared/
│   ├── photos/{sources,embed}/
│   └── photos.json
├── build/<开本>/
│   ├── album.html  print.html
│   ├── meta/  review/
│   ├── photos      -> ../../_shared/photos
│   ├── photos.json -> ../../_shared/photos.json
│   └── assets/fonts/{选中的字体.ttf, OFL-*.txt}  # 每本只链选中字体
└── tools/{make_book.py,build_all.sh}
```

开本目录名固定：`08x08` `10x10` `12x12` `10x08` `11x08` `08x10` `08x11` `11x14` `a4`。

**硬规则**

- `photos/sources/` 是原片**拷贝**，不是软链；`find photos/sources -type l` 必须为 0。
- 根目录不许有 `review/`；每本的 review 只在 `build/<开本>/review/`。
- 不许有 `gallery/`；总览页的封面用 data URI 内嵌进 `index.html`。
- 允许的软链：`build/<开本>/photos`、`build/<开本>/photos.json`，以及 `build/<开本>/assets/fonts/` 下**逐个**指向 skill 字体库的字体/OFL 文件；不再整目录软链。
- `assets/fonts-subset/` 是每本 `build/<开本>/` 内的生成物，不在 skill 源码里；`assets/fonts/` 才是 20 套字体库。
- `index.html` 可选且必须自包含；单本是屏幕预览版，多开本是总览入口。
- 项目自己的版式/批量脚本放 `tools/`；Skill 的 `src/` 不随项目改。

~~~bash
python3 src/layout.py init albums/my-album --photos /path/to/photos
python3 src/layout.py check albums/my-album --strict
~~~

## 快速开始

单本按下面走；多开本先 `python3 src/layout.py init albums/<project> --photos <原片目录>`，第 2 步把 `-o` 改成 `albums/<project>/_shared/photos.json`，再从第 3 步开始。

~~~bash
# 1. 建相册目录，放入照片
mkdir -p my-album/photos/sources my-album/review
cp /path/to/photos/*.jpg my-album/photos/sources/

# 2. 分析照片 + 总览图
python3 src/analyze_photos.py my-album/photos/sources -o my-album/photos.json --sheet my-album/review/overview.jpg

# 3. 复制模板，按实际照片改 JSON
cp templates/album.json templates/spreads.json templates/copy.json my-album/

# 3.5 让 Skill 按照片和文案自动定字体（写回 album.json）
node src/fonts.mjs --auto my-album --write

# 4. 派生图：屏幕版 2000px，单文件版 1400px
python3 src/make_web_images.py my-album
python3 src/make_web_images.py my-album --force        # 默认：photos/sources -> photos/embed（1400px）

# 5. 字体子集（单文件内嵌用，需要 fontTools）
python3 src/subset_fonts.py my-album

# 6. 渲染：轻量版 / 单文件成品 / 印刷版
node src/render.mjs my-album --edition screen --out index.html
node src/render.mjs my-album --edition screen --embed --out album.html
node src/render.mjs my-album --edition print  --out print.html

# 7. 质检 + 截图
node src/qa.mjs my-album
node src/review.mjs my-album
node src/shoot.mjs my-album --out review/shots --scale 2
~~~

## 工作流

### 0. 确认规格

- 开本：8×8、10×10、12×12、10×8、11×8、8×10、8×11、11×14、A4，或自定义 mm。
- 用途：屏幕、印刷、两者。
- 题材：wedding / growth / graduation / anniversary / pet / portrait。
- 页数与照片量。规格不明确时给 3 个预设让用户选。

### 1. 分析照片

- 先看 `review/overview.jpg`，不逐张加载原图。
- 读 `photos.json` 的比例、明暗、主色、dhash、模糊分、flags。
- 读 `select.csv` 选片；AI 定选，不自动淘汰。
- 闭眼、表情、穿帮必须人工标记；脚本不做人脸识别。

### 2. 选片与叙事

- 按章节写页序：章节页 → 主图 → 组图/细节 → 留白。
- 每张照片只用一次；近似照片只有能读出动作变化时才并置。
- 好片放在章节开场和跨页，不塞进四宫格。

### 3. 设计版式

- 读 `references/spread-recipes.md` 选槽位；10 个原型都有方/横/竖变体。
- 每本至少 3–5 个跨页用 `elements` 定制；封面展开（封底+封面）、章节页必须是 elements。
- 单页坐标是 0–1；跨页元素用 `page: "spread"`。
- 方向必须匹配：横图进横框、竖图进竖框，满版页只给同方向的照片。把竖图塞进横满版会裁掉 47%，
  人脸和手经常保不住。`qa.mjs` 会按 `photos.json` 的比例算裁切量，保留 <75% 直接报错，75–85% 警告。
- 正文 10.5pt、图注 8–9pt；标题 20–30pt；display 36–48pt。
- 主体框见 `references/subject-boxes.md`；关键页 crop_risk 必须为 0。

### 4. 文案

- `copy.json` 是唯一数据源；`spreads.json` 只引用 id。
- 三种来源：user / ai / mixed；状态只有 draft / confirmed。
- AI 只写画面可见内容；姓名、日期、地点、关系必须用户提供。
- 图注写成短句（5–14 字）、不加句号、一条绑一张照片；不要“红妆。”这种名词标签，也不要重复同一条。规则见 `references/copy-review.md`。
- 用户往返用 `copy-review.csv`：

~~~bash
node src/copy-io.mjs my-album --export
# 编辑 my-album/copy-review.csv
node src/copy-io.mjs my-album --import
~~~

### 5. 渲染

~~~bash
node src/render.mjs my-album --edition screen
node src/render.mjs my-album --edition print
~~~

- 同一份 JSON 出两个版本；只允许出血、裁切线、阴影不同。
- `--images auto|web|full`：屏幕版默认 `web`（`photos/web/` 派生图），印刷版默认 `full`（原图）。
- 有 `photos/graded/` 时优先用它（调色后的成片），没有才用原图。
- 颗粒要在两个尺度各加一次：原图（印刷）用 `grade_photos --grain`，1400px 派生图（单文件 HTML）用
  `make_web_images --grain`；只加在原图上，缩到 1400px 时颗粒会被平均掉。
- 不生成 PDF。要 PDF 是印厂/用户自己从 `print.html` 打印；原图全量进 headless Chrome 容易 OOM。
- 屏幕版默认对开；平板/手机规则见 `references/accessibility-performance.md`。
- 印刷版自动加 3mm 出血、裁切线；页面尺寸 = 对开 + 2×出血。
- 交付用单文件版：`--embed` 把照片和字体子集内嵌进一个 HTML，拷走就能看：

~~~bash
python3 src/subset_fonts.py my-album
node src/render.mjs my-album --edition screen --embed --out album.html
~~~

`--embed` 会自己准备内嵌素材：缺 `photos/embed/` 就跑 `make_web_images.py`，缺
`assets/fonts-subset/` 就跑 `subset_fonts.py`，并在输出的 `prepared` 里列出来。生成失败
（缺 Pillow 或 fontTools）直接报错，不会拿原图/完整字体凑数：

~~~bash
node src/render.mjs my-album --edition screen --embed --out album.html
# {"prepared": ["photos/embed","assets/fonts-subset"], "warnings": []}
~~~

字体子集需要 fontTools；没有就装一次：

~~~bash
python3 -m pip install --target .tooling/pylibs fonttools
~~~

确实要在缺依赖时硬出大文件，加 `--allow-full`：内嵌原图和完整字体，48 张可达 99MB，只当应急。
日常单文件 11MB 左右；要更小先 `--max 1200 --quality 70` 重跑派生图再 embed。

### 6. 质检

~~~bash
node src/qa.mjs my-album
node src/qa.mjs my-album --deliver
~~~

- 数据检查：照片/字体存在、元素 id 唯一、元素 id 与 copy id 一一对应（孤儿/缺失/空文案）、
  elements 数量、关键页、校准、review digest。
- 浏览器检查：优先查 `album.html`（没有则查 `index.html`）和 `print.html`，报文字溢出、元素出界、缺图，输出 `QA:{...}`。
- 单文件 `album.html` 有 10MB+，浏览器检查需要放宽 stdout 缓冲；工具已内置 512MB。
- 会查“输出是否过期”：`album.html` / `print.html` 比 `album.json`、`spreads.json`、`copy.json` 旧时给警告——
  改完数据忘了重渲染，就是靠这条抓出来的。
- 会查图注卫生：重复、结尾带句号、少于 4 个字，都给警告。
- 会查中缝：主体（`focus` 点）距中缝小于 `album.gutter`（默认 10mm）时警告，满版页尤其要改。
- `--deliver` 额外要求 `review.json` 的 digest 一致、reference_check 通过、无 draft 文案。
- 交付前跑 `node src/review.mjs my-album`：它会算图占/白边/照片数，与 `album.calibration.reference` 对照，写入 `review.json`（含 digest 和 `reference_check`），再跑 `--deliver`。
- `calibration.reference` 必须是你自己按参考库量出来的数（模板里是 `measured: false` 的默认值）。没量过时 `review.mjs` 判 `passed: false`，`--deliver` 会挡；这是故意的，别改模板绕过。

### 7. 截图与目检

~~~bash
node src/shoot.mjs my-album --out review/shots --scale 2
python3 src/contact.py my-album --cols 2
~~~

- 每跨页一张 2× PNG 存在 `review/shots/`，再用 `contact.py` 拼成 `review/contact.jpg` 总览。
- 先看总览，再看细节；重点：脸、手、头纱、中缝、图注归属、断行、文字对比。
- 参考对照：抽 3 个跨页，与 3 组外部参考对开量图占、白边、照片数、字阶。
- 结果写 `review.json` 的 `reference_check`；没有记录不交付。
- `review/` 只读 `review/shots/`；导出只读 `print.html`。两边互不引用。

### 7.1 逐页检查（每页都要过）

机器查一遍，眼睛再逐页过一遍。**不许只看总览就交付。**

~~~bash
node src/pages.mjs my-album        # 写 review/pages.json，逐页报问题
~~~

| 检查 | 阈值 | 处理 |
| --- | --- | --- |
| 裁切 keep | <0.80 报警 | 换框比例、换照片、或确认是有意的满版 |
| 主体出框 x/y | focus 落在可视窗口外 | 调 focus 或换框，脸被切必须改 |
| 主体距中缝 | < album.gutter（默认 10mm） | 换页或镜像 |
| 空白页 | 无照片且无文字 | 补照片或补文案 |
| 过疏 | 单页照片面积 <0.28 | 放大、并页、或换成跨页 |
| 单页照片数 | >4 | 拆页 |
| 照片重复 | 同一张出现两次 | 封面/封底各占一张，其余不许重 |
| 页面缺图注 | 有照片、无 caption | 补图注；封面展开、章节标题页可免 |
| 图注压页脚 | caption 与书眉/页码重叠 | 上移到照片上方，或给照片预留 0.04 页高 |
| 相似并置 | 同一 dhash 组出现在同一页 | 拆开 |

看完 `pages.json` 后，再按 `review/shots` 一跨页一张地过：
文字有没有压脸、图注是否对得上、章节页会不会太挤、留白是不是同一个位置连着出现。


### 裁切与跨页（v2 版式）

照片不再一律等比摆放：允许裁切、允许跨中缝，但**主体必须完整**。

| 概念 | 做法 |
| --- | --- |
| 主体框 | `tools/facebox`（Swift + Apple Vision，macOS 上先跑 `bash tools/build_facebox.sh` 本地编译，仓库不带二进制）检出每张原图的人脸与人体框；`src/subjects.py` 把**全部**人脸（外扩 20%）与人体（外扩 8%）并成 `keep` |
| 跨页 | `page: "spread"` + `x/y/w/h = 0..1`，整张对开铺满，主体被推到 1/3 或 2/3，不压中缝 |
| 裁切 | 元素带 `crop: [x0,y0,w,h]`（源图比例窗口）；渲染器换算成 `object-position`。**任一边最多削 12%**（`TRIM`），再大就可能切到没检出的人 |
| 放不下 | 窗口装不下 `keep` 就退回等比（不加 crop）；单图页改 `fit:"contain"` 做成上下留白的通栏 |
| 校验 | `src/crop_check.py` 逐张查四件事：keep 被切（keep-cut）、**任一张人脸被切**（face-cut）、单边削超 12%（deep-trim）、描边文字落在纸上（onphoto-on-paper）；任一命中退出码 1 |

排版节奏：章节页（照片 + 纸带标题）→ 每章一张整版跨页（横幅且 `keep` 宽度 ≤0.66）→
其余两两成对做整页通图 → 落单的照片做「小图 + 引文」页（`layout: "plate"`）。

小图页的留白是有意的：`pages.mjs` 对 `sp.layout === "plate"` 把 `sparse` 阈值降到 0.10，不报警；
其他页仍是 0.28，真空白仍会被抓出来。

**每页都要过 AI 检查**：`review/shots/` 逐跨页截图 + `contact.jpg` 总览，配合
`crop_check.py` 的几何判定；肉眼只补充“构图是否别扭”这类判断。

### 7.5 导出 PDF、跨页图与逐页图（用户确认后）

用户确认 `album.html` 之后再导出，不要提前生成：

```bash
node src/export.mjs my-album          # 默认 300dpi
node src/export.mjs my-album --dpi 200
```

产出（放在相册的 `output/`，和 `meta/`、`review/` 并列）：

| 文件 | 内容 |
| --- | --- |
| `output/album.pdf` | **客户版 PDF**，从 `album.html` 出：1400px 内嵌图、无出血，通常几 MB，适合发人 |
| `output/print.pdf` | **印刷版 PDF**，从 `print.html` 出：原图、3mm 出血，体积视原片而定（几十到几百 MB），给印厂 |
| `output/spreads/spread-01.png …` | 跨页排版图，一个对开一张，从 `print.html` 截图，300dpi，含出血 |
| `output/pages/page-01.png …` | 逐页图片，按成品尺寸裁掉出血，300dpi |

细节：

- **一套两个 PDF**：`album.pdf` 从 `album.html` 出（内嵌 1400px 图，客户看、发微信都可以）；`print.pdf` 从 `print.html` 出（原图 + 3mm 出血，印刷级）。两套都由同一个 Chromium 排版，页数、跨页切分完全一致。
- 印刷版 PDF 体积取决于原片；客户版通常几 MB；`spreads/`、`pages/` 都从 `print.html` 截图，和印刷版同源。
- 引擎是 **Playwright 直接调 Chromium 的 `page.pdf()`**：CSS 分页写在 HTML 里，不需要额外的排版引擎。一本 17 跨页 **约 8 秒**，不经过任何 PDF 重写，没有内存上限问题，也不丢元数据。
- 三种产出同源：PDF 用 Chromium 生成；PNG 直接从 `print.html` 的每个 `.spread` 截图（`deviceScaleFactor = dpi/96`），保留出血、隐藏裁切线；再用 `crop_pages.py` 按中缝切成 `pages/`（左右各一张，序号按书页顺序）。裁切线只保留在 `print.pdf` 里，PNG 是干净图。
- `spreads/` 和 `pages/` 都是 300dpi 位图，体积大（一本 17 跨页约 300–600MB）；只要 PDF 就加 `--pdf-only`。
- 依赖在 **Skill 内部** 的 `tools/pdf/`（现在只剩 `playwright-core`，约 14MB）；自动找 Playwright 缓存的 chromium、系统 Chrome/Chromium，或用 `CHROME_PATH` 指定；找不到直接报错，不会偷偷下载浏览器。
- 只出图片：`--images-only`；只出 PDF：`--pdf-only`。

### 8. 交付前清目录

只留“工具产出 + 流程要读 + 人要看的”，其余删掉，因为它们都能一条命令重出：

| 可以删 | 重出命令 |
| --- | --- |
| `review/shots/*.png` | `node src/shoot.mjs my-album --out review/shots --scale 2` |
| `index.html`（有 album.html 时） | `node src/render.mjs my-album --edition screen` |
| `photos/web/`（只用 album.html 时） | `python3 src/make_web_images.py my-album --dest photos/web --max 2000` |
| `photos/embed/`（重建时再生成） | `python3 src/make_web_images.py my-album` |
| `.DS_Store`、`__pycache__`、`*.pyc` | — |

交付包只发 `album.html`；工作目录用软链接共享原图和派生图，别整体打包发人。

## 数据契约

### album.json

- `size`：单页 mm；`print.bleed`：出血 mm。
- `palette`：6 个角色；`type`：字阶 token。
- `calibration`：`reference_count` ≥ 3，`rules` ≥ 3。
- `fonts`：family / file / weight；file 先找相册目录，再找 Skill 的 `assets/fonts`。
- `pureTextMax`（可选，默认 2）：全册无照片页的上限，章节页不计入但会单独报 `chapter-text-only`。
- `targetPages`（可选）：全册目标页数；默认按照片数 / 2 推导，必须为偶数。

### spreads.json

- `mode`：layout / elements；elements 页 ≥ 3，cover/chapter/closing 必须 elements。
- `elements` 类型：photo / text / panel / scrim / rule。
- photo：`src`、`page`、`x/y/w/h`、`fit`、`focus`。
- text：`id`（指向 copy.json）或 `text`，`style`，可选 `vertical`、`align`、`shadow`。

### copy.json

- `items[]`：id / spread / photo / role / text / source / status。
- 交付前全部 confirmed；改一个字回 draft。

### review.json

- `album_digest`：album + spreads + copy 的摘要。
- `checked_pages`：实际看过的页。
- `reference_check`：spreads / references / max_gap / passed / date。

## 设计规则速查

- 开本：9 种，见 `references/spread-recipes.md` 与 PLAN 5.1。
- 网格：12 列，外边距 18–22mm，中缝安全区 ≥10mm。
- 图占：内容页 50–80%，中位约 65%；低密度页可到 25%。
- 白边：12–20mm；满版只用于封面、全景、双人。
- 字体：一套中文正文、一套中文标题（可与正文相同）、一套拉丁、一套小字/标签，最多 4 套；正文 ≥9.5pt，图注 ≥7pt。
- 字体库随 Skill 自带：`assets/fonts/` 是 **20 套字体**（约 144MB）和对应 OFL，不依赖外部目录；清单见 `assets/fonts/catalog.json`。
- **每本相册只选 3–4 套**：构建时在 `build/<开本>/assets/fonts/` 里逐个链接选中的字体和 OFL，不再整目录软链。
- `assets/fonts-subset/` 是每本 `build/<开本>/` 内的生成物，按实际文字裁字，**不在 skill 源码里**。

| 风格 profile | 中文标题 | 中文正文 | 拉丁 | 标签 |
| --- | --- | --- | --- | --- |
| `quiet` | Noto Serif SC | Noto Serif SC | Cormorant Garamond | IBM Plex Sans SC |
| `classical` | LXGW WenKai GB | Noto Serif SC | EB Garamond | IBM Plex Sans SC |
| `editorial` | LXGW Zhuque Fangsong | Noto Serif SC | Cormorant Garamond | DM Sans |

`book.json` 里的 `font_profile` 决定这套组合；不同相册按题材/色彩/情绪选不同 profile，不再所有相册共用一套字体。

#### 怎么选字体（由 Skill 决定，不问用户）

`book.json` 的 `font_profile` 决定字体组合；`fonts.mjs --auto` 可以根据照片/文案给出建议，人只在有明确偏好时覆盖 profile。

**输入信号**（读 `photos.json` / `copy.json` / `spreads.json`）：

| 信号 | 阈值 | 推出的情绪 |
| --- | --- | --- |
| 平均亮度 luma | <0.40 / >0.62 | quiet, elegant / clean, modern |
| 饱和度 saturation | >0.45 | classic, ceremonial |
| 色温 warmth | >0.03 / <-0.03 | warm, romantic / quiet, editorial |
| 对比度 contrast | >0.55 | high-contrast, fashion |
| 竖图占比 | >55% | elegant, fashion |
| 文案均长 | >24 字 / <10 字 | readable, literary / quiet, literary |
| 章节数 | ≥6 | editorial |

**决策过程**：题材权重（genre-packs）＋ 上表信号 → mood 权重表 → 对 catalog 里 20 套按
`roles: han / latin / latin-display / label / han-accent` 分别打分 → 取最高分 → 写入
`album.json`（`fonts`、`type.*.font`、`fontDecision`）。

**字号 token 逐个指定字体**（这才是影楼的做法，不是全书一个字体）：

| token | 用哪类字体 | wedding 实际 |
| --- | --- | --- |
| display（封面书名） | han-accent（行书/楷）优先，否则 han 260 字重 | Zhi Mang Xing |
| chapter（章节名） | 同上 | Zhi Mang Xing |
| quote / subtitle / body / caption | han 正体 | Noto Serif SC |
| latin（年份、数字） | latin 衬线 | Cormorant Garamond |
| label / micro / folio（书眉页码） | label 无衬线 | IBM Plex Sans SC |

手写体只允许出现在 `display` 和 `chapter`，不参与正文；校验时它不计入“3 套”上限，
但一旦被拿去排正文会报错。

**命令**：

```bash
node src/fonts.mjs --auto <相册> --write   # 决定并写回（流水线默认跑这个）
node src/fonts.mjs --auto <相册>           # 只看决定和理由
node src/fonts.mjs <相册>                  # 校验：文件、家族、≤3 套、token 是否声明
```

**同一批照片、换题材，结果会变**：

| 题材 | 自动选出的三套 |
| --- | --- |
| wedding | Noto Serif SC + Cormorant Garamond + IBM Plex Sans SC（题字 Ma Shan Zheng） |
| pet | Noto Sans SC + Nunito + IBM Plex Sans SC |
| graduation | Chiron Hei HK + Playfair Display + DM Sans |

每条决定都会在 `album.json.fontDecision` 里留下 `moods` 和 `reasons`（例如“文案很短（均 7 字）→ 留白、诗性”），
出问题能追到是哪条信号导致的，而不是靠感觉。

六种题材的结果（两两不同，中文主字体分到衬线/楷体/黑体/仿宋四类）：

| 题材 | 中文主 | 拉丁 | 标签 | 点缀 |
| --- | --- | --- | --- | --- |
| wedding | Noto Serif SC | Cormorant Garamond | IBM Plex Sans SC | Ma Shan Zheng |
| growth | LXGW WenKai GB | Lora | DM Sans | Zhi Mang Xing |
| graduation | Chiron Hei HK | Montserrat | DM Sans | — |
| anniversary | LXGW Zhuque Fangsong | EB Garamond | IBM Plex Sans SC | Zhi Mang Xing |
| pet | Noto Sans SC | Nunito | DM Sans | — |
| portrait | Noto Serif SC | Playfair Display | IBM Plex Sans SC | Long Cang |

规则：

- 中文手写体（Ma Shan Zheng / Zhi Mang Xing / Long Cang）只做单字、题字或落款，不做正文。
- display 和 body 同家族时必须换字重（如 300 / 400），否则层级分不开。
- 同一本最多 3 套；换题材要能看出气质差异，不只是换颜色。
- 想要别的气质，直接改 `--suggest` 的题材权重或换 catalog 里的 mood，而不是回到老三样。

#### 字体清单

| 字体 | 文件 | 适合 |
| --- | --- | --- |
| Noto Serif SC | NotoSerifSC-VF.ttf | 中文衬线，默认 |
| Noto Sans SC | NotoSansSC-Regular.ttf | 中文无衬线，干净现代 |
| Chiron Hei HK | ChironHeiHK-VF.ttf | 港式黑体，杂志标题 |
| LXGW WenKai GB | LXGWWenKaiGB-Regular.ttf | 楷体，书信/日记 |
| LXGW WenKai TC | LXGWWenKaiTC-Regular.ttf | 繁体楷体 |
| LXGW Zhuque Fangsong | LXGWZhuqueFangsong-Regular.ttf | 仿宋，中式雅致 |
| Ma Shan Zheng | MaShanZheng-Regular.ttf | 毛笔手写，题字 |
| Zhi Mang Xing | ZhiMangXing-Regular.ttf | 行书落款 |
| Long Cang | LongCang-Regular.ttf | 草书点缀 |
| Cormorant Garamond | CormorantGaramond-VF.ttf | 英文衬线，优雅 |
| EB Garamond | EBGaramond-VF.ttf | 英文衬线，书卷气 |
| Playfair Display | PlayfairDisplay-VF.ttf | 英文高对比标题 |
| Libre Baskerville | LibreBaskerville-VF.ttf | 英文正文 |
| Bodoni Moda | BodoniModa-VF.ttf | 时装感标题 |
| DM Sans | DMSans-VF.ttf | 英文小字/标签 |
| Lora | Lora-VF.ttf | 英文正文备选 |
| Montserrat | Montserrat-VF.ttf | 英文大写标签 |
| Nunito | Nunito-VF.ttf | 圆润无衬线，成长/宠物 |
| Great Vibes | GreatVibes-Regular.ttf | 英文花体 |
| IBM Plex Sans SC | IBMPlexSansSC-Regular.ttf | 中英小字、页码 |
- 色彩：纸色/墨色/次要文字/线条/强调色/深色页；强调色 ≤10%。
- 页数：全册页面 ≈ 照片数 × 2/3（3 张照片 / 2 页，取偶数）；42 张 → 28 页（14 跨页），控制在 26–30 页。`album.targetPages` 可覆盖。
- 每页 1–2 张（平均 1.5），另设 1–2 个跨页大图（panorama，单图跨中缝）；页面原型在 solo、duo（双栏 / 上下）和 panorama 之间轮换，连续 3 页不得同一种。
- 节奏：每 3–5 页一个低密度页；连续 3 页不得同原型。
- 文字：竖排标题、纸带、短句是版式的一部分；不靠字号硬压。

### 页面家具（影楼感的来源）

影楼册子靠这些小元素撑住“专业感”，缺了就像 PPT：

| 元素 | 位置 | 做法 |
| --- | --- | --- |
| 章节头 | 章节首页，压在照片上 | 主图 + 文字页 1–2 张小图（与主图 dhash 差异大）+ `CHAPTER 01` + 竖排章节名 46pt + 细线 + 英文名；文字压在照片上时配 30% 渐变遮罩 |
| 图注 | 每页最大照片下方 | 8.5pt 深色字，放不下时先按比例缩小该照片再放；每页一条 |
| 书眉 | 每页下边距左 | `SHANSHUI · 2023` 6.5pt，字距 0.34 |
| 页码 | 每页下边距右 | 7.5pt，和书眉同一基线 |
| 封面展开 | 第一跨页：左封底 + 右封面 | 左页 `THE END` + 封底照片 + 姓名；右页竖排书名 42pt（4 字不换列）+ 细线 + 姓名 + 日期 + `2023`。照片留 15% 上下白边放这些字 |
| 静页 | 单图页的对面 | 一张小图（同章另一张或同图细节）+ 一句引文 17pt + 细线 + 英文/中文标签；纯文字静页全册 ≤ `album.pureTextMax`（默认 2） |

规则：

- 文字只出现在封面展开（封底+封面）、章节首页、静页；其余页面只留图注、书眉和页码。
- 封面文字几何跟随照片：细线固定在照片底边 +0.032 页高，姓名、日期依次下移，所以每个开本间距一致，不会忽远忽近。
- 书名要么整块落在左侧纸边（深色），要么整块落在照片内，绝不骑在照片边缘。
- 描边**只能**给压在照片上的文字：`crop_check.py` 会逐条检查带 `onPhoto` 的文字是否真的落在某个照片框内，落在纸上就报 `onphoto-on-paper`。
- 图注同理：先试照片下方 → 再试上方 → 都没有空间才放进照片内部（浅色 + 投影）。
- 压在照片上的文字只加描边、不加投影：描边宽度按字号分档（≥24pt 用 0.7px，12–23pt 用 0.45px，<12pt 用 0.28px），颜色取与文字相反的一侧。落在纸边的文字一律深色、无描边。
- 判断“在照片上”用几何：文字框完全落进照片框才算；跨边的情况直接改几何，不允许出现。
- 满版页、四宫格页不加装饰文字——加了就是“又满又挤”；但**有照片的页必须有一条图注**，没有空白页给文案。
- 图注放不下时缩小该页最大的照片（按比例），不要直接丢掉文案。
- 单图页的对面必须补图或文字（小图 + 引文，或标签），不要留纯白。
- 章节页必须有第二张图；只有全章确实只有一张照片时才允许单图，且 `pages.mjs` 会报 `chapter-text-only`。
- 纯文字页（无照片、无封面/封底）全册 ≤ `album.pureTextMax`（默认 2）；超出的页由 `pages.mjs` 报 `text-only`，先把引文并进照片页或补一张小图。
- 层级固定：小字 → 大字 → 细线 → 小字；同一页不要出现两个大字。

## 工具

| 命令 | 作用 |
| --- | --- |
| `python3 src/analyze_photos.py` | photos.json + select.csv + 总览图 |
| `node src/render.mjs` | 屏幕版 / 印刷版 HTML |
| `node src/qa.mjs` | 数据 + 浏览器 QA；`--deliver` 门禁 |
| `node src/pages.mjs <相册>` | 逐页检查：裁切、主体出框、中缝、空白页、纯文字页、章节页无图、过疏、重复 |
| `node src/review.mjs` | 图占/白边对照，写 `review.json` |
| `node src/fonts.mjs <相册>` | 校验字体：文件存在、家族与 catalog 一致、≤3 套、type token 已声明 |
| `node src/fonts.mjs . --suggest wedding` | 按题材给出 3 套字体建议 |
| `python3 src/subset_fonts.py` | 字体子集，供单文件 HTML 内嵌 |
| `node src/shoot.mjs` | 2x 跨页截图，供 contact.py 和目检使用 |
| `python3 src/contact.py` | 只读 `review/shots`，合成 `review/contact.jpg` |
| `node src/measure.mjs` | 文案行数/高度测量（stdin JSON） |
| `node src/copy-io.mjs` | 文案 CSV 导出/导入 |
| `python3 src/make_web_images.py` | 派生图：默认 `photos/sources` → `photos/embed`（1400px）；`--max/--quality/--dest` 可改；`--grain` 在小图上补颗粒 |
| `python3 src/grade_photos.py` | 白平衡/曝光 + `--style filmic`（胶片曲线 + `--grain` 颗粒 + `--split` 分离色调）；`--scene-map` 保留各场景冷暖 |
| `node src/print_spec.mjs` | 书脊、封面展开、爬移表，写 `print-spec.json` / `review/print-spec.md` |
| `node src/export.mjs <相册>` | 用户确认后：出 `output/album.pdf`（客户版）+ `output/print.pdf`（印刷版）+ `output/spreads/` + `output/pages/` |
| `python3 src/layout.py init/check` | 目录约定：`init` 拷原片并建标准结构，`check` 验软链/根目录/gallery |

`make_web_images.py` 的路径规则（三种调用都能用，不会再套出 `photos/photos`）：

| 传入的目录 | 默认 src → dest |
| --- | --- |
| 相册目录（有 `meta/album.json`） | `photos/sources` → `photos/embed` |
| 共享源目录（直接放 jpg、无 `meta/`） | 目录本身 → 同级 `../embed` |
| 显式 `--src/--dest` | 绝对路径照用；相对路径按传入目录解析 |

dest 落在 src 里、或路径里出现 `photos/photos` 时会直接报错，不会静默生成。

环境：Node 20+、Python 3.10+；`python3 -m pip install -r requirements.txt`（Pillow、numpy、fontTools）。浏览器 QA/截图/PDF 需要 Chrome 或 Chromium，`CHROME_PATH` 对三个工具都生效。PDF 导出还要在 `tools/pdf/` 跑一次 `npm install`（只需 Playwright Core + Chromium）；第三方许可证见 `THIRD_PARTY_NOTICES.md`。

字体子集需要 fontTools。它也可以装在仓库公共目录：

~~~bash
python3 -m pip install --target .tooling/pylibs fonttools
PYTHONPATH=.tooling/pylibs python3 src/subset_fonts.py my-album
~~~

装完删掉 `.pylibs/**/*.so` 可绕开 macOS 代码签名冲突，fontTools 会退回纯 Python 实现。

## 质量门

- G0：尺寸、方向、页数、照片数、题材、版本齐全；calibration 3 条规则；`layout.py check` 无 error。
- G1：每张照片有比例和方向；重复/不可用片已标记。
- G2：每章有开场/推进/收尾；所有照片有归属。
- G3：每页有视觉重心；文字不压主体；mode 完整。
- G3A：交付文案全部 confirmed；无事实编造。
- G4：两个版本无报错；图片/字体全部加载。
- G5：自动检查 0 溢出、0 出界、0 缺图、0 章节纯文字页；纯文字页 ≤ `pureTextMax`。
- G6：每页看过；review 完整；reference_check 通过。

## 常见错误

- 把正文写进 spreads.json：应只放 id，正文在 copy.json。
- 字体文件找不到：先放相册 `assets/fonts/`，或指向 Skill 的 `assets/fonts/`。
- 8×8 标题溢出：标题框至少 0.07 页高，或降字号。
- 满版照片没有出血：印刷版用 `--edition print`，不要拿屏幕版直接打印。
- 图注跨图：每条 caption 绑定具体 photo。
- 参考对照只量图占：还要看白边、照片数、字阶。
- 原片用软链、根目录多出 review/gallery：跑 `python3 src/layout.py check <项目> --strict`。
- 章节页只有字：在文字页补一张同章第二图；纯文字页超过 2 页：把引文并进照片页或补小图。

## 参考文件

- [PLAN.md](PLAN.md)：完整方案与验收。
- [references/directory-layout.md](references/directory-layout.md)：单本/多开本的固定目录、软链白名单、迁移与检查。
- [references/spread-recipes.md](references/spread-recipes.md)：30 个槽位变体、裁切、文字预算。
- [references/studio-calibration.md](references/studio-calibration.md)：参考库、测量表、反抄袭。
- [references/subject-boxes.md](references/subject-boxes.md)：主体框标注。
- [references/genre-packs.md](references/genre-packs.md)：六种题材 token。
- [references/print-handoff.md](references/print-handoff.md)：印刷交接。
- [references/copy-review.md](references/copy-review.md)：文案往返。
- [references/accessibility-performance.md](references/accessibility-performance.md)：屏幕适配、无障碍、性能。
- [references/qa-checklist.md](references/qa-checklist.md)：质检清单。
- [references/chinese-studio.md](references/chinese-studio.md)：中式影楼结构观察。