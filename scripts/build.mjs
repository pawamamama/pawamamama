// 从 data/projects.json 生成 README 和亮/暗两版终端卡片
// 用法：node scripts/build.mjs
import { readFile, writeFile, mkdir, access, readdir, unlink } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const dataPath = resolve(root, 'data/projects.json');
const data = JSON.parse(await readFile(dataPath, 'utf8'));

// GitHub 把 SVG 当图片渲染：外部字体和脚本都不会加载，
// 所以只用系统等宽字体栈，中文会回落到系统默认字体（已知限制）
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
// 手写批注只能用系统楷体栈，访客机器上效果会不同（已知限制）
const HAND = 'Kaiti SC, KaiTi, STKaiti, serif';
const W = 880;
const PAD = 32;
const INNER = W - PAD * 2; // 正文可用宽度 816

const themes = {
  light: {
    bg: '#F7F8F2', frame: '#3A4A5C', bar: '#DDEBD9', ink: '#2B2F36',
    soft: '#686F78', line: '#C9CFC4', red: '#C8323C', blue: '#2A4FBF',
    mark: '#F4F06A', markOpacity: 0.85,
  },
  dark: {
    bg: '#1E242B', frame: '#11161B', bar: '#273038', ink: '#E8E6DC',
    soft: '#9AA3A0', line: '#39434C', red: '#FF7A85', blue: '#8FB0FF',
    // 暗色底上荧光黄太亮，压低不透明度才能保住文字对比度
    mark: '#F4F06A', markOpacity: 0.3,
  },
};

