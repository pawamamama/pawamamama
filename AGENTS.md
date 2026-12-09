# 个人页仓库（pawamamama/pawamamama）

这个仓库只做两件事：保存项目数据，生成 GitHub 个人页的 README 和 SVG 图。

整体结构照抄 [Nwflower/Nwflower](https://github.com/Nwflower/Nwflower)：介绍图一张，每个分组一张小标题图，每个项目一张窄条卡；每张图三套版本（亮 / 暗 / 窄屏）；链接只写在 README 的 HTML 层。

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

- `repo`：卡片里项目名对应的仓库地址（README 已不再输出项目条目）。自己维护的仓库写自己；只是贡献者就写上游，不要写自己的 fork。
- `upstream`：可选。自己的 fork 或深度重写版才写，会额外显示“上游”和“我的 PR”链接。
- `role`：只能是 `data.roles` 里已有的 id：`maintainer`、`original`、`contributor`、`active`、`learning`。
- `stat`：一句可核对的事实，比如“4 个提交已合并，1 个 PR 待审”。没合并的不要写“已合并”。
- `status`：可选。只有停更项目写 `archived`，会显示成红色“已停更”印章（`stat` 的文字）。
- `note`：可选。手写体旁注。卡片里放在条目下方靠右。

`profile` 和 `roles` 里还有两个会被渲染的字段：

- `profile.hero.before` / `profile.hero.after`：介绍图的 git diff 补丁行。`before` 是划掉的旧状态，`after` 是荧光黄底的新状态。
- `roles[].command`：每个分组小标题图上的命令行，显示成 `{login}@desk:~$ {command}`。

## 生成

```bash
node scripts/build.mjs
```

会重写：

- `README.md`
- `assets/hero-{light,dark,narrow}.svg`（介绍图，1 张 × 3，不包链接）
- `assets/label-{分组id}-{light,dark,narrow}.svg`（小标题图，5 个分组 × 3，不包链接）
- `assets/card-{项目slug}-{light,dark,narrow}.svg`（项目窄条卡，11 个项目 × 3，README 里用 `<a>` 包住）

合计 51 个 SVG。文件名规则：项目名转成只含小写字母、数字和连字符（`DisplayMaster` → `displaymaster`，`newTank` → `newtank`）。转完撞车时自动补序号。

生成前脚本会先删掉 `assets/` 下所有 `hero-*.svg`、`label-*.svg`、`card-*.svg` 和旧的 `terminal-*.svg`，避免改名后残留。`snake*.svg` 不在删除范围内。

脚本默认**只改本仓库**，不再自动写 `../site/data/projects.json`；确实要同步网站时加环境变量：

```bash
SYNC_SITE=1 node scripts/build.mjs
```

GitHub 上的 Action 在 `data/` 或 `scripts/` 变更后会自动跑同样的命令并提交。

## 宽度

| 图 | 亮 / 暗 | 窄屏 |
|---|---|---|
| 介绍图 | 880 | 420 |
| 小标题图 | 900 | 420 |
| 项目窄条卡 | 900 | 420 |

高度按内容算，文字不越界。窄屏版在视口 ≤600px 时由 `<source media="(max-width: 600px)">` 启用，它内部用 `@media (prefers-color-scheme: dark)` 自己跟随访客配色，所以窄屏只有一份文件。

## 三套版本的颜色

亮 / 暗各自写死一份颜色类；窄屏把两份都写进 `<style>`，用媒体查询切换。

| | 亮 | 暗 |
|---|---|---|
| 纸 | `#F7F8F2` | `#1E242B` |
| 绿条 | `#DDEBD9` | `#273038` |
| 墨 | `#2B2F36` | `#E8E6DC` |
| 淡墨 | `#686F78` | `#9AA3A0` |
| 荧光黄 | `#F4F06A`（不透明度 .85） | `#F4F06A`（不透明度 .3） |
| 红笔 | `#C8323C` | `#FF7A85` |
| 蓝笔 | `#2A4FBF` | `#8FB0FF` |
| 外框 | `#3A4A5C` | `#11161B` |

## 为什么链接写在 README 而不是 SVG 里

GitHub 把 SVG 当图片渲染（`<img>` 上下文），**SVG 内部的 `<a>` 点不了**。所以：

- SVG 里**不要写 `<a href>`**，写了也点不了。
- 链接只写在 README 的 HTML 层，整块写成一行：`<a href="https://github.com/{repo}"><picture>…</picture></a>`。
- 介绍图、小标题图和蛇图不包 `<a>`。

## 动效

每张图都带 CSS 动画，全部写在 SVG 内部的 `<style>` 里：

- 光标闪烁（`.cur`）
- 打印机状态灯闪烁（`.led`，只有介绍图有，左上角橙色圆点）
- 逐行淡入（`.f`，介绍图先播，项目卡按序号错开 `animation-delay`）
- 荧光笔扫过项目名、补丁新增行（`.hl`）：4.2 秒一轮循环，扫开 → 停 → 退回 → 再扫
- 红色划线扫过补丁删除行（`.hl`，红色 2.5px 细条，同样循环）
- “已停更”印章盖下去（`.st`，只播一次；只有 `status: archived` 的项目卡才有）
- 小标题图那条虚线上一小段“纸包”来回跑（`.pk`）

每张图是独立文档，动画各自从头播，所以延迟都从 0 起算。

约束和已知限制：

- GitHub 把 SVG 当图片渲染（`<img>` 上下文），**脚本不执行、外部资源不加载**。所以动效只能用 CSS `@keyframes`，不能用 JavaScript。
- 鼠标跟随效果也做不到：`<img>` 上下文拿不到鼠标事件。网站上的荧光笔拖尾（`site/trail.js`）在卡片里没有对应物。
- 不能用外部字体。等宽字体用系统字体栈 `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`，中文会回落到系统默认字体。
- 手写批注用系统楷体栈 `Kaiti SC, KaiTi, STKaiti, serif`，访客机器上效果会不同。
- 用户开启“减少动态效果”时会全部停掉（`prefers-reduced-motion`）。
- 光标位置、荧光笔宽度和印章宽度靠估算文本宽度得到，偏几个像素不影响观感。折行和定位共用同一套度量，所以折出来的行不会超出可用宽度。

## 图的外观

- **介绍图**（用户独有，Nwflower 没有）：顶部是打印机状态条（56px 高，正好两行，条纹从它底边整齐起算）：左边一个会闪的橙色 LED，中间是 `{login}@desk — ~/projects` 加光标，右边是状态文字。整条用 `clipPath` 跟着外框 `rx="14"` 裁切，边缘不会露出尖角。下面依次是 `whoami`、大名字加光标、蓝色手写批注、`git diff` 块、结尾注释行。
- **纸面**是绿白相间的横条纹：每两行一换，行高 28px，用 `<pattern>`（`height=112`，绿条 56 + 白底 56）平铺。介绍图和项目窄条卡都有横条纹。
- **小标题图**高度小（60~84px），放不下横条纹，整条用单条绿底。
- **项目窄条卡**只放内容：不带 `pawamamama@desk — ~/projects` 标题栏，也不带打印机状态条（用户明确抱怨过 12 张重复 12 次）。
- 纸张孔洞（网站两侧的齿孔）**没有做**，用户明确说先不做。

## 图与网站的对应关系

图内容跟网站 `site/main.js` 的 `heroPage` / `rolePage` / `hunk` 一一对应。网站有右侧栏放批注，SVG 没有，所以两处位置不同：

- `profile.intro`：网站在名字右侧，介绍图里放在名字下面（蓝色楷体）。
- `projects[].note`：网站在条目右侧，项目卡里放在条目下方靠右（红色楷体），带一个手画箭头。
- `roles[].command` / `roles[].title`：网站在每页开头，小标题图里放在同一行（宽屏左边命令行、右边分组名；窄屏上边分组名、下边命令行）。

改 `scripts/build.mjs` 时保持这张对应表，别让两边内容再次分叉。

## 贡献蛇

README 里在自我介绍下方、介绍图**上方**引用贡献蛇热力图，亮/暗两版用 `<picture>` 切换：

- `assets/snake.svg`（亮色，蛇是红色 `#C8323C`）
- `assets/snake-dark.svg`（暗色，蛇是荧光黄 `#F4F06A`）

这两份文件**不由 `build.mjs` 生成**，由 `.github/workflows/snake.yml` 每天凌晨跑一次生成并提交。`build.mjs` 只在 README 里写相对路径引用，不碰这两个文件。蛇图没有窄屏版。

改了蛇的配色要同步改 `snake.yml` 里的 `color_snake` / `color_dots`，否则 Action 跑完会把手工改的配色覆盖掉。

## README 结构

README 只放这六样东西，不重复图里的内容：

1. 名字（`profile.login`）和自我介绍（`profile.intro`），Markdown 文字
2. 蛇图 `<picture>`（亮/暗，不包链接）
3. 介绍图 `<picture>`（亮/暗/窄屏，不包链接）
4. 每个分组一个 `<p>`：一张小标题图 + 该组每个项目一张窄条卡，每张卡用 `<a href="https://github.com/{repo}">` 包住 `<picture>`
5. 个人网站 · GitHub 链接行
6. `---` 和一句“本页由 `data/projects.json` 生成”的说明

**图是唯一的内容载体**：11 个项目的分组、说明、链接、手写批注都只在 SVG 里，README 里不再有 `## 分组标题` 加项目条目的文字版列表（用户已明确要求删掉，内容和图完全重复）。所以改项目数据后要确认图里真的渲染出来了，README 本身看不出项目有没有丢。

## 验证

```bash
node scripts/build.mjs
git diff --stat
```

- README 里蛇图的 `<picture>` 要在介绍图之前。
- README 里应该有 11 个 `<a href="https://github.com/…"><picture>`，介绍图、小标题图和蛇图不包 `<a>`。
- `assets/` 下应该有 51 个生成 SVG（1 + 5 + 11 = 17 张图 × 3 套），外加 2 个 `snake*.svg`。
- SVG 里不应该出现 `&`、`<` 这类未转义字符；SVG 里不能有 `<script>`，也不该有 `<a href>`。
- 介绍图和项目卡要有横条纹 `<pattern>`；小标题图只有单条绿底。
- 每张图都要有 `@keyframes blink` / `sweep` / `stamp` / `led` 和 `prefers-reduced-motion`。
- README 里引用的每个 `assets/*.svg` 相对路径在磁盘上都要真实存在，否则 GitHub 上会显示成裂图。蛇图要等 Action 跑过之后才会有文件；本地想预览可以临时生成一份放进 `assets/`，但要知道下次 Action 会覆盖。
- 跑两次脚本，生成的文件内容应完全一致（脚本是幂等的）。

## 不要做的事

- 不要手改 `README.md` 或 `assets/`，下次生成会覆盖。
- 不要在 SVG 里写 `<a href>`，GitHub 的 `<img>` 上下文里点不了。
- 不要让 `build.mjs` 删掉或覆盖 `assets/snake*.svg`，那两份由 snake Action 每天生成。
- 不要把别人的项目写成“我写的”。
- 不要删 `data.roles` 里的分组，小标题图和卡片的分组顺序还要用。
- 不要在 README 里把项目列表再写一遍文字版。
- 不要给每张项目卡都加 `pawamamama@desk — ~/projects` 标题栏或打印机状态条，状态条只出现在介绍图上。
