// profile-next 公共部件：尺寸、字号、配色、文本度量、纸形、SVG 外壳。纯函数，不读写文件。
// 画布 880 宽；小票本体 480 宽居中（x=200–680），两侧透明，透出 GitHub 页面底色。

export const W = 880;
export const PX = 200;            // 小票左沿
export const PW = 480;            // 小票宽
export const CX = PX + PW / 2;    // 中线 440
export const M = 28;              // 小票内边距
export const X0 = PX + M;         // 内容左沿 228
export const X1 = PX + PW - M;    // 内容右沿 652
export const INNER = X1 - X0;     // 内容宽 424
export const LH = 22;             // 正文行高
export const ROW = 28;            // 明细行高
// 画布字号。GitHub 常见栏宽 727 时缩放 0.826：正文 14 → 显示 11.6px（目标 ≥ 11）
export const SIZES = {
  shop: 14, name: 40, intro: 14, meta: 14, kicker: 14,
  hero: 112, label: 16, story: 14,
  card: 20, body: 14, note: 17, row: 14,
};

export const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
export const SANS = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Microsoft YaHei", "PingFang SC", monospace';
// 手写批注用系统楷体，访客机器上效果会不同（已知限制）
export const HAND = '"Kaiti SC", KaiTi, STKaiti, serif';

// 高对比：亮色白纸黑字红章；暗色近黑底亮黄章（不用橄榄色）。
// mr = 套色错位那一版；mark / markInk = 荧光笔底色和压在上面的字色
export const themes = {
  light: {
    paper: '#FFFFFF', ink: '#111111', soft: '#5C6066', rule: '#B8BCC2', stamp: '#D7262F',
    mr: '#2A4FBF', mrOp: 0.45, shadowOp: 0, mark: '#FFE94A', markInk: '#111111', note: '#D7262F',
  },
  dark: {
    paper: '#16181C', ink: '#EDEBE3', soft: '#9DA3A8', rule: '#3A3F46', stamp: '#FFD84A',
    mr: '#FF5A6A', mrOp: 0.55, shadowOp: 0.55, mark: '#FFD84A', markInk: '#16181C', note: '#FF7A85',
  },
};

export const r2 = (n) => Math.round(n * 100) / 100;
export const xml = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

// ---------- 文本度量与折行：中文和 ★ 按 1em，西文按 0.6em ----------
const CJK = /[⺀-鿿豈-﫿＀-￯]/;
export const textWidth = (s, size) => [...String(s)].reduce((n, c) => n + (CJK.test(c) || c === '★' ? size : size * 0.6), 0);

// 按词折行：西文单词整体不拆；中文优先在标点或空格后断（最多回退 8 个记号，且前半行不短于 60%），
// 找不到断点才逐字断。行首不放收尾标点，行尾不放开括号
const NO_START = '，。；：、！？）」』”’》…';
const NO_END = '（「『“‘《';
const BREAK_AFTER = /^[，。；：、！？）」』\s]$/u;
function cutAt(line, maxPx, size) {
  for (let k = line.length - 1; k >= Math.max(1, line.length - 8); k--) {
    if (BREAK_AFTER.test(line[k]) && textWidth(line.slice(0, k + 1).join(''), size) >= maxPx * 0.6) return k + 1;
  }
  let cut = line.length;
  while (cut > 1 && NO_END.includes(line[cut - 1])) cut--;
  return cut;
}
export function wrap(s, maxPx, size) {
  // 数字和紧跟的量词绑成一个记号（「3 个」「+460 个」不拆开）
  const toks = String(s).match(/[A-Za-z0-9_.+\-]+(?:\s?[个项次张条处位行组件年月日天倍])?|\s|./gu) ?? [];
  const out = [];
  let line = [];
  for (const tok of toks) {
    if (line.length && !NO_START.includes(tok) && textWidth([...line, tok].join(''), size) > maxPx) {
      const cut = cutAt(line, maxPx, size);
      out.push(line.slice(0, cut).join('').trimEnd());
      line = line.slice(cut);
      while (line.length && !line[0].trim()) line.shift();
      if (!tok.trim() && !line.length) continue;
    }
    line.push(tok);
  }
  if (line.join('').trim()) out.push(line.join('').trimEnd());
  return out;
}
// 平衡折行：行数不变，逐步收窄栏宽，避免最后一行只剩几个字
export function wrapBalanced(s, maxPx, size) {
  const base = wrap(s, maxPx, size);
  if (base.length < 2) return base;
  let best = base;
  for (let w = maxPx; w > maxPx * 0.5; w -= size / 2) {
    const t = wrap(s, w, size);
    if (t.length !== base.length) break;
    best = t;
  }
  return best;
}

