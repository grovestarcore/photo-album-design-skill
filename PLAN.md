# 相册排版 Skill 方案

> 目标：把「一个照片集合」稳定地变成「一本影楼级排版的相册 HTML」。
> 成品是 HTML：屏幕版与印刷版各一份，均不输出 PDF；用户可自行用浏览器打印。
>
> 状态：方案 v1.0｜规格已确认，待实施。
>
> 已确认：9 种开本；屏幕 + 印刷双版本；6 种题材风格；文案支持用户输入或 AI 起草、用户确认。
>
> 本方案独立设计，不依赖项目内其他文档、字体库或示例数据；文中示例均为占位内容。
> 执行细则在 references/：版式配方、校准、印刷交接、文案往返、题材 token、主体框、质检、适配。

---

## 1. 目标与验收

### 1.1 目标

- 输入 20–80 张照片，输出 16–32 页、对开浏览的静态 HTML。
- 支持 9 种常用开本与自定义毫米尺寸，完整尺寸见 5.1。
- 同一套数据输出屏幕版（无出血）和印刷版（含出血、裁切线、安全区）。
- 内置 wedding、growth、graduation、anniversary、pet、portrait 六种题材风格包。
- 文案支持用户提供、AI 起草、混合；交付前用户确认。
- 全流程可复现、可回改、可批量，不依赖在线服务。

### 1.2 非目标

- 不做在线编辑器、拖拽排版、视频、H5 动效。
- 不在 Skill 内生成 PDF；印刷版交付 HTML，由用户打印或另存 PDF。
- 不做印厂拼版、书脊厚度实测、装订爬移；只提供出血、裁切线、安全区和封面尺寸表。
- 不做人脸美化、换背景、生成新照片。
- 不做自动人脸检测；主体框由 AI 视觉标注或人工补（见 references/subject-boxes.md）。

### 1.3 质量目标与判定

验收标准不是“能打开、无溢出”，而是“像影楼排版”。

- **合格线（85 分）**：抽 3 个跨页，与外部参考对开逐项对照：图占、白边、字阶、文字位置落在参考中位数 ±10% 内；照片数按输入量归一（20–30 张 2–3 张/跨页，60–80 张 3–4 张）；逐页目检无硬伤。
- **优秀线（90 分）**：整本翻页节奏成立；封面、章节、收尾三处有明确设计意图；至少 3 个跨页让人记得住。
- **不纳入验收**：修图、调色、纸张质感、印刷色彩。
- **明确不做**：一键生成影楼创意、替代摄影指导选片。

三条硬条件，缺一条就退回 70 分“排版软件模板”：

1. **每本至少 3–5 个跨页定制构图**，不套原型；槽位见 references/spread-recipes.md。
2. **动工前做参考校准**：建 20–30 组参考库，每本选 3–5 组；方法见 references/studio-calibration.md。
3. **每页截图目检 + 参考对照**：AI 标的焦点和文案必须被人复核，并与外部参考对开比对。

### 1.4 交付物

- index.html：屏幕版，可直接打开。
- print.html：印刷版，带出血和裁切线。
- album.json / spreads.json / copy.json / review.json：可回改的数据。
- review/：校准记录、外部参考、截图。
- 一页交付说明：开本、页数、字体、浏览方式、打印注意事项。

---

## 2. 架构与数据流

~~~text
照片集合 + 需求
      │
      ▼
① 分析层  analyze_photos.py
   photos.json + select.csv + 总览图
      │
      ▼
② 导演层  AI + 用户确认
   章节表 + 跨页节奏表 + 文案 + 主体框
      │
      ▼
③ 排版层  album.json + spreads.json + copy.json
      │
      ▼
④ 渲染层  render.mjs + measure.mjs
   index.html（屏幕）+ print.html（印刷）
      │
      ▼
⑤ 质检层  qa.mjs + shoot.mjs + 参考对照
   问题清单 + 截图 + review.json
      │
      ▼
   交付 / 回改（回到 ② 或 ③）
~~~

三层之间用 JSON 契约连接。改稿只改 JSON，不手改 HTML；同一个 JSON 永远渲染出同一份 HTML。

---

## 3. 数据契约

### 3.1 项目目录

~~~text
album/
├── album.json          # 开本、色板、字体、字阶、题材、版本、校准
├── spreads.json        # 每跨页的图、版式、文案位置
├── copy.json           # 文案正文与确认状态
├── copy-review.csv     # 用户编辑的文案确认表
├── photos.json         # 分析结果（只读）
├── select.csv          # 选片评分与 flags
├── subject_boxes.json  # 主体框（可选；目前无工具写入，AI/人工产出后供裁切参考）
├── review.json         # 目检与参考对照记录（交付门禁）
├── photos/             # 原片，不改动
├── photos/web/         # 屏幕版派生图（2000px）
├── photos/embed/       # 单文件版派生图（1400px）
├── assets/fonts/       # 字体及 OFL 许可
├── assets/fonts-subset/# 字体子集（单文件内嵌用）
├── review/             # 校准、总览图、截图
├── album.html          # 单文件成品：照片与字体内嵌
├── index.html          # 屏幕版（引用 photos/web）
└── print.html          # 印刷版（原图 + 出血、裁切线）
~~~

