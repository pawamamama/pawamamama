# 个人页仓库（pawamamama/pawamamama）

这个仓库只做两件事：保存项目数据，生成 GitHub 个人页的 README 和补丁单 SVG。
网站 `pawamamama.github.io` 运行时直接读这里的 `data/projects.json`（raw 地址），以及 `assets/snake.svg`。

## 加一个项目

只改 `data/projects.json`，不要手改 `README.md` 和 `assets/f-*.svg`。

```json
{
  "name": "repo-name",
  "repo": "owner/repo",
  "role": "contributor",
  "pr": "merged",
  "lang": "JavaScript",
  "stat": "1 个 PR 已合并",
  "summary": "一句话说清楚它解决什么问题。",
  "note": "可选，手写体批注"
}
```

- `repo`：自己的项目写自己的；只是贡献者就写上游，不要写自己的 fork。
- `upstream`：只有自己的 fork / 深度重写版才写。
- `role`：只能是 `roles` 里的 id：`maintainer`、`original`、`contributor`、`active`、`learning`。
- `pr`：只给别人的项目写，`merged` 或 `open`。决定链接：`merged` → 上游主项目；`open` → 我在上游提的 PR 列表；不写 → `repo`。
- `stat`：一句可核对的事实。没合并的不要写「已合并」。
  - 写成「+N 个提交」时，这个数会被当作主视觉的大数字。
  - 写成「N 个 PR 已合并」「N 个修复合入上游」时，合计里的「已合并 PR」按 N 算，否则 `pr: merged` 算 1。
- `note`：可选，手写批注。

## 排版规则（不写死项目名）

规则在 `scripts/tiers.mjs`，纯函数：

1. **主视觉（1 个）**：`role: maintainer` 且 `stat` 里有「+N 个提交」的项目中 N 最大的；没有就退回「已合并 PR 里星数最高的」。
2. **头条（≤3 个）**：其余项目（学习仓库除外）按**星数从高到低**取前 3。星数拿不到的不进头条，也不当成 0。
3. **明细**：剩下的按 `roles` 顺序分组，组内按星数降序。

要手动覆盖就改 `data/layout.json`（默认全空）：`hero` 强制主视觉、`pin` 强制头条（按顺序）、`hide` 不显示、`notes` 覆盖批注。名字大小写不敏感，写错的名字会在自检里警告。

## 生成

```bash
SKIP_SHOT=1 node scripts/full-a.mjs   # 只生成
node scripts/full-a.mjs               # 生成 + 本机 Chrome 截图量图缝（写 shots/、preview/，不进仓库）
```

会重写：

- `README.md`（第一行带生成标记；已有不带标记的手写 README 时改写到 `README.generated.md`，不覆盖）
- `assets/f-*-{light,dark}.svg`：生成前先删掉所有旧的 `f-*.svg`。**不碰 `snake*.svg`。**
- `assets/stars-cache.json`：只在星数变化时改写。

星数每次实时取，四级降级（`scripts/stars.mjs`）：`gh api graphql` → 匿名 REST（8 秒超时）→ 缓存 → 不画星（不写 0）。合入日期用 `gh pr list` 只读查，查不到就不写。

自检会打印：星数来源、分档结果、每张图高度、纸长、最小字号（按 727px 栏宽折算，要求 ≥11px）和警告。

Action：`.github/workflows/build.yml` 在 `data/`、`scripts/` 变更时跑，每 6 小时也跑一次刷新星数。生成结果幂等，没变化就不提交。

## PR 状态是自动的

每次生成前，`scripts/prs.mjs` 用 `gh pr list` 逐仓库拉「我提的 PR」，把合并 / 待审数量写进 `data/prs.json`（派生文件，不用手改）。

生成器读它覆盖 `role` 为 `contributor` / `active` 的项目的 `pr` 和**纯状态**文案（`PR 待审`、`N 个 PR 已合并`）；`+N 个提交` 和手写说明（如「2 个修复被采纳」）不动。自己的项目（`repo` 的 owner 是自己）不统计。

所以 PR 合并后不用再手改 `projects.json`，最多等 6 小时（或手动跑 `workflow_dispatch`）。拉取失败会在 Actions 里打 `::warning::`，并沿用上一次的数据。

注意：旧版 `build.mjs` 会顺手同步 `../site/data/projects.json`，新脚本不做这件事。网站线上读的是本仓库的 raw 数据，不受影响；只有本地预览网站时副本会过期，需要时手动复制。

## 图怎么拼成一张纸

README 里所有图放在**同一个 `<p>`** 里，每张都是 `<a><picture><source dark><img align="left" width="100%"></picture></a>`，`<a>` 之间没有空格或换行。实测只有这种写法图缝是 0px。

GitHub 把 SVG 当 `<img>` 渲染，SVG 内部的链接点不了，所以按「一个可点目标一张图」拆图：

抬头 + 主视觉 → 头条小标题 → 每张头条票 → 明细小标题 → 每个明细行 → 合计。

每张图高度取 20 的倍数，左边走纸孔跨图才接得上。

## 动效

只用 SVG 内部 CSS `@keyframes`，只动 `transform` / `opacity`，类名一律 `p-` 开头。

- 首屏：名字逐字打出、光标跳格后一直闪 → 补丁标签贴上、胶带 → 数字逐位滚动 → MERGED 盖章（套色错位）。2.48s 结束。
- 头条：已合并的存根同时沿齿孔撕下，2.95s 结束。撕掉后原位置仍印星数。
- **静态默认是成品**：动画用 `both` 填充，只描述「从哪来」。`prefers-reduced-motion` 在 `<img>` 里的 SVG 不生效，所以真正保证成品的是静态样式。

## 已知限制

- 画布宽 880，桌面优先。手机上（约 343px 宽）正文只剩约 5.5px，看不清。
- 深浅色按系统的 `prefers-color-scheme` 切换；GitHub 自己的主题和系统不一致时可能不换色（还没定位）。
- 文本宽度靠估算（中文 1em、西文 0.6em），会偏几个像素。

## 贡献蛇

`assets/snake.svg` / `snake-dark.svg` 由 `.github/workflows/snake.yml` 每天生成。新版个人页不再显示它，但**网站还在用**，所以 workflow 和文件都要留着，生成脚本不读、不写、不删它们。

## 不要做的事

- 不要手改 `README.md`、`assets/f-*.svg`，下次生成会覆盖。
- 不要改 `assets/snake*.svg`，也不要删 `snake.yml`。
- 不要把别人的项目写成「我写的」；贡献者就写贡献者，并链到上游。
- 不要在 `layout.json` 之外写死项目名。
