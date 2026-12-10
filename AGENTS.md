# 个人页仓库（pawamamama/pawamamama）

这个仓库只做两件事：保存项目数据，生成 GitHub 个人页的 README 和终端卡片。

## 加一个项目

只改 `data/projects.json`，不要手改 `README.md` 和 `assets/*.svg`。

在 `projects` 数组里加一段：

```json
{
  "name": "repo-name",
  "repo": "owner/repo",
  "role": "contributor",
  "pr": "open",
  "lang": "JavaScript",
  "stat": "1 个 PR 已合并",
  "summary": "一句话说清楚它解决什么问题。",
  "note": "可选，手写体旁注"
}
```

字段说明：

- `repo`：项目所在的仓库。自己的项目写自己的；只是贡献者就写上游，不要写自己的 fork。
- `pr`：只给**别人的项目**写，取值只有两个：
  - `"merged"`：有 PR 已经合进上游。卡片链接跳到上游主项目。
  - `"open"`：PR 还开着。卡片链接跳到「我在上游提的 PR」列表。
  - 自己的项目（自建、上游重写、学习记录）**不写这个字段**，卡片链接跳到 `repo`。
  - 写错（比如 `"opne"`）脚本会在开头报错停下，不会生成任何文件。
- `role`：只能是 `data.roles` 里已有的 id：`maintainer`、`original`、`contributor`、`active`、`learning`。
  拼错的话脚本会在开头报错停下，写清楚是第几项、哪个项目、填的是什么，不会生成任何文件。
- `lang`：可选。显示在卡片右栏 REL 一行。星标太宽时这一项会被自动去掉给星标让位。
- `stat`：一句可核对的事实，比如“4 个提交已合并，1 个 PR 待审”。没合并的不要写“已合并”。
  单行不折行，可用宽度 196px：17 个汉字放得下，18 个起越过右页边线。
- `summary`：一句话说清楚它解决什么问题。按 516px 自动折行；2 行以内卡高不变，第 3 行起每多一行卡高加 24px。
- `note`：可选。手写体旁注。卡片里放在右栏 NOTE 一行（红楷体，带一个手画箭头）。
  **单行不折行，最多 13 个汉字（196px）**：14 个字会越过右页边线，17 个字会被画布裁掉。
- `status`：可选。只有停更项目写 `archived`。卡片里整行变淡、名字多一条红划线，STATE 一栏变成墨底反白标签（`stat` 的文字）。没有印章。**新项目不要写。**
- `upstream`：可选。**只有自己的 fork 或深度重写版才写**（比如 `pawamamama/neovim-cursor-for-jetbrains` 的上游是 `yyyyolo7a79-sketch/...`）。
  别人的项目不要写：写了网站会多出一个指向它自己的「上游」链接。

`profile` 和 `roles` 里还有两个会被渲染的字段：

- `profile.hero.before` / `profile.hero.after`：介绍区的 git diff 补丁行。`before` 是划掉的旧状态，`after` 是荧光黄底的新状态。
- `roles[].command`：每个分组开头的命令行，卡片里显示成 `{login}@desk:~$ {command}`。

### 排序规则（不用手排）

每个分组内的项目按**星数从多到少**排；星数相同的（主要是 0 星）按**最近推送时间**新的在前。
所以新加的项目不用管顺序，生成时会自动排。

排序靠生成时取到的数据，取不到时保持 `projects.json` 里的原顺序：

- 星数：取不到实时值就用 `assets/stars-cache.json` 里的。
- 推送时间：只有实时取数成功才有；取不到时，同星数的项目按数据里的先后排。

## 生成

```bash
node scripts/build.mjs
```

会重写：

- `README.md`
- `assets/` 下每个项目亮暗各 1 张 SVG，加上 5 个分组标题、海报、存根（亮暗各 2 份）。
  当前 10 个项目 → 34 个 SVG（17 张图 × 2）。**以脚本自检打印的数量为准**，这份文档里的数字会过时。
