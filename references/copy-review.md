# 文案确认与往返

> 主方案 3.5 / 3.7 的执行细则：copy.json、copy-review.csv、copy.md 的关系与合并规则。
> 目标：用户能直接改，程序能可靠合并，不靠解析自由格式的 Markdown。

---

## 1. 三个文件

| 文件 | 角色 | 谁改 |
| --- | --- | --- |
| copy.json | 唯一数据源，渲染读取 | 程序 / AI |
| copy-review.csv | 用户编辑的确认表 | 用户 |
| copy.md | 只读阅读版，按跨页排列 | 程序生成 |

不要把正文写进 spreads.json；spreads 只引用 copy id。

---

## 2. copy-review.csv

UTF-8，带表头，逗号分隔，字段含逗号时用双引号包住。

~~~csv
id,spread,role,source,status,text
s02-title,s02,title,ai,confirmed,示例章节题
s03-caption,s03,caption,user,confirmed,"示例图注，只写画面可见内容。"
s07-body,s07,body,ai,draft,"他单膝跪下的那一刻，江面刚好起风。"
~~~

字段：

- id：稳定，不可改；重复 id 直接报错。
- spread：所属跨页，不可改；用于排序和校验。
- role：title / subtitle / body / caption / label / folio。
- source：user / ai / mixed。
- status：draft / confirmed。
- text：正文；允许逗号，不允许换行。

---

## 3. copy.md

只读阅读版，方便整本通读，不用于回写。

~~~markdown
# 示例相册 · 文案确认

## s02 · 封面

- [confirmed] s02-title（title / ai）
  示例章节题

## s03 · 第一章

- [confirmed] s03-caption（caption / user）
  示例图注，只写画面可见内容。
~~~

---

## 4. 导入规则

copy-import.mjs 读取 CSV：

1. 校验表头、id 唯一、spread 存在、role 合法、status 合法。
2. 按 id 找 copy.json 条目；未知 id 报错，不新增。
3. 文本变了：更新 text，status 置 draft，记 editedByUser=true。
4. 文本没变但用户把 status 改成 confirmed：只改状态。
5. 文本没变、状态也没变：跳过。
6. 生成 diff：改了哪些 id、从什么改成什么、哪些回到 draft。

不允许：

- 通过 CSV 改 spread 或 role；
- 删除行来删文案（删除要在 copy.json 里显式删）；
- 空文本直接覆盖（空文本先报错）；
- 一条文案里塞换行。

---

## 4.1 图注怎么写

图注是最容易写成占位符的地方。规则：

| 规则 | 好的 | 差的 |
| --- | --- | --- |
| 写画面里发生什么 | 他侧过身看她 | 红妆。 |
| 5–14 字，一句 | 她提着裙摆走过长椅 | 教堂。 |
| 不加句号、不加感叹号 | 灯笼亮起来 | 灯笼亮起来。 |
| 一条绑一张照片，不重复 | 团扇 / 石阶 / 窗光 各不相同 | 扇面。×3 |
| 不编时间、地点、关系、心理 | 山影压在水面 | 那天的风很温柔 |
| 不用分类词、不要万能句 | 他单膝跪下 | 唯美瞬间 / 幸福时光 |

`qa.mjs` 会查三件事：图注重复、结尾带句号、少于 4 个字——都会给警告。

---

## 5. 确认状态

- draft：可以渲染预览，不能交付。
- confirmed：用户确认过，可以交付。
- 改一个字 → draft；改回原文不会自动 confirmed，仍需用户确认。
- 整本确认时，只让用户看有改动的条目，不重复确认没动的。

---

## 6. 导出

copy-export.mjs 从 copy.json 生成：

- copy-review.csv：按 spread 顺序排序，状态和来源齐全；
- copy.md：按跨页分组，带状态标记，供通读。

导出不覆盖用户正在编辑的 copy-review.csv；如果已存在，先备份为 copy-review.<timestamp>.csv。

---

## 7. 失败处理

| 情况 | 处理 |
| --- | --- |
| id 重复 | 阻断，指出行号 |
| 未知 id | 阻断，列出未知 id |
| 文本含换行 | 阻断，建议拆成多条 |
| 用户删行 | 视为未确认，不删除数据 |
| 编码不是 UTF-8 | 阻断，提示另存为 UTF-8 |