const xml = (s) => String(s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;');

const md = (s) => String(s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replace(/([\[\]])/g, '\\$1');

// 粗略按“中文 1 格、西文 0.55 格”折行，够 SVG 卡片用
function wrap(text, maxUnits) {
  const out = [];
  let line = '';
  let used = 0;
  for (const ch of String(text)) {
    const u = /[⺀-鿿豈-﫿＀-￯]/.test(ch) ? 1 : 0.55;
    if (used + u > maxUnits && line) {
      const cut = line.lastIndexOf(' ');
      if (cut > 8) {
        out.push(line.slice(0, cut));
        line = line.slice(cut + 1);
        used = [...line].reduce((n, c) => n + (/[⺀-鿿]/.test(c) ? 1 : 0.55), 0);
      } else {
        out.push(line);
        line = '';
        used = 0;
      }
    }
    line += ch;
    used += u;
  }
  if (line.trim()) out.push(line.trimEnd());
  return out;
}

function grouped() {
  return data.roles
    .map((role) => ({ ...role, items: data.projects.filter((p) => p.role === role.id) }))
    .filter((role) => role.items.length > 0);
}

// 链接行：GitHub 地址 + 上游（非自己仓库或写了 upstream）+ 我的 PR
function linkParts(p) {
  const own = p.repo.startsWith(`${data.profile.login}/`);
  const parts = [`github.com/${p.repo}`];
  if (p.upstream) parts.push(`上游 ${p.upstream}`);
  if (!own || p.upstream) parts.push('我的 PR');
  return parts;
}

// ---------- 贡献蛇 ----------
// snake.svg / snake-dark.svg 由 .github/workflows/snake.yml 每天生成并提交。
// GitHub 把 SVG 当 <img> 渲染，外部资源不加载，所以 <image href> 是空图，
// 只能在生成时把蛇图内容原样嵌进卡片（位置跟网站一样：介绍区之后、第一个分组之前）。
const SNAKE_CMD = "gh api graphql -f query='contributionsCollection' | render snake";
const SNAKE_W = INNER; // 和网站一样占满正文栏 816

async function loadSnake(themeName) {
  const file = themeName === 'dark' ? 'snake-dark.svg' : 'snake.svg';
  const raw = await readFile(resolve(root, 'assets', file), 'utf8');
  const open = raw.match(/<svg\b[^>]*>/);
  const viewBox = open && open[0].match(/viewBox="([^"]+)"/);
  if (!viewBox) throw new Error(`assets/${file} 里没有 viewBox，嵌不进卡片`);
  const inner = raw.slice(open.index + open[0].length, raw.lastIndexOf('</svg>'));
  const [, , vw, vh] = viewBox[1].trim().split(/[\s,]+/).map(Number);
  return { viewBox: viewBox[1], inner, height: Number(((SNAKE_W * vh) / vw).toFixed(2)) };
}
const snakes = { light: await loadSnake('light'), dark: await loadSnake('dark') };

function readme() {
  const groups = grouped();
  const lines = [
    '<div align="center">',
    '',
    `# ${md(data.profile.login)}`,
    '',
    md(data.profile.intro),
    '',
    '<picture>',
    '  <source media="(prefers-color-scheme: dark)" srcset="assets/terminal-dark.svg">',
    '  <img src="assets/terminal-light.svg" alt="pawamamama 的项目终端卡片" width="880">',
    '</picture>',
    '',
    `[个人网站](${data.profile.site}) · [GitHub](${data.profile.github})`,
    '',
    '</div>',
    '',
  ];

  for (const role of groups) {
    lines.push(`## ${role.title}`, '');
    for (const p of role.items) {
      const flags = [p.lang, p.stat].filter(Boolean).join(' · ');
      lines.push(`- **[${md(p.name)}](https://github.com/${p.repo})**${flags ? ` · ${flags}` : ''}`);
      lines.push(`  ${md(p.summary)}  `);
      const links = [];
      if (p.upstream) links.push(`[上游](https://github.com/${p.upstream})`);
      if (p.upstream || !p.repo.startsWith(`${data.profile.login}/`)) {
        const repo = p.upstream ?? p.repo;
        links.push(`[我的 PR](https://github.com/${repo}/pulls?q=is%3Apr+author%3A${data.profile.login})`);
      }
      if (links.length) lines.push(`  ${links.join(' · ')}  `);
      // 手写批注：README 里作为一行引用，位置跟卡片一致（在条目最后）
      if (p.note) lines.push(`  > ${md(p.note)}`);
      lines.push('');
    }
  }

  lines.push('---', '', '本页由 [`data/projects.json`](data/projects.json) 生成。改完数据运行 `node scripts/build.mjs`，GitHub 上的 Action 也会自动跑。', '');
  return lines.join('\n');
}

// 粗略估文本宽度：等宽字体西文约 0.6em，中文按 1em。用来定位光标、荧光笔和印章
function textWidth(s, size) {
  return [...String(s)].reduce(
    (n, c) => n + (/[⺀-鿿豈-﫿＀-￯]/.test(c) ? size : size * 0.6),
    0,
  );
}

// SVG 内部样式：GitHub 用 <img> 渲染 SVG，脚本不执行、外部资源不加载，
// 所以动效只靠 CSS @keyframes；系统开了“减少动态效果”时全部停掉
function styleBlock() {
  return `<style>
.f{animation:fade .5s ease both}
.cur{animation:blink 1.2s step-end infinite}
.hl{transform-box:fill-box;transform-origin:0 50%;animation:sweep .55s cubic-bezier(.2,.7,.3,1) both}
.st{transform-box:fill-box;transform-origin:50% 50%;animation:stamp .36s cubic-bezier(.2,1.4,.4,1) both}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes blink{0%{opacity:1}50%{opacity:0}}
@keyframes sweep{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes stamp{from{opacity:0;transform:scale(1.9)}to{opacity:.88;transform:scale(1)}}
@media (prefers-reduced-motion: reduce){.f,.cur,.hl,.st{animation:none !important}}
</style>`;
}

function svg(themeName) {
  const t = themes[themeName];
  const groups = grouped();
  const body = [];
  let y = 82;
  let step = 0; // 项目动画序号，用来错开逐行淡入的时间
  let heroStep = 0; // 介绍区动画序号，节奏比项目快，先打完再出项目
  let target = body; // text() 往这里追加，方便把一段内容包进 <g>

  // 介绍区先打完，项目再逐个出纸（跟网站按页打印的顺序一致）
  const HERO_DONE = 1.7;
  const delay = () => (HERO_DONE + step++ * 0.1).toFixed(2);
  const heroDelay = () => (0.05 + heroStep++ * 0.08).toFixed(2);
  const text = (x, ty, s, o = {}) => {
    const {
      size = 13, fill = t.ink, weight = 400, anchor = 'start', opacity = 1,
      font = MONO, spacing = null,
    } = o;
    const ls = spacing == null ? '' : ` letter-spacing="${spacing}"`;
    target.push(`<text x="${x}" y="${ty}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" opacity="${opacity}"${ls}>${xml(s)}</text>`);
  };

  // 命令行行：提示符淡墨色，命令墨色（网站的 .ps1 / .cmd）
  const ps1 = `${data.profile.login}@desk:~$ `;
  const promptCmd = (ty, cmd, size = 13) => {
    text(PAD, ty, ps1, { size, fill: t.soft });
    text(Math.round(PAD + textWidth(ps1, size)), ty, cmd, { size });
  };

  // 把一段内容包进淡入的 <g>，回调里往 target 追加
  const fadeGroup = (at, fn) => {
    const block = [];
    const prev = target;
    target = block;
    fn(at);
    target = prev;
    body.push(`<g class="f" style="animation-delay:${at}s">${block.join('')}</g>`);
  };

  // ---------- 介绍区（照网站的 heroPage） ----------
  fadeGroup(heroDelay(), () => promptCmd(y, 'whoami'));

  y += 62;
  fadeGroup(heroDelay(), () => {
    text(PAD, y, data.profile.login, { size: 64, weight: 700 });
    // 名字后面的光标，宽度和高度按 0.4em / 0.82em 估
    const cx = Math.round(PAD + textWidth(data.profile.login, 64) + 8);
    target.push(`<rect class="cur" x="${cx}" y="${y - 52}" width="24" height="52" fill="${t.ink}"/>`);
  });

  // 蓝色手写批注：网站里在名字右侧，卡片没有右侧栏，放在名字下面
  y += 30;
  for (const line of wrap(data.profile.intro, 48)) {
    fadeGroup(heroDelay(), () => text(PAD, y, line, { size: 16, fill: t.blue, font: HAND }));
    y += 22;
  }

  y += 10;
  fadeGroup(heroDelay(), () => promptCmd(y, 'git diff 别人的工具 我补过的版本'));

  y += 20;
  fadeGroup(heroDelay(), () => text(PAD, y, '--- a/别人的工具（还差一点）', { size: 13, fill: t.soft }));

  y += 20;
  fadeGroup(heroDelay(), () => text(PAD, y, '+++ b/我补过的版本（刚好能用）', { size: 13, fill: t.soft }));

  // 删除行：淡墨色 + 红笔划线；新增行：荧光黄底色
  y += 22;
  for (const line of wrap(`- ${data.profile.hero.before}`, 60)) {
    fadeGroup(heroDelay(), (at) => {
      const w = Math.round(textWidth(line, 13) + 8);
      target.push(`<rect class="hl" x="${PAD - 4}" y="${y - 5}" width="${w}" height="2.5" rx="1.25" fill="${t.red}" style="animation-delay:${(Number(at) + 0.3).toFixed(2)}s"/>`);
      text(PAD, y, line, { size: 13, fill: t.soft });
    });
    y += 22;
  }

  y += 2;
  for (const line of wrap(`+ ${data.profile.hero.after}`, 60)) {
    fadeGroup(heroDelay(), (at) => {
      const w = Math.round(textWidth(line, 13) + 8);
      target.push(`<rect class="hl" x="${PAD - 4}" y="${y - 14}" width="${w}" height="19" rx="2" fill="${t.mark}" opacity="${t.markOpacity}" style="animation-delay:${(Number(at) + 0.3).toFixed(2)}s"/>`);
      text(PAD, y, line, { size: 13 });
    });
    y += 24;
  }

  fadeGroup(heroDelay(), () => text(PAD, y, '# 往下翻是这份补丁的明细，每一条都能点进 GitHub 核对。', { size: 13, fill: t.soft }));

  // ---------- 贡献蛇（照网站的 snakePage：介绍区之后、第一个分组之前） ----------
  const sn = snakes[themeName];
  y += 26;
  fadeGroup(heroDelay(), () => {
    target.push(`<line x1="${PAD}" y1="${y - 17}" x2="${W - PAD}" y2="${y - 17}" stroke="${t.line}" stroke-dasharray="3 6" opacity=".7"/>`);
    promptCmd(y, SNAKE_CMD);
    y += 20;
    text(PAD, y, '# 这一年的提交，蛇吃掉的每一格都是一次贡献', { size: 12, fill: t.soft });
  });
  y += 14;
  fadeGroup(heroDelay(), () => {
    // 嵌套 <svg> 带蛇图自己的 viewBox，缩放和动画跟单独引用时完全一样
    target.push(`<svg x="${PAD}" y="${y}" width="${SNAKE_W}" height="${sn.height}" viewBox="${sn.viewBox}">${sn.inner}</svg>`);
    y += sn.height + 4;
    text(PAD, y, '由 GitHub Action 每天自动生成，数据来自 GitHub 的贡献记录。', { size: 12, fill: t.soft });
  });

  // ---------- 分组页（照网站的 rolePage） ----------
  for (const role of groups) {
    y += 26;
    body.push(`<line x1="${PAD}" y1="${y - 17}" x2="${W - PAD}" y2="${y - 17}" stroke="${t.line}" stroke-dasharray="3 6" opacity=".7"/>`);
    promptCmd(y, role.command);
    y += 20;
    text(PAD, y, `# ${role.title}，${role.items.length} 项`, { size: 12, fill: t.soft });
    y += 8;

    // ---------- 项目条目（照网站的 hunk） ----------
    for (const p of role.items) {
      const at = delay();
      const block = [];
      target = block;
      y += 26;
      // 荧光笔：先画在项目名下面，再由 CSS 从左往右扫开
      target.push(`<rect class="hl" x="${PAD - 4}" y="${y - 14}" width="${Math.round(textWidth(p.name, 15) + 8)}" height="19" rx="2" fill="${t.mark}" opacity="${t.markOpacity}" style="animation-delay:${(Number(at) + 0.25).toFixed(2)}s"/>`);
      text(PAD, y, p.name, { size: 15, weight: 700 });
      text(W - PAD, y, p.lang ?? '', { size: 12, fill: t.soft, anchor: 'end' });
      y += 19;

      if (p.status === 'archived') {
        // 已停更：红笔印章（外层 g 负责歪 7 度，内层 g 负责盖下去的动画）
        // 印章歪着会压到上面的项目名，多留 8px
        y += 8;
        const label = p.stat ?? '';
        const sw = Math.round(textWidth(label, 15) + 20 + [...label].length * 2);
        const scx = PAD + sw / 2;
        target.push(`<g transform="rotate(-7 ${scx} ${y - 5})"><g class="st" opacity="0.88" style="animation-delay:${(Number(at) + 0.3).toFixed(2)}s"><rect x="${PAD}" y="${y - 17}" width="${sw}" height="24" rx="4" fill="none" stroke="${t.red}" stroke-width="2"/><text x="${scx}" y="${y}" font-family="${HAND}" font-size="15" fill="${t.red}" text-anchor="middle" letter-spacing="2">${xml(label)}</text></g></g>`);
        y += 22;
      } else {
        text(PAD, y, p.stat ?? '', { size: 12, weight: 700 });
        y += 18;
      }

      for (const line of wrap(p.summary, 64)) {
        text(PAD, y, line, { size: 12, fill: t.soft });
        y += 17;
      }

      // 链接行：太宽就折成多行，保证不越出 880
      let cur = '';
      const linkLines = [];
      for (const part of linkParts(p)) {
        const next = cur ? `${cur} · ${part}` : part;
        if (cur && textWidth(next, 11) > INNER) {
          linkLines.push(cur);
          cur = part;
        } else {
          cur = next;
        }
      }
      if (cur) linkLines.push(cur);
      for (const line of linkLines) {
        y += 16;
        text(PAD, y, line, { size: 11, fill: t.blue });
      }

      // 手写批注：网站里在条目右侧，卡片没有右侧栏，放到条目下方靠右
      if (p.note) {
        const noteLines = wrap(p.note, 50);
        noteLines.forEach((line, i) => {
          y += 20;
          const w = Math.round(textWidth(line, 15));
          const ax = W - PAD - w - 40;
          const parts = [];
          // 手画的弯箭头，指向左边的正文（只在第一行画）
          if (i === 0 && ax > PAD) {
            parts.push(`<path d="M44 12 C 32 2, 18 2, 4 9 M4 9 L 11 3 M4 9 L 12 13" transform="translate(${ax} ${y - 13}) scale(.8)" fill="none" stroke="${t.red}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
          }
          parts.push(`<text x="${W - PAD}" y="${y}" font-family="${HAND}" font-size="15" fill="${t.red}" text-anchor="end">${xml(line)}</text>`);
          target.push(`<g transform="rotate(-2.5 ${W - PAD} ${y})">${parts.join('')}</g>`);
        });
      }

      y += 10;
      target = body;
      body.push(`<g class="f" style="animation-delay:${at}s">${block.join('')}</g>`);
    }
  }

  y += 26;
  body.push(`<line x1="${PAD}" y1="${y - 16}" x2="${W - PAD}" y2="${y - 16}" stroke="${t.line}" stroke-dasharray="3 6" opacity=".7"/>`);
  text(PAD, y, `由 data/projects.json 生成 · ${data.projects.length} 个项目`, { size: 11, fill: t.soft });
  text(W - PAD, y, data.profile.site.replace(/^https?:\/\//, ''), { size: 11, fill: t.soft, anchor: 'end' });
  const height = y + 30;

  // 标题后面的光标位置靠估算文本宽度得到，偏几个像素不影响观感
  const title = `${data.profile.login}@desk — ~/projects`;
  const curX = Math.round(PAD + textWidth(title, 12) + 6);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="img" aria-label="pawamamama 的项目终端卡片">
<title>pawamamama 的项目</title>
<desc>${xml(data.profile.intro)}</desc>
${styleBlock()}
<rect width="${W}" height="${height}" rx="14" fill="${t.bg}" stroke="${t.frame}" stroke-width="2"/>
<path d="M0 14a14 14 0 0 1 14-14h852a14 14 0 0 1 14 14v34H0z" fill="${t.bar}"/>
<text x="${PAD}" y="29" font-family="${MONO}" font-size="12" fill="${t.soft}">${xml(title)}</text>
<rect class="cur" x="${curX}" y="18" width="7" height="13" fill="${t.ink}"/>
<text x="${W - PAD}" y="29" font-family="${MONO}" font-size="12" fill="${t.soft}" text-anchor="end">${data.projects.length} 项</text>
${body.join('\n')}
</svg>
`;
}

const assetsDir = resolve(root, 'assets');
await mkdir(assetsDir, { recursive: true });

// 清掉旧版本（每项目一张卡）留下的图，避免仓库里残留没人引用的 SVG。
// 只删 hero-*.svg / label-*.svg / card-*.svg；snake*.svg 由 snake Action 每天生成，绝不能碰
const stale = (await readdir(assetsDir)).filter((f) => /^(hero|label|card)-.*\.svg$/.test(f));
for (const f of stale) await unlink(resolve(assetsDir, f));

await writeFile(resolve(root, 'README.md'), readme(), 'utf8');
await writeFile(resolve(assetsDir, 'terminal-light.svg'), svg('light'), 'utf8');
await writeFile(resolve(assetsDir, 'terminal-dark.svg'), svg('dark'), 'utf8');

// 本地工作区里给网站留一份生成副本；在个人页仓库里没有 site/ 就跳过
const siteDir = resolve(root, '../site/data');
try {
  await access(siteDir);
  await writeFile(resolve(siteDir, 'projects.json'), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  console.log('已写入 README.md、两张 SVG，并同步 site/data/projects.json');
} catch {
  console.log('已写入 README.md 和两张 SVG');
}