同一批照片出多个开本时，原片和派生图放公共目录，各开本用软链接指过去：

~~~text
albums/
├── _shared/
│   ├── photos/         # 原片 + web/ + embed/
│   ├── photos.json
│   ├── select.csv
│   ├── overview.jpg
│   └── fonts-subset/
└── <album>/
    ├── photos -> ../_shared/photos
    ├── photos.json -> ../_shared/photos.json
    └── assets/fonts-subset -> ../../_shared/fonts-subset
~~~

交付只发 `album.html`；软链接只服务工作目录，不进交付包。

### 3.2 album.json

~~~json
{
  "title": "示例相册",
  "subtitle": "人物 A · 人物 B",
  "date": "2026.10",
  "genre": "wedding",
  "size": { "width": 254, "height": 254, "unit": "mm" },
  "safe": 8,
  "gutter": 8,
  "edition": { "screen": true, "print": true },
  "print": { "bleed": 3, "cropMarks": true, "dpi": 300 },
  "calibration": {
    "reference_count": 5,
    "rules": [
      "主图占单页面积 55–70%，留白页不超过 45%",
      "正文 10pt、行高 1.95、图注距图 4mm",
      "每 4 个跨页出现 1 个低密度页"
    ]
  },
  "palette": {
    "paper": "#F4EFE5",
    "ink": "#26221C",
    "muted": "#7B7264",
    "line": "#C9BFAE",
    "accent": "#9A5233",
    "deep": "#2E3A30"
  },
  "fonts": [
    { "family": "Source Han Serif SC", "file": "fonts/serif-sc.otf", "weight": "200 900" },
    { "family": "Cormorant Garamond", "file": "fonts/serif-latin.ttf", "weight": "300 700" },
    { "family": "IBM Plex Sans SC", "file": "fonts/sans-sc.ttf", "weight": "400" }
  ],
  "type": {
    "display": { "font": "Source Han Serif SC", "size": 40, "leading": 1.25, "tracking": 0.14, "weight": 300 },
    "title":   { "font": "Source Han Serif SC", "size": 24, "leading": 1.5,  "tracking": 0.08, "weight": 300 },
    "body":    { "font": "Source Han Serif SC", "size": 10.5, "leading": 1.95, "tracking": 0.04, "color": "muted" },
    "caption": { "font": "Source Han Serif SC", "size": 8,   "leading": 1.8,  "tracking": 0.06, "color": "muted" },
    "label":   { "font": "IBM Plex Sans SC", "size": 7, "leading": 1.4, "tracking": 0.26, "color": "muted" },
    "latin":   { "font": "Cormorant Garamond", "size": 11, "leading": 1.4, "tracking": 0.14, "color": "muted" }
  },
  "folio": { "show": true, "start": 1, "position": "outer-bottom" }
}
~~~

规则：

- 尺寸单位毫米；页码、字号单位 pt；两者不混用。
- genre 决定默认风格包；覆盖色板、字体和权重时写进 design_notes。
- edition 只是渲染开关；屏幕版和印刷版必须来自同一份 spreads.json。
- safe 是成品内安全边；print.bleed 是成品外出血，分开计算。
- calibration.reference_count ≥ 3，rules ≥ 3 条且每条带数字；不足时 render 拒绝构建。
- 字体最多 3 套，必须带许可文件；色板 6 个角色，不允许未登记色值。

### 3.3 spreads.json

~~~json
{
  "spreads": [
    {
      "id": "s07",
      "role": "beat",
      "chapter": "第二章",
      "mode": "layout",
      "layout": "paired",
      "photos": [
        { "src": "photos/001.jpg", "page": "left",  "fit": "cover", "focus": [0.5, 0.36] },
        { "src": "photos/002.jpg", "page": "right", "fit": "cover", "focus": [0.5, 0.34] }
      ],
      "copy": [
        {
          "id": "s07-caption",
          "style": "caption",
          "page": "right",
          "x": 0.06, "y": 0.93, "w": 0.5, "h": 0.03,
          "color": "paper"
        }
      ]
    }
  ]
}
~~~

坐标规则：

- page 为 0 或 1 时，x/y/w/h 是单页比例，0–1。
- page 为 "spread" 时，x/y/w/h 是整跨页比例，用于跨中缝的图或文字。
- photo.page 可用 left/right/spread，等价于 0/1/spread；文字元素统一用 0/1/spread。
- 元素按数组顺序叠放，后面的盖住前面的。
- copy 数组只放位置和样式，正文用 id 指向 copy.json。
- mode 必填，只有 layout / elements；缺省按 layout 处理并警告。
- elements 页必须有 elements 数组；layout 页不得出现 elements 数组。
- 每本 elements 跨页不少于 3 个；cover / chapter / closing 必须是 elements。
- layout 适合 70–80% 的页面；elements 适合 20–30%。
- 版式槽位见 references/spread-recipes.md。

