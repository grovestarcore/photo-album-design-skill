# 目录约定

这份约定对所有相册项目生效，单本和多开本各一套，不再按项目临时决定。

目的：项目可以整体搬走、交给别人重跑；交付物只有 HTML；不会每次生成出不同的目录。

## 单本

```text
my-album/
├── photos/
│   ├── sources/            原片，真实文件（cp，不是软链）
│   └── embed/              1400px 派生图（单文件版用）
├── photos.json             比例、明暗、keep 框
├── meta/
│   ├── album.json
│   ├── spreads.json
│   ├── copy.json
│   └── review.json
├── review/
│   ├── overview.jpg
│   ├── select.csv
│   ├── pages.json
│   ├── contact.jpg
│   └── shots/
├── assets/
│   └── fonts/{选中的字体.ttf, OFL-*.txt}  # 只链 3–4 套
├── album.html              单文件成品
└── print.html              印刷版
```

`index.html` 可选，是同一个单本的屏幕快速预览版（`render.mjs --edition screen`），不是目录总览。

## 多开本

```text
albums/<project>/
├── README.md
├── index.html              可选：九开本总览入口（封面以 data URI 内嵌）
├── _shared/
│   ├── photos/
│   │   ├── sources/        原片，真实文件（cp，不是软链）
│   │   └── embed/          1400px 派生图，九本共用
│   ├── photos.json
│   ├── overview.jpg
│   └── select.csv
├── build/
│   ├── 08x08/
│   │   ├── album.html
│   │   ├── print.html
│   │   ├── meta/{album,spreads,copy,review}.json
│   │   ├── review/{pages.json,contact.jpg,shots/}
│   │   ├── photos      -> ../../_shared/photos
│   │   ├── photos.json -> ../../_shared/photos.json
│   │   └── assets/fonts/{选中的字体.ttf, OFL-*.txt}
│   ├── 10x10/ … 12x12/ 10x08/ 11x08/ 08x10/ 08x11/ 11x14/ a4/
└── tools/
    ├── make_book.py        本项目版式
    └── build_all.sh        九本一起重建
```

开本目录名固定为：`08x08` `10x10` `12x12` `10x08` `11x08` `08x10` `08x11` `11x14` `a4`。

## 硬规则

| 规则 | 判定 |
| --- | --- |
| 原片是拷贝 | `photos/sources` 里不能有软链；`find … -type l` 必须为 0 |
| review 不落在根目录 | 根目录不许有 `review/`；每本只在 `build/<开本>/review/` |
| 不许有 gallery | 根目录不许有 `gallery/`；总览页封面用 `data:image/jpeg;base64` 内嵌 |
| 软链 | 只允许 `build/<开本>/photos`、`build/<开本>/photos.json`，以及 `build/<开本>/assets/fonts/` 下逐个字体/OFL 链到 skill 字体库；其他一律实体文件 |
| 数据只在 meta | `album.json` / `spreads.json` / `copy.json` / `review.json` 只在 `meta/` |
| index 自包含 | 可选；不能引用 `gallery/`，也不能依赖项目外的图 |
| tools 归项目 | 版式与批量脚本放项目 `tools/`；Skill 的 `src/` 不随项目改 |
| 可重建 | 删掉 `build/` 后，`bash tools/build_all.sh` 能原样重出九本 |

旧项目如果整目录 `assets -> skill/assets`、或没有 `photos.json` 软链，仍能跑；`check` 会报 warning，新项目按上面的写法。

## 命令

~~~bash
# 新项目：拷原片、建 _shared、建九本 build/<开本>、连好三处软链
python3 src/layout.py init albums/my-album --photos /path/to/photos

# 只建指定开本
python3 src/layout.py init albums/my-album --photos /path/to/photos --sizes 10x10,a4

# 检查现有项目；--strict 把 warning 也当失败
python3 src/layout.py check albums/my-album
python3 src/layout.py check albums/my-album --strict
~~~

`init` 不做三件事：不分析照片、不生成版式、不渲染。跑完 `init` 再按 `SKILL.md` 的流程往下走。

## 为什么这样定

- **原片必须是拷贝**：软链在 Finder 里是替身，换机器、发人、删原目录都会断；照片是相册的底，不能悬空。
- **review 跟本走**：九本的截图、pages.json、校准数据完全不同，放根目录会互相覆盖。
- **不允许 gallery**：多一个目录就多一份要同步的东西；总览页只需要九张封面，内嵌进一个 HTML 就够了。
- **只留三处软链**：它们都指向项目内或 Skill 内，随目录整体移动不会断；其余软链一律视为目录漂移。

改这份约定时，同时改 `src/layout.py` 和本文件，再迁移已有项目；不要在单个项目里临时改结构。
