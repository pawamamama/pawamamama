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
- `status`：可选。只有停更项目写 `archived`，会显示成红色“已停更”印章（`stat` 的文字）。
- `note`：可选。手写体旁注。卡片里放在条目下方靠右，README 里是一行引用。

`profile` 和 `roles` 里还有两个会被渲染的字段：

- `profile.hero.before` / `profile.hero.after`：介绍区的 git diff 补丁行。`before` 是划掉的旧状态，`after` 是荧光黄底的新状态。
- `roles[].command`：每个分组开头的命令行，卡片里显示成 `{login}@desk:~$ {command}`。

## 生成

```bash
node scripts/build.mjs
```

会重写：

- `README.md`
- `assets/terminal-light.svg`
- `assets/terminal-dark.svg`

脚本还会删掉 `assets/` 下所有 `hero-*.svg`、`label-*.svg`、`card-*.svg`（旧版拆卡留下的图），避免仓库里残留没人引用的 SVG。`snake*.svg` 不在删除范围内。

本地工作区里如果存在 `../site/data`，还会同步一份给网站。GitHub 上的 Action 在 `data/` 或 `scripts/` 变更后会自动跑同样的命令并提交。

## 动效

两张终端卡片带 CSS 动画，全部写在 SVG 内部的 `<style>` 里：

- 标题栏光标闪烁（`.cur`）
- 介绍区和每个项目块逐行淡入（`.f`，介绍区先打完，项目再按 0.1 秒错开）
- 荧光笔从左往右扫过项目名、补丁新增行（`.hl`）
- 红色划线扫过补丁删除行（`.hl`，红色 2.5px 细条）
- “已停更”印章盖下去（`.st`）

约束和已知限制：

- GitHub 把 SVG 当图片渲染（`<img>` 上下文），**脚本不执行、外部资源不加载**。所以动效只能用 CSS `@keyframes`，不能用 JavaScript。
- 不能用外部字体。等宽字体用系统字体栈 `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`，中文会回落到系统默认字体。
- 手写批注用系统楷体栈 `Kaiti SC, KaiTi, STKaiti, serif`，访客机器上效果会不同。
- 用户开启“减少动态效果”时会全部停掉（`prefers-reduced-motion`）。
- 光标位置、荧光笔宽度和印章宽度靠估算文本宽度得到，偏几个像素不影响观感。

## 卡片与网站的对应关系

卡片内容跟网站 `site/main.js` 的 `heroPage` / `rolePage` / `hunk` 一一对应。网站有右侧栏放批注，SVG 卡片没有，所以两处位置不同：

- `profile.intro`：网站在名字右侧，卡片放在名字下面（蓝色楷体）。
- `projects[].note`：网站在条目右侧，卡片放在条目下方靠右（红色楷体），带一个手画箭头。

改 `scripts/build.mjs` 时保持这张对应表，别让两边内容再次分叉。

## 贡献蛇

贡献蛇热力图**嵌在终端卡片内部**，位置跟网站第 2 页一样：介绍区之后、第一个分组之前。README 里没有独立的蛇图 `<picture>`。

- `assets/snake.svg`（亮色，蛇是红色 `#C8323C`）
- `assets/snake-dark.svg`（暗色，蛇是荧光黄 `#F4F06A`）

这两份文件**不由 `build.mjs` 生成**，由 `.github/workflows/snake.yml` 每天凌晨跑一次生成并提交。`build.mjs` 只**读取**它们，把内容原样嵌进卡片，**不写、不删**这两个文件。

为什么是内联而不是 `<image href="assets/snake.svg">`：GitHub 把 SVG 当 `<img>` 渲染，外部资源不加载，`<image href>` 在 GitHub 上是空图。所以只能在生成时内联。

内联用的是嵌套 `<svg>`，带蛇图自己的 `viewBox`，所以缩放和动画跟单独引用时完全一样。蛇图的类名（`.c` / `.u` / `.s`）和关键帧名（`c0`…`c2v`、`u0`…`u7`、`s0`…`s3`）与卡片自己的（`.f` / `.cur` / `.hl` / `.st`）不撞名，改卡片样式时别用这几个前缀。

改了蛇的配色要同步改 `snake.yml` 里的 `color_snake` / `color_dots`，否则 Action 跑完会把手工改的配色覆盖掉。

## 验证

```bash
node scripts/build.mjs
git diff --stat
```

README 里每个项目都应该有链接、身份和一句说明；SVG 里不应该出现 `&`、`<` 这类未转义字符。

README 里引用的每个 `assets/*.svg` 相对路径在磁盘上都要真实存在，否则 GitHub 上会显示成裂图。蛇图要等 Action 跑过之后才会有文件；本地想预览可以临时生成一份放进 `assets/`，但要知道下次 Action 会覆盖。

## 不要做的事

- 不要手改 `README.md` 或 `assets/`，下次生成会覆盖。
- 不要把别人的项目写成“我写的”。
- 不要删 `data.roles` 里的分组，除非同时改 `README` 的分组顺序需求。