### 3.4 photos.json

~~~json
{
  "file": "001.jpg",
  "width": 2000,
  "height": 3000,
  "ratio": 0.667,
  "orientation": "portrait",
  "luma": 0.52,
  "contrast": 0.18,
  "saturation": 0.18,
  "warmth": 0.03,
  "detail": 0.21,
  "palette": ["#6F6A5E", "#C8BFA9"],
  "focus": [0.5, 0.36],
  "subjectBox": [0.38, 0.18, 0.24, 0.42],
  "date": "2026:10:01 10:00:00"
}
~~~

说明：

- focus 是建议值，来自肤色/显著度粗估，不保证准。
- subjectBox 由 AI 视觉标注或人工补；没有框的肖像按 crop_risk 处理。
- 分析结果用于排页，不修改原片，不生成派生图。

### 3.5 copy.json

~~~json
{
  "items": [
    {
      "id": "s02-title",
      "spread": "s02",
      "photo": null,
      "role": "title",
      "text": "示例章节题",
      "source": "ai",
      "status": "confirmed",
      "editedByUser": false
    },
    {
      "id": "s03-caption",
      "spread": "s03",
      "photo": "photos/001.jpg",
      "role": "caption",
      "text": "示例图注，只写画面可见内容。",
      "source": "user",
      "status": "confirmed",
      "editedByUser": false
    }
  ]
}
~~~

规则：

- source 只有 user / ai / mixed；status 只有 draft / confirmed。
- 每条绑定 spread；图注额外绑定 photo，禁止跨图。
- 改一个字回到 draft，必须重新确认。
- AI 不编关系、地点、日期、天气、经历。
- 用户往返用 copy-review.csv，格式与合并规则见 references/copy-review.md。

### 3.6 review.json

~~~json
{
  "album_digest": "sha256:...",
  "checked_pages": [1, 2, 3, 4, 5, 6],
  "reference_check": {
    "spreads": ["s01", "s05", "s10"],
    "references": ["align-41", "align-45", "align-46"],
    "max_gap": 0.08,
    "passed": true,
    "date": "2026-10-20"
  },
  "reviewer": "评审人",
  "notes": "封面、章节页、收尾已逐页核对"
}
~~~

规则：

- checked_pages 覆盖全部阅读页；印刷版还需覆盖封底和空白补页。
- reference_check.references ≥ 3、passed=true；图占/白边/字阶偏差 ≤ 10%，照片数按输入量归一后偏差 ≤ 1 张。
- album_digest 是 album + spreads + copy 的规范化摘要；任一文件变化，review 失效。
- reviewer 必须是实际看过页面的人，不能填 AI。
- 丢给 qa --deliver 校验，缺记录不交付。

### 3.7 改稿与重排

- spread id 稳定，不随页码变化；页码按顺序算。
- 插页、删页、换章后重算页码和章节标记；review 自动失效。
- copy 按 id 合并用户改动；只有改动条目回到 draft。
- 改动影响相邻跨页时，相邻页一起重排，不局部硬塞。

---

## 4. 工作流与质量门

### 步骤 0：建项目与确认规格

- 收集照片、称谓、日期、场景、题材。
- 确认开本、方向、页数、用途（屏幕 / 印刷 / 两者）。
- 未指定时：屏幕默认 10×10；印刷默认 12×12；成长/宠物 8×8；毕业 10×8；写真 11×14。
- 按 references/studio-calibration.md 做参考校准，写入 album.calibration。

**G0**：尺寸、方向、页数、照片数量、题材、版本六项齐全；reference_count ≥ 3、rules ≥ 3 且带数字。

### 步骤 1：分析照片

~~~bash
python3 src/analyze_photos.py photos -o photos.json --sheet review/overview.jpg
~~~

- 先看总览图，不逐张加载原图。
- 标记比例、明暗、主体、重复、不可用片。
- 输出 select.csv：score、flags、suggested_group；AI 定选，不自动淘汰。
- 闭眼、表情、穿帮人工标；脚本不做人脸识别。

**G1**：每张有比例和方向；重复片已标记；不可用片已剔除。

### 步骤 2：选片与叙事

产出一张表：

| 跨页 | 角色 | 章节 | 照片 | 版式 | 文案要点 |
| --- | --- | --- | --- | --- | --- |
| 01 | cover | — | 001 | cover | 主标题、人物 |
| 02 | chapter | 第一章 | 002 | chapter | 章节题、引文 |
| 03 | beat | 第一章 | 003 / 004 | hero-aside | 场景、人物 |

规则：

- 先定每章页数，再倒推选片；不为用完照片硬加页。
- 每张照片只出现一次；跨章重复要有理由。
- 章节开场、高潮、收尾用最强主图。
- 近似照片只有读出动作变化时才并置。

**G2**：每章有开场/推进/收尾；所有照片有归属；没有连续三页同一种构图。

