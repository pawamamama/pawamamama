// 从 data/projects.json 生成 README 和亮/暗两版终端卡片
// 用法：node scripts/build.mjs
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const dataPath = resolve(root, 'data/projects.json');
const data = JSON.parse(await readFile(dataPath, 'utf8'));

// GitHub 把 SVG 当图片渲染：外部字体和脚本都不会加载，
// 所以只用系统等宽字体栈，中文会回落到系统默认字体（已知限制）
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const W = 880;
const PAD = 32;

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
    const u = /[⺀-鿿豈-﫿＀-￯]/.test(ch) ? 1 : 0.55;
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
    // 贡献蛇由 .github/workflows/snake.yml 每天生成到 assets/，这里只引用不生成
    '<picture>',
    '  <source media="(prefers-color-scheme: dark)" srcset="assets/snake-dark.svg">',
    '  <img src="assets/snake.svg" alt="pawamamama 的贡献蛇热力图" width="880">',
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
      lines.push('');
    }
  }

  lines.push('---', '', '本页由 [`data/projects.json`](data/projects.json) 生成。改完数据运行 `node scripts/build.mjs`，GitHub 上的 Action 也会自动跑。', '');
  return lines.join('\n');
}

// 粗略估文本宽度：等宽字体西文约 0.6em，中文按 1em。用来定位光标和荧光笔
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
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes blink{0%{opacity:1}50%{opacity:0}}
@keyframes sweep{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@media (prefers-reduced-motion: reduce){.f,.cur,.hl{animation:none !important}}
</style>`;
}

function svg(themeName) {
  const t = themes[themeName];
  const groups = grouped();
  const body = [];
  let y = 82;
  let step = 0; // 动画序号，用来错开逐行淡入的时间
  let target = body; // text() 往这里追加，方便把一个项目包进 <g>

  const delay = () => (0.2 + step++ * 0.1).toFixed(2);
  const text = (x, ty, s, o = {}) => {
    const {
      size = 13, fill = t.ink, weight = 400, anchor = 'start', opacity = 1,
    } = o;
    target.push(`<text x="${x}" y="${ty}" font-family="${MONO}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" opacity="${opacity}">${xml(s)}</text>`);
  };

  for (const line of wrap(data.profile.intro, 64)) {
    text(PAD, y, line, { size: 14, fill: t.soft });
    y += 20;
  }
  y += 6;

  for (const role of groups) {
    y += 24;
    body.push(`<line x1="${PAD}" y1="${y - 17}" x2="${W - PAD}" y2="${y - 17}" stroke="${t.line}" stroke-dasharray="3 6" opacity=".7"/>`);
    text(PAD, y, `# ${role.title}`, { size: 12, fill: t.soft });
    y += 8;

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
      text(PAD, y, p.stat ?? '', {
        size: 12, weight: 700,
        fill: p.status === 'archived' ? t.red : t.ink,
      });
      y += 18;
      for (const line of wrap(p.summary, 64)) {
        text(PAD, y, line, { size: 12, fill: t.soft });
        y += 17;
      }
      if (p.upstream) {
        y += 15;
        text(PAD, y, `上游 ${p.upstream}`, { size: 11, fill: t.blue });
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
<circle cx="22" cy="24" r="5" fill="#C8323C"/><circle cx="39" cy="24" r="5" fill="#E0A33A"/><circle cx="56" cy="24" r="5" fill="#4E9E63"/>
<text x="${PAD}" y="29" font-family="${MONO}" font-size="12" fill="${t.soft}">${xml(title)}</text>
<rect class="cur" x="${curX}" y="18" width="7" height="13" fill="${t.ink}"/>
<text x="${W - PAD}" y="29" font-family="${MONO}" font-size="12" fill="${t.soft}" text-anchor="end">${data.projects.length} 项</text>
${body.join('\n')}
</svg>
`;
}

await mkdir(resolve(root, 'assets'), { recursive: true });
await writeFile(resolve(root, 'README.md'), readme(), 'utf8');
await writeFile(resolve(root, 'assets/terminal-light.svg'), svg('light'), 'utf8');
await writeFile(resolve(root, 'assets/terminal-dark.svg'), svg('dark'), 'utf8');

// 本地工作区里给网站留一份生成副本；在个人页仓库里没有 site/ 就跳过
const siteDir = resolve(root, '../site/data');
try {
  await access(siteDir);
  await writeFile(resolve(siteDir, 'projects.json'), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  console.log('已写入 README.md、两张 SVG，并同步 site/data/projects.json');
} catch {
  console.log('已写入 README.md 和两张 SVG');
}