- `assets/stars-cache.json`：星数缓存（只在星数变化时改写）

脚本还会**删掉 `assets/` 下除 `snake*.svg` 以外的所有 `.svg`**，避免改名后残留没人引用的图。`snake*.svg` 由 snake Action 每天生成，绝不能碰。

星数取自 GitHub，四级降级，任何一级失败都不会让生成失败：`gh api graphql` → 匿名 REST → `assets/stars-cache.json` → 不画星（不写 0）。

本地工作区里如果存在 `../site/data`，还会同步一份给网站。GitHub 上的 Action 在 `data/` 或 `scripts/` 变更后会自动跑同样的命令并提交。

## 图怎么拼成一张纸

README 里每张图亮暗各一套（`prefers-color-scheme` 切换），**全部放在同一个 `<p>` 里，每张 `<img>` 带 `width="100%" align="left"`，每张都显式包 `<a>`**：

- 实测只有这种写法图缝是 0px。多个 `<p>` 是 15.99px，同一段换行是 5.8px，`<table>` 是 18.4px。
- `<a>` 之间不能有空格或换行。
- 裸 `<img>` 会被 GitHub 自动包成「点开原图」，所以装饰图也要给 `<a>`。

图的顺序：海报 → 每组（分组标题 + 该组的项目卡）→ 存根。

链接指向：

- 海报和存根 → 网站。
- 分组标题 → 该组排第一的项目的链接。
- 项目卡 → 看 `pr` 字段：`merged` 跳上游主项目，`open` 跳「我在上游提的 PR」列表，不写跳 `repo`。

## 动效

每张 SVG 的动画都写在它自己的 `<style>` 里，类名一律 `p-` 开头：

- **打印头匀速扫过整张纸**：海报 0 秒起完整可见，不参与打印。0.5 秒时打印头从第 1 条分组标题进纸，以 240px/s 匀速往下，每张图用时 = 图高 ÷ 240（分组标题 28px 约 0.12 秒，项目卡 107–110px 约 0.45 秒，存根 140px 约 0.58 秒）。上一张的头走出图底的同一刻，下一张的头从图顶进来，同一时刻只有一条打印头。
- 分组标题、项目卡、存根**共用同一套打印演出**（遮罩 `p-m` + 白块 `p-rv` + 打印头 `p-hd`），不要只给其中一种加。
- 打印头：2px 墨线 + 5 个墨色针点（`.p-hd`），开始前隐藏，走到图底被视口裁掉。
- 光标闪烁（`.p-cur`，海报，无限循环）
- 荧光笔扫过项目名和补丁新增行（`.p-draw` 描边生长）
- 红笔划线、批注箭头（`.p-draw`）
- 点阵星逐点打亮（`.p-dot`）
- 星数 ≥ 100 的那张卡：红蓝两版错位 2px 再归位成黑星（`.p-bz-r` / `.p-bz-b` / `.p-bz-k`）+ 数字滚一次（`.p-roll`）+ 红笔圈

**静态默认是成品**：遮罩白块静态就盖住整张图，动画只负责「先藏再揭开」；打印头静态 `opacity:0`；描边静态是画完的。实测把动画全关掉，所有图直接是完整的成品。任何不跑 SVG 动画的环境（导出 PDF、静态预览客户端）看到的都是成品，不是白纸。

约束和已知限制：

- GitHub 把 SVG 当图片渲染（`<img>` 上下文），**脚本不执行、外部资源不加载、hover 无效、SVG 内部的 `<a>` 点不了**。所以动效只能用 CSS `@keyframes`，不能用 JavaScript。
- 不能用外部字体。等宽字体用系统字体栈 `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`，中文会回落到系统默认字体。
- 手写批注用系统楷体栈 `Kaiti SC, KaiTi, STKaiti, serif`，访客机器上效果会不同。
- 用户开启“减少动态效果”时**不会**停掉（`prefers-reduced-motion` 在 `<img>` 里的 SVG 不生效，已实测）。媒体查询还留着，但只是加分项；真正保证不跑动画也是成品的是上面说的静态默认值。
- 文本宽度靠估算得到（中文 1em、西文 0.6em），光标位置、荧光笔宽度会偏几个像素，不影响观感。
- 多张 SVG 是各自独立的时间轴，打印头严格跨图同步做不到。慢网下哪张先解码节奏就可能变。