### 步骤 3：逐跨页设计

- 给每页标 mode；封面、章节、收尾及至少 3 个跨页用 elements 定制，其余走 layout。
- 按 references/spread-recipes.md 选槽位，填照片、焦点、文案。
- 主体框按 references/subject-boxes.md 标注；关键页 crop_risk = 0。
- 先排无字主图页，再排文字页。
- 文案与版式分开推进：先定每页语义，再写具体文字。

**G3**：每页有视觉重心；文字框不压主体；裁切焦点已标注；mode 完整，关键页为 elements。

### 步骤 3A：文案与确认

三种来源：用户提供、AI 起草、混合。规则：

- source = user / ai / mixed；status = draft / confirmed。
- draft 可预览，交付必须全部 confirmed。
- 改一个字回到 draft；只重确认改动条目。
- AI 不编事实；不确定就留空或问。
- 往返用 copy-review.csv，见 references/copy-review.md。

**G3A**：交付文案全部 confirmed；AI 文案无事实性编造。

### 步骤 4：渲染

~~~bash
node src/render.mjs . --edition screen --out index.html
node src/render.mjs . --edition print  --out print.html
~~~

- 两个版本同源；只允许边距、出血、阴影、裁切线不同。
- 静态 HTML，内嵌 CSS，相对路径引用照片和字体。
- 先看封面、章节、收尾；印刷版再核对出血和裁切线。

**G4**：两版无报错；字体、图片全部加载；内容摘要一致；calibration 与 mode 校验通过。

### 步骤 5：自动质检

~~~bash
node src/qa.mjs .
node src/shoot.mjs . --out review --scale 2
~~~

检查项与判定见 references/qa-checklist.md。

**G5**：无缺图、溢出、出界、压中缝、过小文字；calibration、mode、关键页全部通过。

### 步骤 6：逐页目检

- 先看全册缩略总览，判断节奏和密度。
- 再按 2 倍图逐跨页看：脸、手、头纱、礼服、图注、断行、对比。
- 改稿后重新截图，不复用旧图。
- 写 review.json：checked_pages 覆盖全册，参考对照按 8.3 记录。

**G6**：每页实际看过；问题归零或已说明；review 完整且 digest 一致。

### 步骤 7：交付

- 交付整个目录，不只 index.html。
- 屏幕版 + 印刷版同时交付；内容一致。
- 附交付说明：开本、页数、字体、浏览、打印、出血和色彩注意事项。
- 用户确认后才算完成；未确认版本标草稿。

~~~bash
node src/qa.mjs . --deliver
~~~

review 缺失、digest 不一致、参考对照未通过，任一阻断交付。

---

## 5. 设计系统

### 5.1 开本

| 开本 | 方向 | 单页 mm | 对开 mm | 推荐题材 |
| --- | --- | --- | --- | --- |
| 8×8 | 方 | 203.2 × 203.2 | 406.4 × 203.2 | growth、pet |
| 10×10 | 方 | 254 × 254 | 508 × 254 | wedding、anniversary |
| 12×12 | 方 | 304.8 × 304.8 | 609.6 × 304.8 | wedding、anniversary |
| 10×8 | 横 | 254 × 203.2 | 508 × 203.2 | graduation、growth |
| 11×8 | 横 | 279.4 × 203.2 | 558.8 × 203.2 | graduation |
| 8×10 | 竖 | 203.2 × 254 | 406.4 × 254 | portrait |
| 8×11 | 竖 | 203.2 × 279.4 | 406.4 × 279.4 | portrait |
| 11×14 | 竖 | 279.4 × 355.6 | 558.8 × 355.6 | portrait、wedding |
| A4 | 竖 | 210 × 297 | 420 × 297 | portrait、打样 |

规则：

- 英寸按 25.4mm 精确换算；支持自定义毫米尺寸。
- 开本只改画布，不改版式比例；换开本按 mm 重算版心和字号。
- 横竖比例变化大时重排版，不硬缩放。
- 字号不随开本线性缩放：小开本正文 ≥ 9.5pt，大开本 ≤ 12pt。
- 默认：屏幕 10×10；印刷 12×12 或 11×14。

### 5.2 网格与边距

- 单页外边距 18–22mm；中缝安全区 ≥ 10mm。
- 12 列网格，列间距 4mm；图、文、线对齐网格或边距线。
- 基线 4.5mm；正文行高取基线整数倍。
- 图注距图 3–5mm，全册一致。
- 页码距外下角 12–15mm。

### 5.3 字体与字阶

- 最多 3 套：宋体（标题/正文）、衬线英文（数字/英文）、小号无衬线（标签/页码）。
- 字号：display 36–48pt；title 20–26pt；body 9.5–11pt；caption 7.5–8.5pt；label 6.5–7.5pt。
- 正文行高 1.8–2.0；标题 1.2–1.4。
- 中文标题字距 0.08–0.16em；标签 0.2–0.3em；正文 0.02–0.06em。
- 开启标点挤压、避头尾；关闭英文断词；避免孤字。
- 正文对比度 ≥ 4.5:1；反白只在深色区域。

