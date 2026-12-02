# 题材风格包

> 主方案 5.9 的 token 细化。数值是开工起点，必须用样张和参考校准覆盖。
> 只有色板不同、字体和权重相同的，不算风格包。

---

## 通用规则

- 六种题材各一套 token；一本书只选一套。
- 每套必须给全：6 个色值、3 套字体、5 档字号、4 个版式权重、文案语气、默认开本。
- 字号按 254mm 方册写；换开本按 mm 重算，下限不变。
- 权重是建议比例，不是硬配额；一本书里可以有偏差，但不能连续偏离。
- 风格包可以被 album.json 覆盖，覆盖理由写进 design_notes。

---

## wedding

| 项 | 值 |
| --- | --- |
| 色板 | paper #F5F0E6 / ink #23201B / muted #7C7466 / line #C9BEA9 / accent #9B5A3C / deep #2E3A30 |
| 字体 | Noto Serif SC（标题/正文）、Cormorant Garamond（英文/数字）、IBM Plex Sans SC（标签）；题字可用 Ma Shan Zheng |
| 字号 | display 42 / title 28 / body 10 / caption 8.5 / label 7.5（正文字重 400） |
| 权重 | bleed 35 / paired 20 / quiet 20 / hero 15 / grid 10 |
| 文案 | 含蓄短句，8–20 字；图注 8–24 字；少形容词 |
| 默认开本 | 10×10、12×12 |

## growth

| 项 | 值 |
| --- | --- |
| 色板 | paper #FBF7EE / ink #2B2924 / muted #7E7A70 / line #D9D2C2 / accent #7FA6B8 / deep #4E6B5A |
| 字体 | LXGW WenKai GB（标题/正文，楷体）、Lora（英文/数字）、DM Sans（标签）；落款可用 Zhi Mang Xing |
| 字号 | display 36 / title 26 / body 10 / caption 8.5 / label 7.5 |
| 权重 | grid 30 / quiet 25 / timeline 20 / hero 15 / bleed 10 |
| 文案 | 日常叙述，20–60 字；时间、年龄、地点由用户给 |
| 默认开本 | 8×8、10×8 |

## graduation

| 项 | 值 |
| --- | --- |
| 色板 | paper #F7F8F6 / ink #1F252B / muted #6F7880 / line #C9D0D4 / accent #2F4A63 / deep #1B2A36 |
| 字体 | Chiron Hei HK（标题）、Montserrat（英文/数字）、DM Sans（标签/正文小字） |
| 字号 | display 38 / title 26 / body 10 / caption 8 / label 7 |
| 权重 | grid 30 / bleed 25 / hero 20 / quiet 15 / paired 10 |
| 文案 | 短句 + 日期 + 校名；不编专业、去向 |
| 默认开本 | 10×8、A4 |

## anniversary

| 项 | 值 |
| --- | --- |
| 色板 | paper #F3EBDD / ink #2A211B / muted #7A6A5A / line #CBB89E / accent #7E2F2A / deep #3B3A2A |
| 字体 | LXGW Zhuque Fangsong（标题/正文，仿宋）、EB Garamond（英文/数字）、IBM Plex Sans SC（标签）；题头可用 Zhi Mang Xing |
| 字号 | display 40 / title 27 / body 10 / caption 8.5 / label 7.5 |
| 权重 | paired 30 / quiet 25 / timeline 20 / bleed 15 / grid 10 |
| 文案 | 回望式长句，40–80 字；年份对照必须用户确认 |
| 默认开本 | 12×12 |

## pet

| 项 | 值 |
| --- | --- |
| 色板 | paper #FBF3E4 / ink #2C2620 / muted #7E7164 / line #DCCAB0 / accent #B45F3F / deep #4C5B3A |
| 字体 | Noto Sans SC（标题/正文）、Nunito（英文/数字）、DM Sans（标签） |
| 字号 | display 38 / title 27 / body 10 / caption 8.5 / label 7.5 |
| 权重 | grid 30 / hero 25 / quiet 20 / bleed 15 / paired 10 |
| 文案 | 幽默短句，6–18 字；拟人但不编事实 |
| 默认开本 | 8×8 |

## portrait

| 项 | 值 |
| --- | --- |
| 色板 | paper #F6F5F2 / ink #1E1E1C / muted #6E6B66 / line #C9C5BC / accent #8A5A44 / deep #2F3336 |
| 字体 | Noto Serif SC Light（标题/正文）、Playfair Display（英文/数字）、IBM Plex Sans SC（标签）；点缀可用 Long Cang |
| 字号 | display 44 / title 28 / body 10 / caption 8.5 / label 7.5 |
| 权重 | quiet 30 / bleed 30 / hero 25 / paired 10 / grid 5 |
| 文案 | 诗性短句，6–20 字；不解释画面 |
| 默认开本 | 11×14、A4 |

---

## 校验

- 六套色板两两之间，至少有 3 个角色明显不同（纸色、强调色、深色页）。
- 字体搭配六套必须两两不同：中文主字体要分到衬线 / 楷体 / 黑体 / 仿宋至少四类（见下表）。
- 用 `node src/fonts.mjs . --suggest <题材>` 生成一套，再按 `assets/fonts/catalog.json` 的 mood 调整；不要回到固定三件套。

| 题材 | 中文主 | 拉丁 | 标签 | 点缀 |
| --- | --- | --- | --- | --- |
| wedding | Noto Serif SC | Cormorant Garamond | IBM Plex Sans SC | Ma Shan Zheng |
| growth | LXGW WenKai GB | Lora | DM Sans | Zhi Mang Xing |
| graduation | Chiron Hei HK | Montserrat | DM Sans | — |
| anniversary | LXGW Zhuque Fangsong | EB Garamond | IBM Plex Sans SC | Zhi Mang Xing |
| pet | Noto Sans SC | Nunito | DM Sans | — |
| portrait | Noto Serif SC | Playfair Display | IBM Plex Sans SC | Long Cang |
- 权重差异要能在一本 12 跨页的书里看出来，例如 pet 的 grid 明显多于 portrait。
- 样张对照时，把两本不同题材放一起，应能看出气质差异，而不是只看到颜色不同。