// ---------- 画图小工具（颜色全走 CSS 类，类名一律 p- 开头） ----------
export const text = (x, y, s, { size, cls = 'p-ink', weight = 400, anchor = 'middle', font = SANS, ls, extra = '' } = {}) =>
  `<text class="${cls}" x="${r2(x)}" y="${r2(y)}" font-family='${font}' font-size="${size}" font-weight="${weight}" text-anchor="${anchor}"${ls != null ? ` letter-spacing="${ls}"` : ''}${extra ? ` ${extra}` : ''}>${xml(s)}</text>`;

// 五角星路径（不用 ★ 字形：字形宽度随字体变）
export function starPath(cx, cy, r) {
  const pts = [];
  for (let k = 0; k < 10; k++) {
    const a = ((-90 + 36 * k) * Math.PI) / 180;
    const rr = k % 2 ? r * 0.382 : r;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(2)} ${(cy + Math.sin(a) * rr).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}

// 星标：拿不到星数、或 0 星，都不画；其余画实心星 + 数字，右对齐到 xr
export function starWidth(stars, size) {
  if (!stars) return 0;
  return textWidth(String(stars), size) + 3 + size * 0.84;
}
export function starTag(xr, y, stars, { size = SIZES.body, cls = 'p-sf' } = {}) {
  if (!stars) return '';
  const r = size * 0.42;
  const cy = y - size * 0.36;
  const nw = textWidth(String(stars), size);
  return `<path class="${cls}" d="${starPath(xr - nw - 3 - r, cy, r)}"/>${text(xr, y, String(stars), { size, cls, anchor: 'end', font: MONO })}`;
}

export const rule = (y, { dashed = true, cls = 'p-ru', w = 1.5 } = {}) =>
  `<line class="${cls}" x1="${X0}" x2="${X1}" y1="${y}" y2="${y}" stroke-width="${w}"${dashed ? ' stroke-dasharray="4 4"' : ''}/>`;
// 引导点：名字和右栏之间的一串圆点
export const dots = (x1, x2, y) =>
  `<line class="p-ss" x1="${r2(x1)}" x2="${r2(x2)}" y1="${y}" y2="${y}" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="0.01 6" opacity=".8"/>`;

// ---------- 纸形 ----------
// top / bottom：这张图是不是整张纸的第一张 / 最后一张，是就画锯齿撕口（齿距 12、齿高 6）。
// 中间的图是满高矩形，上下贴边，拼起来才没有缝。dx / dt / db 给投影用。
export function paperPath(h, { top = false, bottom = false, dx = 0, dt = 0, db = 0 } = {}) {
  const L = PX + dx;
  const R = PX + PW + dx;
  let d = `M${L} ${top ? 8 + dt : 0}`;
  if (top) for (let x = L; x < R; x += 12) d += ` L${x + 6} ${2 + dt} L${x + 12} ${8 + dt}`;
  else d += ` L${R} 0`;
  if (bottom) {
    d += ` L${R} ${h - 8 + db}`;
    for (let x = R; x > L; x -= 12) d += ` L${x - 6} ${h - 2 + db} L${x - 12} ${h - 8 + db}`;
  } else d += ` L${R} ${h} L${L} ${h}`;
  return `${d} Z`;
}

export const css = (t) => [
  `.p-pp{fill:${t.paper}}`, `.p-sh{fill:#000;opacity:${t.shadowOp}}`,
  `.p-ink{fill:${t.ink}}`, `.p-sf{fill:${t.soft}}`, `.p-ss{stroke:${t.soft}}`, `.p-ru{stroke:${t.rule}}`,
  `.p-st{fill:${t.stamp}}`, `.p-sts{stroke:${t.stamp}}`,
  `.p-mr{fill:${t.mr}}`, `.p-mrs{stroke:${t.mr}}`, `.p-mrg{opacity:${t.mrOp}}`,
  `.p-mk{fill:${t.mark}}`, `.p-mki{fill:${t.markInk}}`, `.p-nt{fill:${t.note}}`, `.p-nts{stroke:${t.note}}`,
].join('');

// SVG 外壳：投影（只有暗色可见）+ 纸 + 内容
export function doc({ h, body, defs = '', label, variant, top = false, bottom = false }) {
  const shadow = paperPath(h, { top, bottom, dx: 3, dt: top ? 3 : 0, db: bottom ? 2 : 0 });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="${xml(label)}">`,
    `<style>${css(themes[variant])}</style>`,
    defs ? `<defs>${typeof defs === 'function' ? defs(variant) : defs}</defs>` : null,
    `<path class="p-sh" d="${shadow}"/>`,
    `<path class="p-pp" d="${paperPath(h, { top, bottom })}"/>`,
    body,
    '</svg>',
  ].filter((s) => s != null).join('\n') + '\n';
}