### 5.4 色彩

- 从照片提取 3–5 个主色，锁定：纸色、墨色、次要文字、线条、强调色、深色页。
- 纸色不用纯白；墨色不用纯黑；强调色面积 ≤ 10%。
- 深色页只用于章节转折和收尾，全册 ≤ 2–3 页。
- 同一跨页 ≤ 3 个色块；色块对齐网格。

### 5.5 版式原型库

| id | 用途 | 构图 | 关键限制 |
| --- | --- | --- | --- |
| cover | 封面 | 满版主图 + 标题/姓名 | 标题不压脸；标题区干净 |
| chapter | 章节页 | 色块或纸面 + 大字号 + 1 张小图 | 深色页 ≤ 2 |
| bleed | 单页满版 | 1 图填满单页 | 单轴裁切 ≤ 30% |
| panorama | 跨页满版 | 横图跨中缝 | 仅 3:2 以上；主体避中缝 |
| paired | 双页并置 | 左右各 1 图，同场景 | 视线/动作呼应 |
| hero-aside | 主图 + 文字页 | 一页大图，一页文字/小图 | 文字页留白 ≥ 35% |
| triptych | 三联 | 3 图同高、同基线 | 只用于动作序列或细节组 |
| quiet | 留白单图 | 纸面 + 3:4 框 + 图注 | 图面积 ≤ 55% |
| grid | 2×2 / 3×2 | 同组表情/细节 | 单元格裁切比例一致 |
| closing | 收尾 | 小图 + 日期/版权 | 与封面呼应 |

硬规则：

- 连续 3 页不得使用同一原型。
- 每 4 个跨页至少 1 个留白页。
- 章节开场必须是 bleed、panorama 或 chapter，不用 grid。
- 每本至少 3–5 个跨页用 elements 定制；封面、章节、收尾必须在此列。
- 30 个横竖变体与逐元素坐标见 references/spread-recipes.md。

### 5.6 裁切与主体保护

- 默认允许 cover 裁切，但必须有主体框和焦点。
- contain 用于留白页，不裁切。
- 单轴裁切 ≤ 25–30%；超过换槽位或 contain。
- 3:4 竖图进方页、3:2 横图进 2:1 跨页是常见情况，逐张检查头顶和眼睛。
- 合影不裁边缘人物；头纱、裙摆、手优先完整。
- 分辨率：屏幕 ≥ 200 DPI；印刷 ≥ 300 DPI，240–300 警告，< 240 阻断。
- 禁止拉伸、CSS 蒙版切脸、背景图替代 img。
- 主体框与裁切算法见 references/subject-boxes.md 和 references/spread-recipes.md。

### 5.7 节奏

- 密度循环：大开 → 中景组图 → 细节 → 留白。
- 章节开场用最强主图；中段组图和细节；结尾留白或短文。
- 全册至少 3 次翻页惊喜：跨页全景、深色章节页、极简留白页。
- 相邻对开不重复同一视线方向、同一文字位置。
- 好片集中在前 2/3；收尾收得住。

### 5.8 页面家具

- 页码：外侧下角，6.5–7.5pt；满版图页可省略。
- 页码 = 跨页序号 × 2 + 页内序号 + 1；封面不编号，删页不补号。
- 章节标记只在章节页出现。
- 图注贴对应照片，不跨图。
- 版权页放最后一页：书名、日期、人物、字体、制作说明。
- 家具位置按章节统一，不逐页漂移。

### 5.9 题材风格包

| genre | 气质 | 色板 | 字体 | 版式偏好 | 文案语气 | 默认开本 |
| --- | --- | --- | --- | --- | --- | --- |
| wedding | 克制、暖金、留白 | 米白 / 墨 / 深绿 / 赤陶 | 宋体 + 衬线英文 | bleed 35%、paired 20%、quiet 20% | 含蓄短句 | 10×10 / 12×12 |
| growth | 明亮、轻快、时间线 | 暖白 / 浅木 / 天蓝 | 宋体 + 圆润无衬线 | grid 30%、quiet 25%、timeline 20% | 日常叙述 | 8×8 / 10×8 |
| graduation | 清爽、editorial | 冷白 / 藏蓝 / 银灰 | 黑体 + 无衬线大写 | grid 30%、bleed 25%、portrait 20% | 短句 + 日期 + 校名 | 10×8 / A4 |
| anniversary | 复古、档案感 | 米黄 / 酒红 / 墨绿 | 衬线 + 仿宋 | paired 30%、quiet 25%、timeline 20% | 回望式长句 | 12×12 |
| pet | 活泼、暖、奶油 | 奶油 / 赤陶 / 草绿 | 圆体 + 无衬线 | grid 30%、close-up 30%、bleed 20% | 幽默短句 | 8×8 |
| portrait | 画廊、极简 | 冷白 / 炭黑 / 肤色 | 细衬线 + 无衬线大写 | quiet 30%、bleed 30%、single 25% | 诗性短句 | 11×14 / A4 |

