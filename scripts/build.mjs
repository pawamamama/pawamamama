// 从 data/projects.json 生成 README 和三套 SVG（亮 / 暗 / 窄屏）
// 用法：node scripts/build.mjs
//   默认只改本仓库（README.md 和 assets/ 下的 hero-*.svg、label-*.svg、card-*.svg）；
//   加 SYNC_SITE=1 才会同步 ../site/data/projects.json
//
// 结构照抄 Nwflower/Nwflower：
//   - 介绍图一张，宽度 880
//   - 每个分组一张小标题图 + 该组每个项目一张窄条卡，宽度都是 900
//   - 每张图三套版本：light / dark / narrow（narrow 内部自己跟随访客配色）
//   - 链接只写在 README 的 HTML 层，SVG 内部不写 <a href>
import { readFile, writeFile, mkdir, access, readdir, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const data = JSON.parse(await readFile(resolve(root, 'data/projects.json'), 'utf8'));
const LOGIN = data.profile.login;

// GitHub 把 SVG 当图片渲染：外部字体和脚本都不会加载，
// 所以只用系统等宽字体栈，中文会回落到系统默认字体（已知限制）
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
// 手写批注只能用系统楷体栈，访客机器上效果会不同（已知限制）
const HAND = 'Kaiti SC, KaiTi, STKaiti, serif';

const LH = 28;          // 打印纸行高：条纹每两行一换，跟网站 --lh 一致
const W_HERO = 880;     // 介绍图宽度
const W_WIDE = 900;     // 窄条卡和小标题图宽度（照抄 Nwflower）
const W_NARROW = 420;   // 窄屏版宽度（照抄 Nwflower）
const BAR_H = LH * 2;   // 介绍图顶部打印机状态条高度，正好两行，条纹能从它下面整齐开始
const NARROW_BP = 600;  // 窄屏版在视口 ≤600px 时启用

const themes = {
  light: {
    bg: '#F7F8F2', bar: '#DDEBD9', ink: '#2B2F36', soft: '#686F78',
    red: '#C8323C', blue: '#2A4FBF', mark: '#F4F06A', markOpacity: 0.85,
    frame: '#3A4A5C', line: '#C9CFC4', barFill: '#3A4A5C', barText: '#CFD6CC',
    // 卡片没有齿孔和阴影衬托，网站原色 #DDEBD9 的条纹几乎看不出，所以绿条加深两档
    stripe: '#B9D6B3',
  },
  dark: {
    bg: '#1E242B', bar: '#273038', ink: '#E8E6DC', soft: '#9AA3A0',
    red: '#FF7A85', blue: '#8FB0FF', mark: '#F4F06A', markOpacity: 0.3,
    frame: '#11161B', line: '#39434C', barFill: '#11161B', barText: '#CFD6CC',
    stripe: '#333E48',
  },
};

const xml = (s) => String(s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;');

const md = (s) => String(s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replace(/([\[\]])/g, '\\$1');

// ---------- 文本度量与折行 ----------
// 中文按 1 格、西文按 0.6 格估算；折行和定位光标/荧光笔/印章共用同一套度量，
// 这样折出来的行一定不会超出可用宽度
const CJK = /[⺀-鿿豈-﫿＀-￯]/;
const units = (s) => [...String(s)].reduce((n, c) => n + (CJK.test(c) ? 1 : 0.6), 0);
const textWidth = (s, size) => units(s) * size;
const maxUnits = (inner, size) => Math.max(4, Math.floor(inner / size) - 1);

// 行首不放收尾标点，不然中文排版会很难看
const NO_LINE_START = new Set([...'，。；：、！？」）》']);

// 中文逐字断，西文按词断
function tokens(text) {
  const out = [];
  let word = '';
  for (const ch of String(text)) {
    if (CJK.test(ch)) {
      if (word) { out.push(word); word = ''; }
      out.push(ch);
    } else if (ch === ' ') {
      if (word) { out.push(word); word = ''; }
      out.push(' ');
    } else {
      word += ch;
    }
  }
  if (word) out.push(word);
  return out;
}

function wrap(text, max) {
  const lines = [];
  let line = '';
  let used = 0;
  for (const tok of tokens(text)) {
    const u = units(tok);
    if (line && used + u > max && !NO_LINE_START.has(tok)) {
      lines.push(line.trimEnd());
      line = tok === ' ' ? '' : tok;
      used = tok === ' ' ? 0 : u;
      continue;
    }
    line += tok;
    used += u;
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

// 把几段文字用分隔符连起来，太宽就折成多行
function joinLines(parts, sep, size, maxW) {
  const out = [];
  let cur = '';
  for (const part of parts) {
    const next = cur ? `${cur}${sep}${part}` : part;
    if (cur && textWidth(next, size) > maxW) {
      out.push(cur);
      cur = part;
    } else {
      cur = next;
    }
  }
  if (cur) out.push(cur);
  return out;
}

// 命令行：宽屏一行放得下；窄屏放不下时提示符和命令各占一行
function promptLines(cmd, size, maxW) {
  const ps1 = `${LOGIN}@desk:~$ `;
  if (textWidth(ps1, size) + textWidth(cmd, size) <= maxW) return [{ ps1, cmd }];
  return [{ ps1 }, { cmd }];
}

// ---------- 数据整理 ----------
function grouped() {
  return data.roles
    .map((role) => ({ ...role, items: data.projects.filter((p) => p.role === role.id) }))
    .filter((role) => role.items.length > 0);
}

// 链接行：GitHub 地址 + 上游（非自己仓库或写了 upstream）+ 我的 PR
function linkParts(p) {
  const own = p.repo.startsWith(`${LOGIN}/`);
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

// 项目清单（按分组顺序），转成安全文件名后撞车时补序号
function projectList() {
  const used = new Set();
  const list = [];
  for (const role of grouped()) {
    for (const p of role.items) {
      const base = slug(p.name);
      let s = base;
      let n = 2;
      while (used.has(s)) s = `${base}-${n++}`;
      used.add(s);
      list.push({ slug: s, p, role });
    }
  }
  return list;
}

// ---------- SVG 样式 ----------
// 颜色全部走 CSS 类：light / dark 各出一份规则，narrow 把两份都写进去，
// 用 @media (prefers-color-scheme: dark) 自己跟随访客配色
function themeCss(variant) {
  const rules = (t) => [
    `.bg{fill:${t.bg}}`,
    `.gp{fill:${t.bar}}`,
    `.sp{fill:${t.stripe}}`,
    `.fr{stroke:${t.frame}}`,
    `.bf{fill:${t.barFill}}`,
    `.bt{fill:${t.barText}}`,
    `.ink{fill:${t.ink}}`,
    `.sf{fill:${t.soft}}`,
    `.rd{fill:${t.red}}`,
    `.rs{stroke:${t.red}}`,
    `.bl{fill:${t.blue}}`,
    `.mk{fill:${t.mark};opacity:${t.markOpacity}}`,
    `.ln{stroke:${t.line}}`,
    `.l2{stroke:${t.soft}}`,
  ].join('');
  if (variant === 'narrow') {
    return `${rules(themes.light)}@media (prefers-color-scheme:dark){${rules(themes.dark)}}`;
  }
  return rules(themes[variant]);
}

// 动效只靠 CSS @keyframes（<img> 上下文里脚本不执行、外部资源不加载）
// 每张图都是独立文档，动画各自从头播，所以延迟都从 0 起算
function motionCss() {
  return [
    '.f{animation:fade .5s ease both}',
    '.cur{animation:blink 1.2s step-end infinite}',
    '.led{animation:led .9s steps(2) infinite}',
    // 荧光笔循环：扫开 → 停一会儿 → 退回 → 再扫；不是播完就冻住的静态色块
    '.hl{transform-box:fill-box;transform-origin:0 50%;animation:sweep 4.2s cubic-bezier(.2,.7,.3,1) infinite both}',
    '.st{transform-box:fill-box;transform-origin:50% 50%;animation:stamp .36s cubic-bezier(.2,1.4,.4,1) both}',
    // 小标题图那条横线上跑的一小段“纸包”
    '.pk{stroke-dasharray:.05 1.2;stroke-dashoffset:.1;animation:pk 6s cubic-bezier(.6,0,.35,1) infinite}',
    '@keyframes fade{from{opacity:0}to{opacity:1}}',
    '@keyframes blink{0%{opacity:1}50%{opacity:0}}',
    '@keyframes led{0%{opacity:1}50%{opacity:.3}}',
    '@keyframes sweep{0%{transform:scaleX(0)}14%{transform:scaleX(1)}55%{transform:scaleX(1)}68%{transform:scaleX(0)}100%{transform:scaleX(0)}}',
    '@keyframes stamp{from{opacity:0;transform:scale(1.9)}to{opacity:.88;transform:scale(1)}}',
    '@keyframes pk{0%{stroke-dashoffset:.1}55%,100%{stroke-dashoffset:-1.1}}',
    '@media (prefers-reduced-motion: reduce){.f,.cur,.led,.hl,.st,.pk{animation:none !important}}',
  ].join('');
}

function svgDoc({ w, h, label, title, desc, variant, body }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${xml(label)}">
<title>${xml(title)}</title>
<desc>${xml(desc)}</desc>
<style>${themeCss(variant)}${motionCss()}</style>
${body}
</svg>
`;
}

// ---------- 画图小工具 ----------
const text = (x, y, s, o = {}) => {
  const {
    size = 13, cls = 'ink', weight = 400, anchor = 'start', font = MONO, ls = null,
  } = o;
  const spacing = ls == null ? '' : ` letter-spacing="${ls}"`;
  return `<text class="${cls}" x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}"${spacing}>${xml(s)}</text>`;
};

// 打印纸横条纹：每两行（2×LH）换一次颜色，用 <pattern> 平铺。
// offset 让条纹从指定位置起算（介绍图从状态条底边起算，条纹能整齐接上）
function paper(w, h, { rx = 14, offset = 0 } = {}) {
  return `<defs>
<pattern id="p" width="${w}" height="${LH * 4}" y="${offset}" patternUnits="userSpaceOnUse">
<rect class="bg" width="${w}" height="${LH * 4}"/>
<rect class="sp" width="${w}" height="${LH * 2}"/>
</pattern>
<clipPath id="c"><rect width="${w}" height="${h}" rx="${rx}"/></clipPath>
</defs>
<rect width="${w}" height="${h}" rx="${rx}" fill="url(#p)"/>
<rect class="fr" width="${w}" height="${h}" rx="${rx}" fill="none" stroke-width="2"/>`;
}

// 手画的弯箭头，指向左边的正文（网站 main.js 里那条 path）
const ARROW = 'M44 12 C 32 2, 18 2, 4 9 M4 9 L 11 3 M4 9 L 12 13';

// ---------- 介绍图 ----------
// 打印纸 + 打印机状态条 + whoami + 大名字 + 蓝色手写批注 + git diff 块 + 结尾注释行。
// 这是用户独有的东西，Nwflower 没有，所以状态条只出现在这张图上。
function renderHero(variant) {
  const wide = variant !== 'narrow';
  const w = wide ? W_HERO : W_NARROW;
  const pad = wide ? 32 : 20;
  const inner = w - pad * 2;
  const size = wide ? 13 : 12;
  const nameSize = wide ? 64 : 40;
  const introSize = wide ? 16 : 15;
  const out = [];
  let y = BAR_H + (wide ? 34 : 30);
  let step = 0;
  const delay = () => (0.05 + step++ * 0.08).toFixed(2);

  // 介绍图先播：节奏比项目卡快
  const group = (fn) => {
    const at = delay();
    const block = [];
    fn(block, Number(at));
    out.push(`<g class="f" style="animation-delay:${at}s">${block.join('')}</g>`);
  };
  const prompt = (block, ty, cmd, sz = size) => {
    const ps1 = `${LOGIN}@desk:~$ `;
    block.push(text(pad, ty, ps1, { size: sz, cls: 'sf' }));
    block.push(text(Math.round(pad + textWidth(ps1, sz)), ty, cmd, { size: sz, cls: 'ink' }));
  };

  group((b) => prompt(b, y, 'whoami'));

  y += wide ? 62 : 50;
  group((b) => {
    b.push(text(pad, y, LOGIN, { size: nameSize, weight: 700, cls: 'ink' }));
    // 名字后面的光标，宽度和高度按 0.375em / 0.81em 估
    const cx = Math.round(pad + textWidth(LOGIN, nameSize) + 8);
    b.push(`<rect class="cur ink" x="${cx}" y="${Math.round(y - nameSize * 0.81)}" width="${Math.round(nameSize * 0.375)}" height="${Math.round(nameSize * 0.81)}"/>`);
  });

  // 蓝色手写批注：网站里在名字右侧，SVG 没有右侧栏，放在名字下面
  y += wide ? 32 : 28;
  for (const line of wrap(data.profile.intro, maxUnits(inner, introSize))) {
    group((b) => b.push(text(pad, y, line, { size: introSize, cls: 'bl', font: HAND })));
    y += wide ? 24 : 22;
  }

  y += wide ? 12 : 8;
  group((b) => prompt(b, y, 'git diff 别人的工具 我补过的版本'));

  y += wide ? 22 : 20;
  group((b) => b.push(text(pad, y, '--- a/别人的工具（还差一点）', { size, cls: 'sf' })));

  y += wide ? 22 : 20;
  group((b) => b.push(text(pad, y, '+++ b/我补过的版本（刚好能用）', { size, cls: 'sf' })));

  // 删除行：淡墨色 + 红笔划线；新增行：荧光黄底色
  y += wide ? 24 : 22;
  for (const line of wrap(`- ${data.profile.hero.before}`, maxUnits(inner, size))) {
    group((b, at) => {
      const lw = Math.round(textWidth(line, size) + 8);
      b.push(`<rect class="hl rd" x="${pad - 4}" y="${y - 5}" width="${lw}" height="2.5" rx="1.25" style="animation-delay:${(at + 0.3).toFixed(2)}s"/>`);
      b.push(text(pad, y, line, { size, cls: 'sf' }));
    });
    y += wide ? 24 : 22;
  }

  y += 2;
  for (const line of wrap(`+ ${data.profile.hero.after}`, maxUnits(inner, size))) {
    group((b, at) => {
      const lw = Math.round(textWidth(line, size) + 8);
      b.push(`<rect class="hl mk" x="${pad - 4}" y="${y - 14}" width="${lw}" height="19" rx="2" style="animation-delay:${(at + 0.3).toFixed(2)}s"/>`);
      b.push(text(pad, y, line, { size, cls: 'ink' }));
    });
    y += wide ? 26 : 24;
  }

  group((b) => b.push(text(pad, y, '# 往下翻是这份补丁的明细，每一条都能点进 GitHub 核对。', { size, cls: 'sf' })));
  y += 10;

  const height = y + 22;

  // 打印机状态条：左边一个会闪的橙色 LED，中间是终端标题，右边状态文字（网站顶部那条）
  const title = wide ? `${LOGIN}@desk — ~/projects` : `${LOGIN}@desk`;
  const status = wide ? `正在打印 · ${data.projects.length} 项` : '正在打印';
  const barSize = wide ? 12 : 11;
  const curX = Math.round(pad + 20 + textWidth(title, barSize) + 6);
  const statusRow = `<g clip-path="url(#c)"><rect class="bf" x="1" y="1" width="${w - 2}" height="${BAR_H - 1}"/></g>
<line class="fr" x1="0" y1="${BAR_H}" x2="${w}" y2="${BAR_H}" stroke-width="1.5"/>
<circle class="led" cx="${pad + 5}" cy="${BAR_H / 2}" r="4.5" fill="#F0A63A"/>
${text(pad + 20, BAR_H / 2 + 4, title, { size: barSize, cls: 'bt' })}
<rect class="cur bt" x="${curX}" y="${BAR_H / 2 - 7}" width="7" height="13"/>
${text(w - pad, BAR_H / 2 + 4, status, { size: barSize, cls: 'bt', anchor: 'end' })}`;

  return svgDoc({
    w,
    h: height,
    label: `${LOGIN} 的补丁单介绍`,
    title: LOGIN,
    desc: data.profile.intro,
    variant,
    body: `${paper(w, height, { offset: BAR_H })}
${statusRow}
${out.join('\n')}`,
  });
}

// ---------- 分组小标题图 ----------
// 高度小（60~84px），横条纹放不下，所以整条用单条绿底。
// 内容照网站的 rolePage：命令行 + “# 分组名，N 项”。
function renderLabel(role, variant, index) {
  const wide = variant !== 'narrow';
  const w = wide ? W_WIDE : W_NARROW;
  const pad = wide ? 32 : 20;
  const inner = w - pad * 2;
  const size = wide ? 12.5 : 11;
  const count = ` · ${role.items.length} 项`;
  const out = [];
  let y;

  if (wide) {
    // 宽屏：左边命令行，右边分组名，一行放完
    y = 34;
    for (const line of promptLines(role.command, size, inner)) {
      out.push(text(pad, y, line.ps1, { size, cls: 'sf' }));
      if (line.cmd) out.push(text(Math.round(pad + textWidth(line.ps1, size)), y, line.cmd, { size, cls: 'ink' }));
    }
    const cw = Math.round(textWidth(count, 12));
    out.push(text(w - pad, y, count, { size: 12, cls: 'sf', anchor: 'end' }));
    out.push(text(w - pad - cw, y, role.title, { size: 15, weight: 700, cls: 'ink', anchor: 'end' }));
  } else {
    // 窄屏：上边分组名，下边命令行
    y = 30;
    out.push(text(pad, y, role.title, { size: 15, weight: 700, cls: 'ink' }));
    out.push(text(Math.round(pad + textWidth(role.title, 15)), y, count, { size: 12, cls: 'sf' }));
    for (const line of promptLines(role.command, size, inner)) {
      y += 16;
      out.push(text(pad, y, line.ps1, { size, cls: 'sf' }));
      if (line.cmd) out.push(text(Math.round(pad + textWidth(line.ps1, size)), y, line.cmd, { size, cls: 'ink' }));
    }
  }

  const ruleY = y + 14;
  const height = ruleY + 12;
  const rule = `<path class="l2" d="M${pad} ${ruleY}H${w - pad}" stroke-width="1" stroke-dasharray="3 6" opacity=".55"/>
<path class="pk rs" pathLength="1" d="M${pad} ${ruleY}H${w - pad}" stroke-width="1.6" stroke-linecap="round" style="animation-delay:${(index * 0.7).toFixed(2)}s"/>`;

  return svgDoc({
    w,
    h: height,
    label: `${role.title} · ${role.items.length} 项`,
    title: role.title,
    desc: role.command,
    variant,
    body: `<rect class="gp" width="${w}" height="${height}" rx="10"/>
<rect class="fr" width="${w}" height="${height}" rx="10" fill="none" stroke-width="1.5"/>
<g class="f" style="animation-delay:0.05s">
${out.join('\n')}
${rule}
</g>`,
  });
}

// ---------- 项目窄条卡 ----------
// 只放内容：不带 pawamamama@desk — ~/projects 标题栏，也不带打印机状态条。
// 内容照网站的 hunk：项目名（荧光笔）+ 语言 + 统计/印章 + 说明 + 链接行 + 手写批注。
function renderCard({ slug, p }, variant, index) {
  const wide = variant !== 'narrow';
  const w = wide ? W_WIDE : W_NARROW;
  const pad = wide ? 32 : 20;
  const inner = w - pad * 2;
  const size = wide ? 13 : 12;
  const nameSize = wide ? 20 : 16;
  const noteSize = wide ? 16 : 14;
  // 每张卡是独立文档，动画各自从头播；按序号错开，加载时能看出一张张刷出来的节奏
  const base = 0.05 + (index % 5) * 0.12;
  const block = [];
  let y = wide ? 42 : 38;

  // 荧光笔：先画在项目名下面，再由 CSS 从左往右扫开
  block.push(`<rect class="hl mk" x="${pad - 4}" y="${Math.round(y - nameSize * 0.78)}" width="${Math.round(textWidth(p.name, nameSize)) + 8}" height="${Math.round(nameSize * 1.12)}" rx="2" style="animation-delay:${(base + 0.25).toFixed(2)}s"/>`);
  block.push(text(pad, y, p.name, { size: nameSize, weight: 700, cls: 'ink' }));
  if (p.lang) block.push(text(w - pad, y, p.lang, { size: 12, cls: 'sf', anchor: 'end' }));

  // 印章歪着会压到上面的项目名，所以这一行比普通统计行多留一点
  y += wide ? 34 : 30;
  if (p.status === 'archived') {
    // 已停更：红笔印章（外层 g 负责歪 7 度，内层 g 负责盖下去的动画）
    const label = p.stat ?? '';
    const sw = Math.round(textWidth(label, 15) + 20 + [...label].length * 2);
    const scx = pad + sw / 2;
    block.push(`<g transform="rotate(-7 ${scx} ${y - 5})"><g class="st" opacity="0.88" style="animation-delay:${(base + 0.3).toFixed(2)}s"><rect class="rs" x="${pad}" y="${y - 17}" width="${sw}" height="24" rx="4" fill="none" stroke-width="2"/>${text(scx, y, label, { size: 15, cls: 'rd', font: HAND, anchor: 'middle', ls: 2 })}</g></g>`);
    y += 30;
  } else {
    block.push(text(pad, y, p.stat ?? '', { size, weight: 700, cls: 'ink' }));
    y += 20;
  }

  for (const line of wrap(p.summary, maxUnits(inner, size))) {
    block.push(text(pad, y, line, { size, cls: 'sf' }));
    y += wide ? 19 : 18;
  }

  // 链接行：太宽就折成多行，保证不越出右边界
  for (const line of joinLines(linkParts(p), ' · ', 11, inner)) {
    y += wide ? 15 : 15;
    block.push(text(pad, y, line, { size: 11, cls: 'bl' }));
  }

  // 手写批注：网站里在条目右侧，SVG 没有右侧栏，放到条目下方靠右
  if (p.note) {
    wrap(p.note, maxUnits(inner, noteSize)).forEach((line, i) => {
      y += wide ? 20 : 19;
      const nw = Math.round(textWidth(line, noteSize));
      const ax = w - pad - nw - 40;
      const parts = [];
      // 手画的弯箭头，指向左边的正文（只在第一行画）
      if (i === 0 && ax > pad) {
        parts.push(`<path class="rs" d="${ARROW}" transform="translate(${ax} ${y - 13}) scale(.8)" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
      }
      parts.push(text(w - pad, y, line, { size: noteSize, cls: 'rd', font: HAND, anchor: 'end' }));
      block.push(`<g transform="rotate(-2.5 ${w - pad} ${y})">${parts.join('')}</g>`);
    });
  }

  y += 8;
  const height = y + 16;

  return svgDoc({
    w,
    h: height,
    label: `${p.name}：${p.summary}`,
    title: p.name,
    desc: p.summary,
    variant,
    body: `${paper(w, height)}
<g class="f" style="animation-delay:${base.toFixed(2)}s">
${block.join('\n')}
</g>`,
  });
}

// ---------- README ----------
// 照抄 Nwflower 的排法：每张图一行，<p> 包住一个分组（一张小标题图 + 该组的项目卡）。
// 链接只写在 HTML 层：SVG 内部的 <a> 在 GitHub 的 <img> 上下文里点不了。
function readme(groups, projects) {
  // 整块 <a><picture>…</picture></a> 写成一行，跟已验证可点的做法保持一致：
  // 多行写法要靠 Markdown 的行内 HTML 透传，跨行时容易出意外，一行最稳
  const picture = (name, alt) => `<picture><source media="(max-width: ${NARROW_BP}px)" srcset="assets/${name}-narrow.svg"><source media="(prefers-color-scheme: dark)" srcset="assets/${name}-dark.svg"><img src="assets/${name}-light.svg" alt="${xml(alt)}" width="100%"></picture>`;
  const link = (href, inner) => `<a href="${xml(href)}">${inner}</a>`;
  const gh = (full) => `https://github.com/${full}`;

  const lines = [
    '<!-- 由 scripts/build.mjs 从 data/projects.json 生成。改数据，别改这个文件。 -->',
    '',
    '<div align="center">',
    '',
    `# ${md(LOGIN)}`,
    '',
    md(data.profile.intro),
    '',
    '</div>',
    '',
  ];

  // 贡献蛇由 .github/workflows/snake.yml 每天生成到 assets/，这里只引用不生成，也没有窄屏版
  lines.push(
    '<p>',
    '  <picture><source media="(prefers-color-scheme: dark)" srcset="assets/snake-dark.svg"><img src="assets/snake.svg" alt="pawamamama 的贡献蛇热力图" width="100%"></picture>',
    '</p>',
    '',
  );

  // 介绍图：用户独有的打印纸 + whoami + git diff，不包链接
  lines.push(
    '<p>',
    `  ${picture('hero', `${LOGIN} 的自我介绍：${data.profile.intro}`)}`,
    '</p>',
    '',
  );

  // 每个分组一个 <p>：小标题图 + 该组每个项目一张卡
  for (const role of groups) {
    lines.push('<p>');
    lines.push(`  ${picture(`label-${role.id}`, `${role.title} · ${role.items.length} 项`)}`);
    for (const item of projects.filter((it) => it.role.id === role.id)) {
      lines.push(`  ${link(gh(item.p.repo), picture(`card-${item.slug}`, `${item.p.name}：${item.p.summary}`))}`);
    }
    lines.push('</p>', '');
  }

  lines.push(
    `<p align="center">${link(data.profile.site, '个人网站')} · ${link(data.profile.github, 'GitHub')}</p>`,
    '',
    '---',
    '',
    '本页由 [`data/projects.json`](data/projects.json) 生成。改完数据运行 `node scripts/build.mjs`，GitHub 上的 Action 也会自动跑。',
    '',
  );
  return lines.join('\n');
}

// ---------- 写文件 ----------
const assetsDir = resolve(root, 'assets');
await mkdir(assetsDir, { recursive: true });

// 先清掉上一次生成的图，避免改名后残留。
// 只删 hero-*.svg / label-*.svg / card-*.svg 和旧的 terminal-*.svg；
// snake*.svg 由 snake Action 每天生成，绝不能碰
const stale = (await readdir(assetsDir)).filter((f) => /^(hero-.*|label-.*|card-.*|terminal-.*)\.svg$/.test(f));
for (const f of stale) await rm(resolve(assetsDir, f));

const groups = grouped();
const projects = projectList();
await writeFile(resolve(root, 'README.md'), readme(groups, projects), 'utf8');

const files = [];
for (const variant of ['light', 'dark', 'narrow']) files.push([`hero-${variant}.svg`, renderHero(variant)]);
groups.forEach((role, i) => {
  for (const variant of ['light', 'dark', 'narrow']) files.push([`label-${role.id}-${variant}.svg`, renderLabel(role, variant, i)]);
});
projects.forEach((item, i) => {
  for (const variant of ['light', 'dark', 'narrow']) files.push([`card-${item.slug}-${variant}.svg`, renderCard(item, variant, i)]);
});
for (const [name, svg] of files) await writeFile(resolve(assetsDir, name), svg, 'utf8');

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

console.log(`已写入 README.md 和 ${files.length} 个 SVG（1 张介绍图 + ${groups.length} 张小标题图 + ${projects.length} 张项目卡，各 × 亮/暗/窄屏）`);
