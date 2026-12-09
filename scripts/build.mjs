// 从 data/projects.json 生成 README 和亮/暗两版卡片
// 用法：node scripts/build.mjs
//   默认只改本仓库（README.md 和 assets/card-*.svg）；
//   加 SYNC_SITE=1 才会同步 ../site/data/projects.json
import { readFile, writeFile, mkdir, access, readdir, rm } from 'node:fs/promises';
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
const BAR_H = 48; // 顶部状态条高度
const LH = 28; // 打印纸行高：条纹每两行一换，跟网站 --lh 一致

const themes = {
  light: {
    bg: '#F7F8F2', frame: '#3A4A5C', bar: '#DDEBD9', ink: '#2B2F36',
    soft: '#686F78', line: '#C9CFC4', red: '#C8323C', blue: '#2A4FBF',
    mark: '#F4F06A', markOpacity: 0.85,
    // 打印纸横条纹：比标题栏淡一档，条纹在文字下面，不能压住文字对比度
    stripe: '#E6F0E3',
  },
  dark: {
    bg: '#1E242B', frame: '#11161B', bar: '#273038', ink: '#E8E6DC',
    soft: '#9AA3A0', line: '#39434C', red: '#FF7A85', blue: '#8FB0FF',
    // 暗色底上荧光黄太亮，压低不透明度才能保住文字对比度
    mark: '#F4F06A', markOpacity: 0.3,
    stripe: '#232B33',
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

// 项目名 → 安全的文件名片段：只保留字母数字和连字符，统一小写
function slug(name) {
  const s = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'project';
}

// 卡片清单：1 张介绍卡 + 每个项目一张卡（项目按分组顺序排）。
// 分组命令行行放在该组第一张卡的开头。
function cardList() {
  const used = new Set();
  // 重名（转成安全文件名后撞车）时补一个序号，保证文件名唯一
  const unique = (name) => {
    const base = slug(name);
    let s = base;
    let n = 2;
    while (used.has(s)) s = `${base}-${n++}`;
    used.add(s);
    return s;
  };

  const list = [{ kind: 'hero', slug: unique('hero') }];
  for (const role of grouped()) {
    role.items.forEach((p, i) => {
      list.push({ kind: 'project', slug: unique(p.name), role, p, first: i === 0 });
    });
  }
  return list;
}

// README 只放名字、自我介绍、蛇图和卡片，11 个项目的完整内容全部在卡片 SVG 里。
// 链接只写在 README 的 HTML 层：SVG 内部的 <a> 在 GitHub 的 <img> 上下文里点不了。
function readme(cards) {
  // 整块 <a><picture>…</picture></a> 写成一行，跟已验证可点的做法保持一致：
  // 多行写法要靠 Markdown 的行内 HTML 透传，跨行时容易出意外，一行最稳
  const cardLine = (card) => {
    // 项目卡用 <a> 包住整张图，介绍卡不包
    const open = card.kind === 'project' ? `<a href="${xml(`https://github.com/${card.p.repo}`)}">` : '';
    const close = card.kind === 'project' ? '</a>' : '';
    const alt = card.kind === 'project'
      ? `${card.p.name}：${card.p.summary}`
      : `${data.profile.login} 的自我介绍：${data.profile.intro}`;
    return `${open}<picture><source media="(prefers-color-scheme: dark)" srcset="assets/card-${card.slug}-dark.svg"><img src="assets/card-${card.slug}-light.svg" alt="${xml(alt)}" width="880"></picture>${close}`;
  };

  const lines = [
    '<div align="center">',
    '',
    `# ${md(data.profile.login)}`,
    '',
    md(data.profile.intro),
    '',
    // 贡献蛇由 .github/workflows/snake.yml 每天生成到 assets/，这里只引用不生成
    // 顺序要求：蛇图紧跟在自我介绍下面，卡片排后面
    '<picture>',
    '  <source media="(prefers-color-scheme: dark)" srcset="assets/snake-dark.svg">',
    '  <img src="assets/snake.svg" alt="pawamamama 的贡献蛇热力图" width="880">',
    '</picture>',
    '',
  ];

  // 每张卡之间空一行，Markdown 会各自成段，卡片就一行一张竖着排
  for (const card of cards) {
    lines.push(cardLine(card), '');
  }

  lines.push(
    `[个人网站](${data.profile.site}) · [GitHub](${data.profile.github})`,
    '',
    '</div>',
    '',
    '---',
    '',
    '本页由 [`data/projects.json`](data/projects.json) 生成。改完数据运行 `node scripts/build.mjs`，GitHub 上的 Action 也会自动跑。',
    '',
  );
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
.led{animation:led .9s steps(2) infinite}
/* 荧光笔循环：扫开 → 停一会儿 → 退回 → 再扫；不是播完就冻住的静态色块 */
.hl{transform-box:fill-box;transform-origin:0 50%;animation:sweep 4.2s cubic-bezier(.2,.7,.3,1) infinite both}
.st{transform-box:fill-box;transform-origin:50% 50%;animation:stamp .36s cubic-bezier(.2,1.4,.4,1) both}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes blink{0%{opacity:1}50%{opacity:0}}
@keyframes led{0%{opacity:1}50%{opacity:.3}}
@keyframes sweep{0%{transform:scaleX(0)}14%{transform:scaleX(1)}55%{transform:scaleX(1)}68%{transform:scaleX(0)}100%{transform:scaleX(0)}}
@keyframes stamp{from{opacity:0;transform:scale(1.9)}to{opacity:.88;transform:scale(1)}}
@media (prefers-reduced-motion: reduce){.f,.cur,.led,.hl,.st{animation:none !important}}
</style>`;
}

// 画一张卡：标题栏（LED + 状态文字）+ 横条纹 + 内容
// index 从 1 起算，total 是卡片总数（介绍卡也算一张）
function renderCard(card, themeName, index, total) {
  const t = themes[themeName];
  const body = [];
  let y = 82;
  let step = 0; // 卡片内动画序号，用来错开逐行淡入的时间
  let heroStep = 0; // 介绍区动画序号，节奏比项目快
  let target = body; // text() 往这里追加，方便把一段内容包进 <g>

  // 每张卡是独立文档，动画各自从头播，所以延迟都从 0 起算
  const delay = () => (0.05 + step++ * 0.1).toFixed(2);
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

  if (card.kind === 'hero') {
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
    y += 10;
  } else {
    const { p, role } = card;

    // ---------- 分组命令行行（照网站的 rolePage），只放在该组第一张卡的开头 ----------
    if (card.first) {
      body.push(`<line x1="${PAD}" y1="${y - 17}" x2="${W - PAD}" y2="${y - 17}" stroke="${t.line}" stroke-dasharray="3 6" opacity=".7"/>`);
      promptCmd(y, role.command);
      y += 20;
      text(PAD, y, `# ${role.title}，${role.items.length} 项`, { size: 12, fill: t.soft });
      y += 8;
    }

    // ---------- 项目条目（照网站的 hunk） ----------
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

  const height = y + 20;

  // 标题后面的光标位置靠估算文本宽度得到，偏几个像素不影响观感
  const title = `${data.profile.login}@desk — ~/projects`;
  const curX = Math.round(PAD + textWidth(title, 12) + 6);

  // 状态文字右对齐到右边距；不在它旁边再放光标，估算宽度有误差会压住末字
  const statusText = `正在打印 · ${index}/${total} 张`;
  const statusX = W - PAD;

  // 打印纸横条纹：条纹从状态条底边起算，每两行（2×LH）换一次颜色。
  // 整张纸用一个 <pattern> 平铺，只画一张底色 + 一段绿条；状态条盖在上面，
  // 所以条纹从 y=0 开始排也不会露进状态条
  const pid = `p-${card.slug}-${themeName}`;
  const cid = `c-${card.slug}-${themeName}`;
  const stripes = `<defs>
<pattern id="${pid}" width="${W}" height="${LH * 4}" patternUnits="userSpaceOnUse">
<rect width="${W}" height="${LH * 4}" fill="${t.bg}"/>
<rect width="${W}" height="${LH * 2}" fill="${t.stripe}"/>
</pattern>
<clipPath id="${cid}"><rect width="${W}" height="${height}" rx="14"/></clipPath>
</defs>
<rect width="${W}" height="${height}" rx="14" fill="url(#${pid})"/>`;

  // 状态条用 clip-path 跟着外框圆角裁切，边缘不会再露出尖角
  const bar = `<g clip-path="url(#${cid})">
<rect x="1" y="1" width="${W - 2}" height="${BAR_H - 1}" fill="${t.bar}"/>
<line x1="0" y1="${BAR_H}" x2="${W}" y2="${BAR_H}" stroke="${t.frame}" stroke-width="1.5"/>
</g>`;

  // 打印机状态条：左边一个会闪的橙色 LED，右边状态文字（网站顶部那条）
  const statusRow = `<circle class="led" cx="${PAD + 5}" cy="${BAR_H / 2}" r="4.5" fill="#F0A63A"/>
<text x="${PAD + 20}" y="${BAR_H / 2 + 4}" font-family="${MONO}" font-size="12" fill="${t.soft}">${xml(title)}</text>
<rect class="cur" x="${curX}" y="${BAR_H / 2 - 7}" width="7" height="13" fill="${t.ink}"/>
<text x="${statusX}" y="${BAR_H / 2 + 4}" font-family="${MONO}" font-size="12" fill="${t.soft}" text-anchor="end">${xml(statusText)}</text>`;

  // 标题和描述：介绍卡写自我介绍，项目卡写项目名和说明
  const svgTitle = card.kind === 'project' ? card.p.name : `${data.profile.login} 的项目`;
  const svgDesc = card.kind === 'project' ? card.p.summary : data.profile.intro;
  const label = card.kind === 'project' ? `${card.p.name} 项目卡片` : `${data.profile.login} 的介绍卡片`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="img" aria-label="${xml(label)}">
<title>${xml(svgTitle)}</title>
<desc>${xml(svgDesc)}</desc>
${styleBlock()}
${stripes}
${bar}
<rect width="${W}" height="${height}" rx="14" fill="none" stroke="${t.frame}" stroke-width="2"/>
${statusRow}
${body.join('\n')}
</svg>
`;
}

const assetsDir = resolve(root, 'assets');
await mkdir(assetsDir, { recursive: true });

// 先清掉上一次生成的卡片，避免改名后残留。
// 只删 card-*.svg 和旧的 terminal-*.svg；snake*.svg 由 snake Action 每天生成，绝不能碰
const stale = (await readdir(assetsDir)).filter((f) => /^(card-.*|terminal-.*)\.svg$/.test(f));
for (const f of stale) await rm(resolve(assetsDir, f));

const cards = cardList();
await writeFile(resolve(root, 'README.md'), readme(cards), 'utf8');
for (const [i, card] of cards.entries()) {
  for (const themeName of ['light', 'dark']) {
    await writeFile(
      resolve(assetsDir, `card-${card.slug}-${themeName}.svg`),
      renderCard(card, themeName, i + 1, cards.length),
      'utf8',
    );
  }
}

// 默认不动网站仓库；确实要同步时才加 SYNC_SITE=1
if (process.env.SYNC_SITE === '1') {
  const siteDir = resolve(root, '../site/data');
  try {
    await access(siteDir);
    await writeFile(resolve(siteDir, 'projects.json'), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    console.log('已同步 site/data/projects.json');
  } catch {
    console.log('没有 ../site/data，跳过同步');
  }
}

console.log(`已写入 README.md 和 ${cards.length * 2} 个 SVG（${cards.length} 张卡 × 亮/暗）`);