## 排版

版式常量都在 `scripts/parts.mjs` 开头（第 9–32 行），画布尺寸在 `scripts/lib.mjs`（`W = 880`、`PAD = 32`）。改排版就是改这些常量，**不要去改绘制函数**。

从左到右的位置关系，改任何一个都要保住这个顺序：

```
NUM_X(32) < MARGIN_X(72) < MAIN_X(80) < MAIN_X+MAIN_W(600) < COL_X(608) < FACT_X(616) < FACT_VX(652) < RIGHT(848) < W(880)
```

| 常量 | 值 | 是什么 | 改它要注意 |
|---|---|---|---|
| `MAIN_X` / `MAIN_W` | 80 / 520 | 主栏（名称 + 说明）左沿和宽度 | 右沿必须小于 `COL_X`。说明按 `MAIN_W - 4` 折行 |
| `COL_X` / `FACT_X` / `FACT_VX` | 608 / 616 / 652 | 事实栏的红栏线、标签左沿、值左沿 | 标签 9px 等宽加字距实际占到 649，值从 652 起才不会贴上标签 |
| `RIGHT` | 848 | 右页边 | 事实栏的值、星标都右对齐到这里 |
| `ROW2` / `ROW3` | 18 / 42 | STATE、NOTE 两行相对名称基线的距离 | 说明和事实栏共用这三条基线，`SUM_LH = ROW3 - ROW2` |
| `SUM_SIZE` / `NOTE_SIZE` | 12.5 / 15 | 说明字号、批注字号 | 调大后可用宽度变小，见下面「超宽」 |
| `NAME_LEAD` / `NAME_BODY` | 22 / 19 | 每组第一个项目的名称字号、其余的字号 | 名称单行不折行 |
| `TOP` / `BOTTOM` | 22 / 24 | 卡顶到名称基线、最后一行到卡底 | 卡高 = `ceil(max(第 2 行基线 + (说明行数-1)×SUM_LH, 第 3 行基线) + BOTTOM)` |
| `POSTER_H` / `GROUP_H` / `STUB_H` | 640 / 28 / 140 | 海报、分组标题、存根的高度 | 蛇图高度是按 `snake.svg` 动态算的，海报改矮前先看自检输出 |
| `HEAD_SPEED` / `FIRST_CARD` | 240 / 0.5 | 打印头速度（px/秒）、进纸时刻 | 改速度会改整张纸打完的时间，图与图之间不会断开 |

**超宽**：脚本不检查这几项，写数据时要自己看一眼：

- `note` 超过 13 个汉字 → 越过右页边线；17 个字以上被画布裁掉。
- `stat` 18 个汉字及以上 → 越过右页边线。
- `name` 超过约 39 个西文字符（22px 字号）→ 越过主栏右沿 600，40 个起压到红栏线。
- `summary` 里有一个超过约 69 个西文字符、不能断开的片段（比如长网址）→ 整段铺出去，不会折行。

## 卡片与网站的对应关系

卡片内容跟网站 `site/main.js` 的 `heroPage` / `rolePage` / `hunk` 一一对应。网站有右侧栏放批注，SVG 卡片也有右栏，但两处位置不同：

- `profile.intro`：网站在名字右侧，卡片放在名字下面（蓝色楷体）。
- `projects[].note`：网站在条目右侧，卡片放在右栏 NOTE 一行（红色楷体），带一个手画箭头。
- 卡片右栏多两行事实：`REL`（关系 + 语言 + 星数）和 `STATE`（`stat` 原文）。关系（自建 / 上游重写 / 参与 / 学习）由 `repo` / `upstream` / `role` 推导，不写进 `projects.json`；**卡片链接不按关系走，按 `pr` 字段走**。

