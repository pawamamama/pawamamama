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
- `status`：可选。只有停更项目写 `archived`，会显示成红色“已停更”。
- `note`：可选。会以手写体显示在卡片旁边，一句就够。

## 生成

```bash
node scripts/build.mjs
```

会重写：

- `README.md`
- `assets/terminal-light.svg`
- `assets/terminal-dark.svg`

本地工作区里如果存在 `../site/data`，还会同步一份给网站。GitHub 上的 Action 在 `data/` 或 `scripts/` 变更后会自动跑同样的命令并提交。

## 验证

```bash
node scripts/build.mjs
git diff --stat
```

README 里每个项目都应该有链接、身份和一句说明；SVG 里不应该出现 `&`、`<` 这类未转义字符。

## 不要做的事

- 不要手改 `README.md` 或 `assets/`，下次生成会覆盖。
- 不要把别人的项目写成“我写的”。
- 不要删 `data.roles` 里的分组，除非同时改 `README` 的分组顺序需求。
