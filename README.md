<div align="center">

# pawamamama

自学写代码，爱给好用的开源工具补最后一块：插件、汉化、修 bug。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/terminal-dark.svg">
  <img src="assets/terminal-light.svg" alt="pawamamama 的项目终端卡片" width="880">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/snake-dark.svg">
  <img src="assets/snake.svg" alt="pawamamama 的贡献蛇热力图" width="880">
</picture>

[个人网站](https://pawamamama.github.io) · [GitHub](https://github.com/pawamamama)

</div>

## 主力维护

- **[neovim-cursor-for-jetbrains](https://github.com/pawamamama/neovim-cursor-for-jetbrains)** · Java · +460 个提交，1 个修复合入上游
  给 JetBrains 系 IDE 加上 Neovide 那种拖尾光标。借了上游的动画引擎，其余重写：完整设置面板、3 个动画预设、自定义预设，支持 2024.2 到 2026.2+。  
  [上游](https://github.com/yyyyolo7a79-sketch/neovim-cursor-for-jetbrains) · [我的 PR](https://github.com/yyyyolo7a79-sketch/neovim-cursor-for-jetbrains/pulls?q=is%3Apr+author%3Apawamamama)  
  > 手感从不可用改到能天天用

## 自己写的

- **[dsh-webin](https://github.com/pawamamama/dsh-webin)** · JavaScript · 已停更
  非官方 DSH 插件：用 DSH 自带的 Chromium 去开 DeepSeek、Qwen 等网页版 AI，真登录、真打字、真发送，回复从网页自己的 SSE 流里截下来，还支持工具调用。  
  > 烂尾了，但那阵子天天在用

- **[newTank](https://github.com/pawamamama/newTank)** · Java · Java 8
  第二次写坦克大战，这次把关卡、障碍物和动态效果都补全了。  
  > 第一次没写完，第二次写完了

## 给别人补的

- **[claude-desktop-zh](https://github.com/polang233/claude-desktop-zh)** · JavaScript · 4 个提交已合并，1 个 PR 待审
  让原版 Claude Desktop 的第三方模式显示官方中文界面。我修的是 magpie 运行时监听器：启动策略、调用超时、挂掉后自动重启和指数退避。  
  [我的 PR](https://github.com/polang233/claude-desktop-zh/pulls?q=is%3Apr+author%3Apawamamama)  
  > 让它挂了能自己爬起来

- **[magpie-dumate-plus](https://github.com/MYCF711/magpie-dumate-plus)** · JavaScript · 2 个修复被采纳，保留共同署名
  百度搭子 DuMate 的 magpie 供应商插件。我修了两处：推理文本 &lt;think&gt; 混进正文；已用完的积分池被显示成未来分期。  
  [我的 PR](https://github.com/MYCF711/magpie-dumate-plus/pulls?q=is%3Apr+author%3Apawamamama)  

- **[DisplayMaster](https://github.com/Tidesx3/DisplayMaster)** · C++ · 汉化 PR 待审
  把安卓平板或手机当 Windows 副屏用。我做了 PC 端和安卓端的简体中文本地化。  
  [我的 PR](https://github.com/Tidesx3/DisplayMaster/pulls?q=is%3Apr+author%3Apawamamama)  
  > 第一个中文版

- **[magpie-marvis](https://github.com/MYCF711/magpie-marvis)** · JavaScript · 1 个 PR 已合并
  腾讯 Marvis 的 magpie 供应商插件。修了中文界面下开关标签换行、压住「模型」那一行的问题。  
  [我的 PR](https://github.com/MYCF711/magpie-marvis/pulls?q=is%3Apr+author%3Apawamamama)  

- **[dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)** · TypeScript · 1 个 PR 已合并
  给 DeepSeek Harness 做的 Claude Code 桌面主题。我把推理等级滑杆改成按档位强弱排列。  
  [我的 PR](https://github.com/Nwflower/dsh-claude-style/pulls?q=is%3Apr+author%3Apawamamama)  

## 正在补的

- **[dia-bridge](https://github.com/DaBinBinah/dia-bridge)** · JavaScript · PR 待审
  把 Dia 里的 Claude 模型接进 magpie。我加了 DIA_DISABLE_NATIVE_TOOLS 开关，可以关掉原生工具声明。  
  [我的 PR](https://github.com/DaBinBinah/dia-bridge/pulls?q=is%3Apr+author%3Apawamamama)  

- **[bilibili-fav-organizer](https://github.com/yang1604454533-netizen/bilibili-fav-organizer)** · Python · PR 待审
  用 AI 给 B 站收藏夹分类。我把兜底分类做成可配置，让启发式规则不再绑死分类名。  
  [我的 PR](https://github.com/yang1604454533-netizen/bilibili-fav-organizer/pulls?q=is%3Apr+author%3Apawamamama)  

## 学习记录

- **[JavaProjects](https://github.com/pawamamama/JavaProjects)** · Java · 学习仓库
  自学 Java 时写的练习。  

---

本页由 [`data/projects.json`](data/projects.json) 生成。改完数据运行 `node scripts/build.mjs`，GitHub 上的 Action 也会自动跑。
