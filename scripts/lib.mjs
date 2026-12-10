// 个人页 SVG 的共用工具。只读 data/projects.json 和 assets/snake*.svg，不写任何东西。
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(here, '..');
export const data = JSON.parse(readFileSync(resolve(ROOT, 'data/projects.json'), 'utf8'));
export const LOGIN = data.profile.login;

// ---------- 尺寸与字体 ----------
export const W = 880;            // 卡片宽度
export const PAD = 32;           // 左右页边距
export const INNER = W - PAD * 2; // 正文可用宽度 816
export const LH = 28;            // 打印纸行高
// GitHub 把 SVG 当 <img> 渲染，外部字体不加载，只能用系统字体栈
export const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
// 手写批注用系统楷体栈，访客机器上效果会不同（已知限制）
export const HAND = 'Kaiti SC, KaiTi, STKaiti, serif';

// ---------- 配色（网站原色，不新增颜色） ----------
export const themes = {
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

export const xml = (s) => String(s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;');

// ---------- 文本度量与折行 ----------
// 量宽度：中文 1em、西文 0.6em。折行和量宽度用同一套数，折出来的行才不会超栏。
export const CJK = /[⺀-鿿豈-﫿＀-￯]/;
export const textWidth = (s, size) => [...String(s)].reduce((n, c) => n + (CJK.test(c) ? size : size * 0.6), 0);

// 行首不放收尾标点
const NO_LINE_START = new Set([...'，。；：、！？」）》']);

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

// 按实际像素宽度折行：保证折出来的每一行都不超过 maxPx
export function wrapWidth(text, maxPx, size) {
  const lines = [];
  let line = '';
  let used = 0;
  for (const tok of tokens(text)) {
    const w = textWidth(tok, size);
    if (line && used + w > maxPx && !NO_LINE_START.has(tok)) {
      lines.push(line.trimEnd());
      line = tok === ' ' ? '' : tok;
      used = tok === ' ' ? 0 : w;
      continue;
    }
    line += tok;
    used += w;
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

// ---------- 数据 ----------
export function grouped() {
  return data.roles
    .map((role) => ({ ...role, items: data.projects.filter((p) => p.role === role.id) }))
    .filter((role) => role.items.length > 0);
}

// 项目名 → 安全的文件名片段：只保留字母数字和连字符，统一小写
export function slug(name) {
  const s = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'project';
}

// 分组内排序：星数多的在前；星数相同的（主要是 0 星）按最近推送时间，新的在前。
// info: { 'owner/repo'（小写）: { stars, pushedAt } }。取不到的字段不参与比较，
// 排序是稳定的，所以信息全缺时保持数据里的原顺序。
export function rankItems(items, info = {}) {
  const of = (p) => info[p.repo.toLowerCase()] ?? {};
  return [...items].sort((a, b) => {
    const A = of(a);
    const B = of(b);
    const byStars = (B.stars ?? 0) - (A.stars ?? 0);
    if (byStars) return byStars;
    return String(B.pushedAt ?? '').localeCompare(String(A.pushedAt ?? ''));
  });
}

// 按分组顺序摊平所有项目，撞名的补序号。返回 [{ slug, p, role, index }]
// groups 传进来就用传进来的顺序（build.mjs 排好序再传），不传就按数据原顺序。
export function projectList(groups = grouped()) {
  const used = new Set();
  const list = [];
  let index = 0;
  for (const role of groups) {
    for (const p of role.items) {
      const base = slug(p.name);
      let s = base;
      let n = 2;
      while (used.has(s)) s = `${base}-${n++}`;
      used.add(s);
      list.push({ slug: s, p, role, index: index++ });
    }
  }
  return list;
}

export const PS1 = `${LOGIN}@desk:~$ `;

// ---------- 贡献蛇（只读 assets/snake*.svg，内容原样内联） ----------
// GitHub 把 SVG 当 <img> 渲染，不加载外部资源，所以只能内联。
// 类名 .c/.u/.s 和关键帧 c0…/u0…/s0… 是蛇图自己的，卡片新增的类和 id 都要避开这些前缀。
const snakeCache = {};
export function snake(themeName, width = INNER) {
  if (!snakeCache[themeName]) {
    const file = themeName === 'dark' ? 'snake-dark.svg' : 'snake.svg';
    const raw = readFileSync(resolve(ROOT, 'assets', file), 'utf8');
    const open = raw.match(/<svg\b[^>]*>/);
    const vb = open[0].match(/viewBox="([^"]+)"/)[1];
    const inner = raw.slice(open.index + open[0].length, raw.lastIndexOf('</svg>'));
    const [, , vw, vh] = vb.trim().split(/[\s,]+/).map(Number);
    snakeCache[themeName] = { viewBox: vb, inner, ratio: vh / vw };
  }
  const s = snakeCache[themeName];
  const heightOf = (w) => Number((w * s.ratio).toFixed(2));
  return {
    viewBox: s.viewBox,
    inner: s.inner,
    width,
    height: heightOf(width),
    // 嵌进当前 SVG：带蛇图自己的 viewBox，缩放和动画跟单独引用一样
    svg: (x, y, w = width) => `<svg x="${x}" y="${y}" width="${w}" height="${heightOf(w)}" viewBox="${s.viewBox}">${s.inner}</svg>`,
  };
}

// ---------- 画图小工具 ----------
// 文字：颜色走 CSS 类（见 parts.mjs 的 baseCss），不用内联 fill
export function text(x, y, s, o = {}) {
  const { size = 13, cls = 'ink', weight = 400, anchor = 'start', font = MONO, ls = null, extra = '' } = o;
  const spacing = ls == null ? '' : ` letter-spacing="${ls}"`;
  return `<text class="${cls}" x="${x}" y="${y}" font-family="${font}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}"${spacing}${extra ? ` ${extra}` : ''}>${xml(s)}</text>`;
}

// 条码：n 根竖条，宽度按固定序列变化（不依赖 Math.random，保证两次生成完全一致）
export function barcode(x, y, h, n = 11, { unit = 3, gap = 2, cls = 'ink' } = {}) {
  const widths = [2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 2, 3, 1, 2];
  let out = '';
  let cx = x;
  for (let i = 0; i < n; i++) {
    const w = widths[i % widths.length] * unit;
    out += `<rect class="${cls}" x="${cx}" y="${y}" width="${w}" height="${h}"/>`;
    cx += w + gap;
  }
  return out;
}

// 手画的弯箭头（网站 main.js 里那条 path），指向左边正文
export const ARROW = 'M44 12 C 32 2, 18 2, 4 9 M4 9 L 11 3 M4 9 L 12 13';