规则：

- 一本书只选一个风格包；跨题材必须用户确认。
- 每个风格包必须给全：6 个色值、3 套字体、5 档字号、4 个权重、文案语气、默认开本。
- 只有色板不同、字体和权重相同的，不算风格包。
- 完整 token 见 references/genre-packs.md；P0/P1 先做 wedding + portrait。

### 5.10 参考校准

- 建 20–30 组对开参考库，每本选 3–5 组同题材同开本。
- 量 9 项：主图面积、留白、边距、字阶、图注距、元素数、文字宽、节奏周期、满版率。
- 写 3 条带数字的规则进 album.calibration；只学比例，不抄图序和构图。
- 测量表、初始区间、反抄袭、输出模板见 references/studio-calibration.md。

---

## 6. HTML 输出

### 6.1 两个版本，同源

| 版本 | 文件 | 页面尺寸 | 用途 |
| --- | --- | --- | --- |
| 屏幕版 | index.html | 成品尺寸，无出血 | 浏览、发客户、审稿 |
| 印刷版 | print.html | 成品 + 2×出血 | 打样、印厂沟通、打印 |

- 两个版本由同一份 album + spreads + copy 渲染，只允许边距、出血、阴影、裁切线不同。
- 内容一致性由摘要保证：页序、照片、文案、焦点必须相同。
- 不做双维护；改稿只改一处。

### 6.2 屏幕版

- 桌面：竖向滚动的对开列表，每跨页一张纸，轻微书脊阴影。
- 工具栏：适合窗口 / 100% / 打印 / 页码。
- 键盘左右翻跨页；双击在适合窗口和 100% 之间切换。
- 适合窗口整跨页可见；100% 按 96dpi 物理尺寸显示。
- 屏幕版不显示出血、裁切线、安全区。
- 平板/手机切单页，规则见 references/accessibility-performance.md。

### 6.3 印刷版

- 页面尺寸 = 单页 × 2 + 2×出血；高度 + 2×出血；10×10、3mm → 514×260mm。
- 坐标仍按成品写；渲染时整体偏移出血量，满版图延伸进出血。
- 裁切线画在出血区，长 3mm，0.25pt，100% 黑；安全区默认关闭。
- 去书脊阴影、圆角、纸张纹理、屏幕渐变；背景和图片覆盖到出血边。
- sRGB；print-color-adjust: exact；不做 CMYK 转换。
- 300 DPI 目标；< 240 阻断，240–300 警告。
- 页数偶数；封底按对开处理；不足补空白页。
- 浏览器打印不是 RIP；正式印刷以打样为准。
- 颜色、书脊、封面、印厂交接见 references/print-handoff.md。

### 6.4 技术约束

- 单文件 HTML + 同目录资源；CSS 内嵌。
- 字体 @font-face 相对路径；照片 img 相对路径。
- 不引用 CDN、在线字体、统计脚本、外部图片。
- 内容不依赖 JS；禁用 JS 仍能看到完整页面。
- 图片 alt、lang=zh-CN、打印隐藏工具栏。
- 打印对话框需开“背景图形”。
- 资源目标：屏幕版 ≤ 25MB；印刷版按原图；字体 ≤ 6MB。
- 响应式、无障碍、性能细则见 references/accessibility-performance.md。

### 6.5 字体

- 三套：思源宋体、Cormorant Garamond、IBM Plex Sans SC。
- 字重 300/400/600；中文子集化；总量 ≤ 6MB。
- 回退链写清楚；测试中文标点、英文数字、竖排、生僻字。
- 缺字报错，不静默回退；字体与 OFL 放 fonts/。

---

## 7. 工具链

### 7.1 analyze_photos.py

输入照片目录；输出 photos.json、select.csv、总览图。

- EXIF 方向、尺寸、比例、时间。
- 亮度、对比、饱和度、色温、主色。
- pHash 去重、拉普拉斯模糊分、曝光剪切。
- 总览缩略图；不做人脸识别，subjectBox 由 AI/人工标注。

### 7.2 render.mjs

输入 album + spreads + copy + 资源；输出屏幕版或印刷版。

- 校验字段、文件、坐标、文案状态。
- 槽位计算、毫米转 px、字体/色板/风格包注入。
- subjectBox + 焦点求裁切，输出 object-position 和 crop_risk。
- 页码、书脊、工具栏、出血偏移、裁切线。
- 校验 calibration、mode；生成 album_digest。
- 失败给可定位错误，不输出半成品。

### 7.3 qa.mjs

检查结构、视觉、数据和交付条件；完整表见 references/qa-checklist.md。

- 缺图、缺字体、字体回退、溢出、出界、压中缝、字号。
- 裁切、crop_risk、DPI、出血、裁切线、页数、双版本一致。
- calibration、mode、review、参考对照；--deliver 失败即阻断。

### 7.4 shoot.mjs

Chrome headless 截图。

