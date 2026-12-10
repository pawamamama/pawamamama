# 个人页仓库（pawamamama/pawamamama）

这个仓库只做两件事：保存项目数据，生成 GitHub 个人页的 README 和终端卡片。

## 加一个项目

只改 `data/projects.json`，不要手改 `README.md` 和 `assets/*.svg`。

在 `projects` 数组里加一段：

```json
{
  "name": "repo-name",
  "repo": "owner/repo",
  "upstream": "owner/repo",
  "role": "contributor",
  "lang": "JavaScript",
  "stat": "1 个 PR 已合并",
  "summary": "一句话说清楚它解决什么问题。",
  "note": "可选，手写体旁注",
  "status": "archived"
}
```

字段说明：

- `repo`：卡片和 README 主链接。自己维护的仓库写自己；只是贡献者就写上游，不要写自己的 fork。
- `upstream`：可选。自己的 fork 或深度重写版才写，会额外显示“上游”和“我的 PR”链接。
- `role`：只能是 `data.roles` 里已有的 id：`maintainer`、`original`、`contributor`、`active`、`learning`。
- `stat`：一句可核对的事实，比如“4 个提交已合并，1 个 PR 待审”。没合并的不要写“已合并”。
- `status`：可选。只有停更项目写 `archived`。卡片里整行变淡、名字多一条红划线，STATE 一栏变成墨底反白标签（`stat` 的文字）。没有印章。
- `note`：可选。手写体旁注。卡片里放在右栏 NOTE 一行（红楷体，带一个手画箭头）。

`profile` 和 `roles` 里还有两个会被渲染的字段：

- `profile.hero.before` / `profile.hero.after`：介绍区的 git diff 补丁行。`before` 是划掉的旧状态，`after` 是荧光黄底的新状态。
- `roles[].command`：每个分组开头的命令行，卡片里显示成 `{login}@desk:~$ {command}`。

## 生成

```bash
node scripts/build.mjs
```

会重写：

- `README.md`
- `assets/` 下 36 个 SVG：
  - `poster-{light,dark}.svg`：抬头 + 介绍 + 补丁段 + 贡献蛇（880×640）
  - `group-{role.id}-{light,dark}.svg`：5 个分组标题（880×28）
  - `item-{slug}-{light,dark}.svg`：11 张项目卡（880×107 或 110）
  - `stub-{light,dark}.svg`：存根（880×140）
- `assets/stars-cache.json`：星数缓存（只在星数变化时改写）

脚本还会**删掉 `assets/` 下除 `snake*.svg` 以外的所有 `.svg`**，避免改名后残留没人引用的图。`snake*.svg` 由 snake Action 每天生成，绝不能碰。

星数取自 GitHub，四级降级，任何一级失败都不会让生成失败：`gh api graphql` → 匿名 REST → `assets/stars-cache.json` → 不画星（不写 0）。

本地工作区里如果存在 `../site/data`，还会同步一份给网站。GitHub 上的 Action 在 `data/` 或 `scripts/` 变更后会自动跑同样的命令并提交。

## 36 张图怎么拼成一张纸

README 里 18 张图（亮暗各一套，`prefers-color-scheme` 切换）**全部放在同一个 `<p>` 里，每张 `<img>` 带 `width="100%" align="left"`，每张都显式包 `<a>`**：

- 实测只有这种写法图缝是 0px。多个 `<p>` 是 15.99px，同一段换行是 5.8px，`<table>` 是 18.4px。
- `<a>` 之间不能有空格或换行。
- 裸 `<img>` 会被 GitHub 自动包成「点开原图」，所以装饰图也要给 `<a>`。

链接指向：海报和存根 → 网站；分组标题 → 该组第一个项目；项目卡（自建 / 上游重写 / 学习）→ 仓库；项目卡（参与 / 正在补的）→ `https://github.com/{upstream ?? repo}/pulls?q=is%3Apr+author%3Apawamamama`。

## 动效

每张 SVG 的动画都写在它自己的 `<style>` 里，类名一律 `p-` 开头：