改 `scripts/build.mjs` 时保持这张对应表，别让两边内容再次分叉。

## 贡献蛇

贡献蛇热力图**内联在海报 SVG 内部**（`assets/poster-light.svg` / `poster-dark.svg`），位置在补丁段之后。README 里没有独立的蛇图 `<picture>`。

- `assets/snake.svg`（亮色，蛇是红色 `#C8323C`）
- `assets/snake-dark.svg`（暗色，蛇是荧光黄 `#F4F06A`）

这两份文件**不由 `build.mjs` 生成**，由 `.github/workflows/snake.yml` 每天凌晨跑一次生成并提交。`build.mjs` 只**读取**它们，把内容原样嵌进海报，**不写、不删**这两个文件。

为什么是内联而不是 `<image href="assets/snake.svg">`：GitHub 把 SVG 当 `<img>` 渲染，外部资源不加载，`<image href>` 在 GitHub 上是空图。所以只能在生成时内联。

内联用的是嵌套 `<svg>`，带蛇图自己的 `viewBox`，所以缩放和动画跟单独引用时完全一样。蛇图的类名（`.c` / `.u` / `.s`）和关键帧名（`c0`…`c2v`、`u0`…`u7`、`s0`…`s3`）与卡片自己的（`p-` 开头的那些）不撞名，改卡片样式时别用这几个前缀。**卡片新增的类名一律用 `p-` 开头**；`.p-hd` 已被打印头占用，海报抬头用 `.p-mh`。

改了蛇的配色要同步改 `snake.yml` 里的 `color_snake` / `color_dots`，否则 Action 跑完会把手工改的配色覆盖掉。

## 验证

```bash
node scripts/build.mjs
git diff --stat
```

脚本自己会打印自检：星数来源、存根日期、生成了几个 SVG、整张纸多高、点阵星有没有点跑到星形外、打印头时间轴、每张卡的高度和星标位置。

**开头会拦住并停下**（退出码 1，不生成任何文件）：`name` / `repo` / `summary` 缺失、`repo` 不是 `owner/name` 形式、`role` 不在 `roles` 里、`pr` 不是 `merged` / `open`。报错信息会指出是第几项、哪个项目。

**自检不查的**（出错了不会报错，要自己看）：
- `note` / `stat` / `name` / `summary` 超宽 → 看 `git diff` 里那张卡，文字有没有压过右页边或红栏线。
- 链接对不对 → `grep -o '<a href="[^"]*"' README.md`。

README 里引用的每个 `assets/*.svg` 相对路径在磁盘上都要真实存在，否则 GitHub 上会显示成裂图。SVG 里不应该出现 `&`、`<` 这类未转义字符。蛇图要等 Action 跑过之后才会有文件；本地想预览可以临时生成一份放进 `assets/`，但要知道下次 Action 会覆盖。

想看实际效果：工作区里有个预览工具（`../_scratch/mockups/poster/`，**不在仓库里**，没有也能用上面的命令验证）：

```bash
cd ../_scratch/mockups/poster
node gen.mjs        # 用正式脚本的部件生成预览用的图
node serve.mjs      # http://localhost:4319/preview/index.html
node shot.mjs       # 截图到 shots/，同时量图缝
```

## 不要做的事

- 不要手改 `README.md` 或 `assets/`，下次生成会覆盖。
- 不要直接改 `../site/data/projects.json`，它是生成副本。
- 不要把别人的项目写成“我写的”。
- 不要给别人的项目写 `upstream`。
- 新项目不要写 `status: "archived"`。
- 不要删 `data.roles` 里的分组，除非同时改 `README` 的分组顺序需求。
- 不要改 `assets/snake*.svg`，它们由 snake Action 生成。
- 不要在 README 里把图拆到多个 `<p>` 或去掉 `align="left"`，图缝会从 0px 变成 6–18px。
- 改排版常量前先看「排版」一节的位置顺序，改完跑一遍 `node scripts/build.mjs` 看自检。