- 按对开截图，默认 2×；先渲染单跨页再整页截，避免页面留白。
- 截图前强制 zoom=1。
- 输出 review/shots/<spread-id>.png。
- 不依赖 Playwright。
- 截图是可再生成物：确认后删除，交付目录只留 review/contact.jpg。

### 7.3a grade_photos.py

- 统计每张图的 RGB 均值，取全组中位数为目标，按比例拉平白平衡与曝光（增益限制 0.8–1.25）。
- 输出 `photos/graded/`，保留原图；渲染优先读 graded。
- 只做“同一组照片看起来像同一次拍摄”，不做风格化调色；婚礼常见的暖/冷偏色靠这一步收敛。

### 7.3b print_spec.mjs

- 输入页数、纸张厚度、装订方式；输出书脊厚度、封面展开尺寸、每跨页爬移量。
- 写 `print-spec.json` 和 `review/print-spec.md`，作为印厂交接单。
- 书脊 = 印张数 × 纸张厚度；爬移按签名内剩余印张数递减，锁线约为一半。

### 7.4a contact.py

- 把 review/shots/*.png 合成 review/contact.jpg，默认 2 列。
- 总览用于快速过一遍节奏，不替代逐页目检。

### 7.5 measure.mjs

输入 text、style、box（mm）；输出行数、高度、断行、溢出。

- 用实际字体测量，走 headless Chrome。
- 中文断行计入标点挤压和避头尾。
- 独立工具，不挂在 render 里；渲染后的溢出由 qa.mjs 在浏览器里直接查。
- 用途是排版前预估文案占多少行，避免反复渲染试。

### 7.6 copy-io.mjs

- export：copy.json → copy-review.csv + copy.md。
- import：校验 id/spread/status，按 id 合并，改动置 draft，输出 diff。
- 已存在 copy-review.csv 时先备份，不静默覆盖。
- 格式与规则见 references/copy-review.md。

### 7.7 make_web_images.py

- 生成 photos/web/，长边 ≤ 2000px，JPEG q82；不修改原片。
- `--dest photos/embed --max 1400 --quality 74` 生成单文件内嵌用的小图。
- 记录派生图与源文件（manifest.json）；屏幕版引用 web，印刷版引用原图。
- 跑完更新资源清单，供 6.4 的体积检查。

### 7.8 subset_fonts.py

- 提取 album/spreads/copy 里实际出现的字符，裁剪字体到 WOFF 子集。
- 输出 assets/fonts-subset/，供 `render.mjs --embed` 内嵌；24MB 中文字体可压到约 150KB。
- 依赖 fontTools，装在仓库公共目录（如 `.tooling/pylibs`），不随 Skill 分发。

---

## 8. 质检

### 8.1 自动检查

| 项 | 判定 | 处理 |
| --- | --- | --- |
| 缺图/缺字体 | 404 或 naturalWidth=0 | 阻断 |
| 文字溢出 | scrollHeight > clientHeight + 2px | 阻断 |
| 元素出界 | 超出对开边界 | 阻断 |
| 压中缝 | 非跨页元素进入中缝 ±8mm | 警告/阻断 |
| 字号过小 | 正文 < 9.5pt；图注 < 7pt | 阻断 |
| 裁切过大 | 单轴 > 30% | 警告 |
| crop_risk | 关键页 > 0 | 阻断 |
| DPI 不足 | 屏幕 < 200 警告；印刷 < 240 阻断、240–300 警告 | 警告/阻断 |
| 出血/裁切线 | 未覆盖或缺失 | 阻断 |
| 页数奇数 | 印刷版 | 阻断 |
| 双版本不一致 | 页序/照片/文案摘要不同 | 阻断 |
| 重复用图 | 同一文件 > 1 次 | 警告 |
| 字体回退 | document.fonts.check 失败 | 阻断 |
| 校准不足 | reference_count < 3 或 rules < 3 | 阻断 |
| 定制页不足 | elements < 3 | 阻断 |
| 关键页未定制 | cover/chapter/closing 非 elements | 阻断 |
| 评审缺失/过期 | review 缺失或 digest 不匹配 | 阻断 |
| 参考对照未通过 | references < 3 或图占/白边偏差 > 10% | 阻断 |

### 8.2 目检

- 脸、手、头纱、裙摆、合影边缘完整。
- 图注贴对照片，不跨图。
- 文字不被亮部/杂点吃掉；断行自然。
- 相邻对开密度、视线、文字位置有变化。
- 封面、章节、收尾成立；页码和图注统一。
- 完整清单见 references/qa-checklist.md。

### 8.3 参考对照

- 固定 30 组外部参考对开：Align Album Design 的 5 个项目，900×450，2:1。
- 抽 3 个本册跨页，量 5 项：图占、左右白边、上下白边、照片数、文字块数。
- 与参考中位数比：图占、白边、字阶偏差 ≤ 10%；照片数按输入量归一后偏差 ≤ 1 张；文字块数只记录。
- 结果写 review.json 的 reference_check；references 至少 3 组，passed=true。
- 参考只做版式对照，不复制照片顺序、构图和文案。

### 8.4 回归

- 金样三本：wedding 10×10、growth 8×8、portrait 11×14，各两版。
- 9 开本冒烟；DOM 盒子一致；像素差 < 1%。
- 改 render/CSS/字体/槽位，必须重跑金样。
- 没有回归记录，不发布。

---

## 9. Skill 目录

~~~text
photo-album-design-skill/
├── SKILL.md
├── references/
│   ├── spread-recipes.md
│   ├── studio-calibration.md
│   ├── subject-boxes.md
│   ├── genre-packs.md
│   ├── print-handoff.md
│   ├── copy-review.md
│   ├── accessibility-performance.md
│   └── qa-checklist.md
├── src/
│   ├── analyze_photos.py
│   ├── render.mjs
│   ├── qa.mjs
│   ├── shoot.mjs
│   ├── measure.mjs
│   ├── copy-io.mjs
│   ├── make_web_images.py
│   ├── contact.py
│   ├── subset_fonts.py
│   └── review.mjs
├── templates/
│   ├── album.json
│   ├── spreads.json
│   ├── copy.json
│   └── review.json
└── assets/
    └── fonts/            # 3 套字体 + OFL
~~~

SKILL.md 包含：frontmatter、何时使用/不用、输入确认、步骤 0–7、每步质量门、机器强制项、常见错误、交付模板。

---

## 10. 实施计划

### P0：屏幕版样册（约 2–3 天）

- schema（album/spreads/copy/review）与校验。
- 9 开本尺寸矩阵；render 屏幕版。
- 6 个原型 + 槽位表（references/spread-recipes.md）。
- measure.mjs + 文案预算。
- 参考校准表 3–5 组。
- 8–12 跨页 wedding 样册，至少 3 页 elements。

验收：1440 屏幕无溢出/缺图；3 跨页与 align-41/45/46 对照，图占/白边偏差 ≤ 10%，照片数按输入量归一，逐页目检通过。

### P1：印刷版 + 质检（约 2–3 天）

- print.html：出血、裁切线、安全区、DPI。
- 打印测试页（references/print-handoff.md）先过。
- 字体子集化；选片筛查；copy-io；web 派生图。
- 10 个原型；qa + shoot；review + --deliver 门禁。
- 28 张照片 → 14 跨页完整样册；9 开本回归。

验收：自动检查归零；目检通过；出血/裁切正确；review 覆盖全册；改一页不影响其他页。

### P2：题材与文案闭环（约 2–3 天）

- 六种题材完整 token（references/genre-packs.md）。
- copy 往返（references/copy-review.md）。
- 30 组参考库；补其他工作室和题材；每种题材样张 + 参考对照。
- 三本金样 + 9 开本回归。
- SKILL.md 与打包。

验收：换新照片只改 JSON 能出同质量；六种题材不是只换颜色；各过一次参考对照。

---

## 11. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| 文案编造事实 | 信任问题 | 只写可见内容；姓名/日期/地点用户提供 |
| 裁切切脸 | 返工 | subjectBox + 裁切求解 + 目检 |
| 版式趋同 | 不像影楼 | 3–5 页 elements + 校准 + 参考对照 |
| AI 自评偏乐观 | 以为达标实际不像 | 参考对照 + 人工复核关键页 |
| 约束只写在文档 | 交付绕过 | render 校验 calibration/mode，qa --deliver 校验 review |
| 字体文件大 | 首屏慢 | 子集化 ≤ 6MB；缺字报错 |
| 屏幕字小 | 阅读差 | 适合窗口/100%；正文 ≥ 9.5pt |
| 双版本分叉 | 不一致 | 同源 + 摘要校验 |
| 打印不可控 | 色彩/缩放偏差 | 先打测试页；以印厂打样为准 |
| 六题材同质化 | 只换颜色 | token 全套 + 每种样张 + 参考对照 |
| 9 开本回归大 | 小开本溢出 | 尺寸矩阵 + 冒烟 + 字号下限 |
| 文案确认反复 | 拖长 | CSV 往返 + 只重确认改动 |
| 照片风格差异 | 整本花 | 统一色板；轻度统一色调（不生成新图） |
| 侵权/隐私 | 合规 | 全本地；不调用在线图片服务 |

---

## 12. 决策记录与剩余问题

### 已确认

| 项 | 决定 |
| --- | --- |
| 开本 | 9 种 + 自定义毫米 |
| 版本 | 屏幕 + 印刷，同源 |
| 题材 | 六种风格包 |
| 文案 | 用户 / AI / 混合，交付前确认 |

### 剩余问题

1. 印刷出血 3mm、安全边 8mm 是否匹配你的印厂？需要裁切线吗？
2. 印刷照片低于 300 DPI 时，允许本地超分，还是只提示换片？
3. copy-review.csv 作为用户编辑格式，是否可接受？还是坚持 Markdown？
4. P0 先做 wedding 还是 portrait 样册？
5. 是否需要单页打印版（print-single.html），还是只保留对开？