- 打印接力：海报 0 秒起完整可见；分组标题 0.3s 起依次淡入；11 张项目卡从 0.8s 开始每张间隔 1.0 秒，最后一张 11.8s 打完。每张卡自带打印头和遮罩，同一时刻只有一条打印头。
- 打印头：2px 墨线 + 5 个墨色针点（`.p-hd`），开始前隐藏，走到卡底被视口裁掉。
- 光标闪烁（`.p-cur`，海报，无限循环）
- 荧光笔扫过项目名和补丁新增行（`.p-draw` 描边生长）
- 红笔划线、批注箭头（`.p-draw`）
- 点阵星逐点打亮（`.p-dot`）
- 812 那张卡：红蓝两版错位 2px 再归位成黑星（`.p-bz-r` / `.p-bz-b` / `.p-bz-k`）+ 数字滚一次（`.p-roll`）+ 红笔圈

**静态默认是成品**：遮罩白块静态就盖住整张卡，动画只负责「先藏再揭开」；打印头静态 `opacity:0`；描边静态是画完的。实测把动画全关掉，18 张图直接是完整的成品。任何不跑 SVG 动画的环境（导出 PDF、静态预览客户端）看到的都是成品，不是白纸。

约束和已知限制：

- GitHub 把 SVG 当图片渲染（`<img>` 上下文），**脚本不执行、外部资源不加载、hover 无效、SVG 内部的 `<a>` 点不了**。所以动效只能用 CSS `@keyframes`，不能用 JavaScript。
- 不能用外部字体。等宽字体用系统字体栈 `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`，中文会回落到系统默认字体。
- 手写批注用系统楷体栈 `Kaiti SC, KaiTi, STKaiti, serif`，访客机器上效果会不同。
- 用户开启“减少动态效果”时**不会**停掉（`prefers-reduced-motion` 在 `<img>` 里的 SVG 不生效，已实测）。媒体查询还留着，但只是加分项；真正保证不跑动画也是成品的是上面说的静态默认值。
- 文本宽度靠估算得到（中文 1em、西文 0.6em），光标位置、荧光笔宽度会偏几个像素，不影响观感。
- 多张 SVG 是各自独立的时间轴，打印头严格跨图同步做不到。每张间隔 1.0 秒，间隔够大，慢网下观感影响很小。

## 卡片与网站的对应关系

卡片内容跟网站 `site/main.js` 的 `heroPage` / `rolePage` / `hunk` 一一对应。网站有右侧栏放批注，SVG 卡片也有右栏，但两处位置不同：

- `profile.intro`：网站在名字右侧，卡片放在名字下面（蓝色楷体）。
- `projects[].note`：网站在条目右侧，卡片放在右栏 NOTE 一行（红色楷体），带一个手画箭头。
- 卡片右栏多两行事实：`REL`（关系 + 语言 + 星数）和 `STATE`（`stat` 原文）。关系由 `repo` / `upstream` / `role` 推导，不写进 `projects.json`。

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

脚本自己会打印自检：生成了几个 SVG、整张纸多高、点阵星有没有点跑到星形外、每张卡的高度和星标位置。

README 里引用的每个 `assets/*.svg` 相对路径在磁盘上都要真实存在，否则 GitHub 上会显示成裂图（36 个）。SVG 里不应该出现 `&`、`<` 这类未转义字符。蛇图要等 Action 跑过之后才会有文件；本地想预览可以临时生成一份放进 `assets/`，但要知道下次 Action 会覆盖。

## 不要做的事

- 不要手改 `README.md` 或 `assets/`，下次生成会覆盖。
- 不要把别人的项目写成“我写的”。
- 不要删 `data.roles` 里的分组，除非同时改 `README` 的分组顺序需求。
- 不要改 `assets/snake*.svg`，它们由 snake Action 生成。
- 不要在 README 里把 18 张图拆到多个 `<p>` 或去掉 `align="left"`，图缝会从 0px 变成 6–18px。
