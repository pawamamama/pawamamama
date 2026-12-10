// 海报方案粗模的绘制部件：全部是纯函数，不读文件、不写文件。
// 版式数字来自 SPEC.md 第三、五节。每张 SVG 自带纸色背景、左右边框和打印头遮罩，
// 36 张按 README 里的顺序 float 堆叠后看起来是一整张纸。
import * as L from './lib.mjs';

const { W, PAD, INNER, LH, HAND, themes } = L;

// ---------- 项目卡三栏（SPEC 第三节） ----------
export const NUM_X = 32;      // 编号栏左沿
export const MARGIN_X = 72;   // 编号栏右边的红页边线
export const MAIN_X = 80;     // 主栏左沿
export const MAIN_W = 520;    // 主栏宽，右沿 600
export const COL_X = 608;     // 事实栏红色栏线
export const FACT_X = 616;    // 事实栏标签左沿
// 事实栏值左沿。标签（9px 等宽 + 1.2 字距）实际占到 x≈649，值从 652 起才不会贴上标签
export const FACT_VX = 652;
export const RIGHT = 848;     // 右页边
export const ROW2 = 18;       // STATE / 说明第 1 行，相对名称基线
export const ROW3 = 42;       // NOTE / 说明第 2 行，相对名称基线
export const SUM_SIZE = 12.5;
export const SUM_LH = ROW3 - ROW2; // 24：说明和事实栏共用三条基线
export const NOTE_SIZE = 15;
export const NAME_LEAD = 22;  // 每组第一个项目的名称字号
export const NAME_BODY = 19;
export const TOP = 22;        // 卡顶到名称基线
export const BOTTOM = 24;     // 最后一行基线到卡底
export const GROUP_H = LH;
export const POSTER_H = 640;
export const STUB_H = 140;
// 存根上印的日期：取星数缓存里最新的 updatedAt（只在星数变化时变），
// 不用「今天」——否则每天的定时任务都会因为日期变了产生一次空提交
export const EDITION_DATE = '2026-12-09';

// ---------- 时间轴 ----------
// 打印头按整张纸匀速往下扫（px/秒），不是每张图固定时长：
// 分组条 28px 一扫就过，项目卡 107px 慢一点，存根 140px 最慢——和真打印机一样。
// 上一张的头走出卡底（被视口裁掉）的同一刻，下一张的头从卡顶进来，交界处没有停顿。
export const HEAD_SPEED = 240;  // px/秒
export const FIRST_CARD = 0.5;  // 第 1 条分组条的打印头进纸的时刻
export const BURST = 100;       // 星数 ≥ 100 的项目做「套色错位 + 数字滚一次 + 红笔圈」
export const sweepOf = (h) => h / HEAD_SPEED; // 一张高 h 的图，打印头扫完要几秒
// 打印头扫到纸面 y 处的时刻。海报（0…POSTER_H）0 秒起完整可见，不参与打印。
export const headAt = (y) => FIRST_CARD + (y - POSTER_H) / HEAD_SPEED;

// 打印演出：遮罩白块静态盖满（内容全显示），动画把它先抬到图顶上方再往下揭开，
// 打印头同时从图顶走到图底。分组条、项目卡、存根共用这一套，节奏才一致。
// 不跑动画的环境（减少动态效果、导出 PDF、静态预览）直接看到成品，不是白纸。
function printCss(h, delay, sweep) {
  return [
    `.p-rv{animation:p-rv ${sweep.toFixed(3)}s linear ${delay.toFixed(3)}s both}`,
    `.p-hd{animation:p-hd ${sweep.toFixed(3)}s linear ${delay.toFixed(3)}s both}`,
    // 白块从图顶上方 -(h+2) 移到 0：起点时整张图被遮住，终点时全部露出
    `@keyframes p-rv{from{transform:translateY(${-(h + 2)}px)}to{transform:translateY(0)}}`,
    // 终点是 h+4：打印头连针点（半径 2.2）整个走出图底被视口裁掉，不在底边留一排墨点
    `@keyframes p-hd{0%{transform:translateY(0);opacity:0}1%{transform:translateY(${(h * 0.01).toFixed(2)}px);opacity:1}100%{transform:translateY(${h + 4}px);opacity:1}}`,
  ].join('');
}
function printDefs(h) {
  return `<defs><mask id="p-m" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${h}"><rect width="${W}" height="${h}" fill="#000"/><rect class="p-rv" x="0" y="0" width="${W}" height="${h + 2}" fill="#fff"/></mask></defs>`;
}

// ---------- 关系推导（不改 projects.json） ----------
export function relation(p) {
  if (p.role === 'learning') return '学习';
  const own = p.repo.startsWith(`${L.LOGIN}/`);
  if (own && p.upstream) return '上游重写';
  if (own) return '自建';
  return '参与';
}

// ---------- 点阵星 ----------
// 规则网格和三角点阵在五角星里都凑不出 13 / 9 个点（实测），所以按行手工排点。
// 坐标以外接圆半径 1 为单位，y 向下为正；顺序就是打印顺序（从上到下、每行从左到右）。
const STAR = [];
for (let k = 0; k < 5; k++) {
  for (const [deg, r] of [[-90 + 72 * k, 1], [-90 + 36 + 72 * k, 0.382]]) {
    const a = (deg * Math.PI) / 180;
    STAR.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
}
// 三档点阵都按星形实际轮廓排过：实测 0 个点越界，最小点间隙 0.5–0.9px
export const DOTS = {
  19: [[0, -0.72], [-0.16, -0.46], [0.16, -0.46],
    [-0.66, -0.2], [-0.44, -0.2], [-0.22, -0.2], [0, -0.2], [0.22, -0.2], [0.44, -0.2], [0.66, -0.2],
    [-0.33, 0.06], [-0.11, 0.06], [0.11, 0.06], [0.33, 0.06],
    [-0.3, 0.3], [0, 0.3], [0.3, 0.3],
    [-0.368, 0.55], [0.368, 0.55]],
  13: [[0, -0.66],
    [-0.72, -0.28], [-0.36, -0.28], [0, -0.28], [0.36, -0.28], [0.72, -0.28],
    [-0.4, 0.02], [0, 0.02], [0.4, 0.02],
    [-0.32, 0.32], [0.32, 0.32],
    [-0.43, 0.62], [0.43, 0.62]],
  9: [[0, -0.66],
    [-0.6, -0.28], [0, -0.28], [0.6, -0.28],
    [0, 0.04],
    [-0.3, 0.34], [0.3, 0.34],
    [-0.44, 0.64], [0.44, 0.64]],
};
// size 是星形外接尺寸（SPEC 第四节：26 / 18 / 12 / 10px），num 是旁边数字的字号，
// ur 是圆点半径（以外接圆半径为 1）
const TIERS = [
  { min: BURST, dots: DOTS[19], size: 26, num: 26, cls: 'p-ink', ur: 0.09 },
  { min: 10, dots: DOTS[13], size: 18, num: 18, cls: 'p-ink', ur: 0.1 },
  { min: 1, dots: DOTS[9], size: 12, num: 12, cls: 'p-sf', ur: 0.11 },
  { min: 0, dots: null, size: 10, num: 10, cls: 'p-sf', ur: 0 }, // 0 星：空心星
];
const tierOf = (count) => TIERS.find((t) => count >= t.min);

function insideStar(x, y) {
  let c = false;
  for (let i = 0, j = STAR.length - 1; i < STAR.length; j = i++) {
    const [xi, yi] = STAR[i];
    const [xj, yj] = STAR[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// 自检：手工排的点有没有跑到星形外面
export function dotsOutsideStar() {
  const bad = [];
  for (const [n, dots] of Object.entries(DOTS)) {
    for (const [x, y] of dots) if (!insideStar(x, y)) bad.push(`${n} 点 (${x}, ${y})`);
  }
  return bad;
}
function starPath(cx, cy, r) {
  return `M${STAR.map(([x, y]) => `${(cx + x * r).toFixed(2)} ${(cy + y * r).toFixed(2)}`).join('L')}Z`;
}
// 红笔圈：不闭合的椭圆，半径带一点起伏，像手画的
function scribble(cx, cy, rx, ry) {
  const pts = [];
  for (let d = 0; d <= 372; d += 9) {
    const a = ((-205 + d) * Math.PI) / 180;
    const k = 1 + 0.035 * Math.sin(3 * a + 1) + 0.02 * Math.sin(5 * a);
    pts.push(`${(cx + Math.cos(a) * rx * k).toFixed(2)} ${(cy + Math.sin(a) * ry * k).toFixed(2)}`);
  }
  return `M${pts.join('L')}`;
}

// REL 行右端的星标：点阵星 + 数字，数字右对齐到 848。返回 svg 和整块的左沿。
function starBlock({ count, own, y, delay }) {
  const tier = tierOf(count);
  const R = tier.size / 2;
  const numW = L.textWidth(String(count), tier.num);
  const cx = RIGHT - numW - 5 - R;
  const cy = y - R;
  const parts = [];
  const circles = (cls, animated) => tier.dots.map(([dx, dy], i) => {
    const at = animated ? ` style="animation-delay:${(delay + i * 0.03).toFixed(3)}s"` : '';
    return `<circle class="${cls}${animated ? ' p-dot' : ''}" cx="${(cx + dx * R).toFixed(2)}" cy="${(cy + dy * R).toFixed(2)}" r="${(tier.ur * R).toFixed(2)}"${at}/>`;
  }).join('');
  const burst = count >= BURST;
  if (!tier.dots) {
    parts.push(`<path class="p-ss" d="${starPath(cx, cy, R)}" fill="none" stroke-width="1"/>`);
  } else if (burst) {
    // 套色错位：红、蓝两版各偏 2px，往中间归位的同时淡出，黑版最后落下
    const d = delay.toFixed(3);
    parts.push(`<g class="p-bz-r" style="animation-delay:${d}s">${circles('p-rd', false)}</g>`);
    parts.push(`<g class="p-bz-b" style="animation-delay:${d}s">${circles('p-bl', false)}</g>`);
    parts.push(`<g class="p-bz-k" style="animation-delay:${d}s">${circles('p-ink', false)}</g>`);
  } else {
    parts.push(circles(tier.cls, true));
  }
  parts.push(L.text(RIGHT, y, String(count), {
    size: tier.num,
    weight: 700,
    cls: burst ? `${tier.cls} p-roll` : tier.cls,
    anchor: 'end',
    extra: burst ? `style="animation-delay:${(delay + 0.15).toFixed(3)}s"` : '',
  }));
  if (burst) {
    parts.push(`<path class="p-rs p-draw" pathLength="100" d="${scribble(RIGHT - numW / 2, y - tier.num * 0.34, numW / 2 + 4, tier.num * 0.58)}" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="animation-delay:${(delay + 0.7).toFixed(3)}s"/>`);
  }
  let left = cx - R;
  if (!own) {
    // 别人的项目：数字前面标「上游」，说明这不是我的星
    const px = cx - R - 5;
    parts.push(L.text(px, y, '上游', { size: 11.5, cls: 'p-sf', anchor: 'end' }));
    left = px - L.textWidth('上游', 11.5);
  }
  return { svg: parts.join(''), left };
}

// ---------- 公共样式 ----------
// 类名一律 p- 开头，避开蛇图自己的 .c / .u / .s 和 c0… / u0… / s0…
export function baseCss(t) {
  return [
    `.p-bg{fill:${t.bg}}`, `.p-gp{fill:${t.bar}}`, `.p-fr{stroke:${t.frame}}`,
    `.p-ink{fill:${t.ink}}`, `.p-sf{fill:${t.soft}}`, `.p-ss{stroke:${t.soft}}`,
    `.p-rd{fill:${t.red}}`, `.p-rs{stroke:${t.red}}`, `.p-bl{fill:${t.blue}}`,
    `.p-ln{stroke:${t.line}}`, `.p-bf{fill:${t.frame}}`, `.p-bt{fill:${t.bg}}`,
    `.p-mk{fill:${t.mark};opacity:${t.markOpacity}}`,
    `.p-hl{stroke:${t.mark};opacity:${t.markOpacity}}`,
    `.p-stub{fill:${t.mark};opacity:${t.markOpacity / 2}}`,
    '.p-cur{animation:p-blink 1.2s step-end infinite}',
    '.p-f{animation:p-fade .3s ease both}',
    // 描边：静态默认画完，动画负责「先藏再画出来」。不跑动画的环境直接看到成品
    '.p-draw{stroke-dasharray:100;animation:p-draw .35s ease both}',
    // 打印头：静态默认不显示，动画跑起来才出现
    '.p-hd{opacity:0}',
    '.p-dot{transform-box:fill-box;transform-origin:50% 50%;animation:p-dot .3s ease both}',
    '.p-roll{animation:p-roll .6s ease both}',
    '.p-bz-r{opacity:0;animation:p-bzr .5s ease-out forwards}',
    '.p-bz-b{opacity:0;animation:p-bzb .5s ease-out forwards}',
    // both：延迟期间（打印头还没扫到）黑星不可见，红蓝两版错位出现后才归位成黑星
    '.p-bz-k{animation:p-bzk .5s ease-out both}',
    '@keyframes p-blink{0%{opacity:1}50%{opacity:0}}',
    '@keyframes p-fade{from{opacity:0}to{opacity:1}}',
    '@keyframes p-draw{from{stroke-dashoffset:100}to{stroke-dashoffset:0}}',
    '@keyframes p-dot{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:scale(1)}}',
    '@keyframes p-roll{0%{transform:translateY(8px);opacity:0}60%{transform:translateY(-1px);opacity:1}100%{transform:translateY(0);opacity:1}}',
    '@keyframes p-bzr{from{transform:translate(-2px,1px);opacity:1}to{transform:translate(0,0);opacity:0}}',
    '@keyframes p-bzb{from{transform:translate(2px,-1px);opacity:1}to{transform:translate(0,0);opacity:0}}',
    '@keyframes p-bzk{from{opacity:0}60%{opacity:0}to{opacity:1}}',
    // 兜底：系统开了「减少动态效果」时全部停掉。实测这个媒体查询在 <img> 里的 SVG 不生效，
    // 所以它只是加分项；真正保证「不跑动画也是成品」的是上面几条静态默认值
    '@media (prefers-reduced-motion:reduce){.p-cur,.p-f,.p-draw,.p-dot,.p-roll,.p-bz-r,.p-bz-b,.p-bz-k,.p-rv,.p-hd{animation:none !important}}',
  ].join('');
}

export function doc({ h, css = '', body, label, title, desc, variant }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="${L.xml(label)}">
<title>${L.xml(title)}</title>
<desc>${L.xml(desc)}</desc>
<style>${baseCss(themes[variant])}${css}</style>
${body}
</svg>
`;
}

// 左侧走纸孔带。phase 是这张图在整张纸里的起始 y，图案按它对齐，36 张拼起来孔距才连续。
export function perfStrip(h, phase) {
  const step = 20;
  return `<defs><pattern id="card-perf" width="16" height="${step}" patternUnits="userSpaceOnUse" x="4" y="${-(phase % step)}"><circle cx="8" cy="${step / 2}" r="3" fill="none" stroke-width="1.4" class="p-ln"/></pattern></defs>`
    + `<rect x="4" y="0" width="16" height="${h}" fill="url(#card-perf)"/>`;
}

// 左右边框每张都画，上下边框只在整张纸的最上、最下画一次
export function frame(h, { top = false, bottom = false } = {}) {
  const parts = [
    `<line class="p-fr" x1="0.5" x2="0.5" y1="0" y2="${h}" stroke-width="1"/>`,
    `<line class="p-fr" x1="${W - 0.5}" x2="${W - 0.5}" y1="0" y2="${h}" stroke-width="1"/>`,
  ];
  if (top) parts.push(`<line class="p-fr" x1="0" x2="${W}" y1="0.5" y2="0.5" stroke-width="1"/>`);
  if (bottom) parts.push(`<line class="p-fr" x1="0" x2="${W}" y1="${h - 0.5}" y2="${h - 0.5}" stroke-width="1"/>`);
  return parts.join('');
}

// 打印头：2px 墨线 + 5 个墨色针点。开始前隐藏（延迟期间不显示），走到卡底被视口裁掉。
export function headSvg(delay) {
  const needles = [1, 2, 3, 4, 5].map((i) => `<circle class="p-ink" cx="${Math.round(PAD + (INNER * i) / 6)}" cy="1" r="2.2"/>`).join('');
  return `<g class="p-hd" style="animation-delay:${delay.toFixed(3)}s"><rect class="p-ink" x="${PAD}" y="0" width="${INNER}" height="2" opacity=".55"/>${needles}</g>`;
}

const prompt = (x, y, cmd, size = 13) => L.text(x, y, L.PS1, { size, cls: 'p-sf' })
  + L.text(Math.round(x + L.textWidth(L.PS1, size)), y, cmd, { size, cls: 'p-ink' });

// ---------- 项目卡 ----------
export function itemCard({ p, index, lead, variant, phase, count }) {
  const own = p.repo.startsWith(`${L.LOGIN}/`);
  const archived = p.status === 'archived';
  const num = String(index + 1).padStart(2, '0');
  const nameSize = lead ? NAME_LEAD : NAME_BODY;
  const r1 = TOP + nameSize; // 名称、REL 共享的基线
  const r2 = r1 + ROW2;      // 说明第 1 行、STATE
  const r3 = r1 + ROW3;      // 说明第 2 行、NOTE
  const sumLines = L.wrapWidth(p.summary, MAIN_W - 4, SUM_SIZE);
  const h = Math.ceil(Math.max(r2 + (sumLines.length - 1) * SUM_LH, r3) + BOTTOM);
  const delay = headAt(phase);            // 打印头从这张图顶进纸的时刻
  const at = (y) => delay + sweepOf(y);  // 打印头扫到图内 y 处的时刻（匀速）
  const g = [];

  // 编号栏：自己的项目用蓝墨
  g.push(L.text(NUM_X, r1, num, { size: 13, weight: 700, cls: own ? 'p-bl' : 'p-sf' }));

  // 主栏：荧光笔 + 名称 + 说明
  const nw = L.textWidth(p.name, nameSize);
  g.push(`<path class="p-hl p-draw" pathLength="100" d="M${MAIN_X - 3} ${r1 - Math.round(nameSize * 0.32)}H${Math.round(MAIN_X + nw + 3)}" fill="none" stroke-width="${Math.round(nameSize * 1.16)}" style="animation-delay:${(at(r1) + 0.1).toFixed(3)}s"/>`);
  g.push(L.text(MAIN_X, r1, p.name, { size: nameSize, weight: 700, cls: 'p-ink' }));
  if (archived) {
    g.push(`<path class="p-rs p-draw" pathLength="100" d="M${MAIN_X - 5} ${r1 - Math.round(nameSize * 0.3)}H${Math.round(MAIN_X + nw + 5)}" fill="none" stroke-width="2" stroke-linecap="round" style="animation-delay:${(at(r1) + 0.16).toFixed(3)}s"/>`);
  }
  sumLines.forEach((line, i) => g.push(L.text(MAIN_X, r2 + i * SUM_LH, line, { size: SUM_SIZE, cls: 'p-sf' })));

  // 事实栏：REL / STATE / NOTE
  const tag = (y, s) => L.text(FACT_X, y, s, { size: 9, cls: 'p-rd', ls: 1.2 });
  g.push(tag(r1, 'REL'), tag(r2, 'STATE'), tag(r3, 'NOTE'));

  const sb = count == null ? null : starBlock({ count, own, y: r1, delay: at(r1) });
  const rel = relation(p);
  let relValue = p.lang ? `${rel} · ${p.lang}` : rel;
  // 星标块太宽时（只有 812 那一行）REL 行去掉语言，给「上游 ★ 812」让位
  let relDroppedLang = false;
  if (sb && sb.left - (FACT_VX + L.textWidth(relValue, 11.5)) < 10 && p.lang) {
    relValue = rel;
    relDroppedLang = true;
  }
  g.push(L.text(FACT_VX, r1, relValue, { size: 11.5, cls: 'p-ink' }));
  if (sb) g.push(sb.svg);

  if (archived) {
    // 已停更：STATE 值改成墨底反白标签（方角，不旋转，不做动画）
    const s = p.stat ?? '';
    g.push(`<rect class="p-ink" x="${FACT_VX}" y="${r2 - 10}" width="${Math.round(L.textWidth(s, 9)) + 10}" height="14"/>`
      + L.text(FACT_VX + 5, r2, s, { size: 9, cls: 'p-bt' }));
  } else {
    g.push(L.text(FACT_VX, r2, p.stat ?? '', { size: 11, cls: 'p-ink' }));
  }

  let noteW = 0;
  if (p.note) {
    noteW = L.textWidth(p.note, NOTE_SIZE);
    const parts = [];
    // 箭头放在 STATE 和 NOTE 之间的空带里，指向左边主栏；不压标签
    parts.push(`<path class="p-rs p-draw" pathLength="100" d="${L.ARROW}" transform="translate(${COL_X + 1} ${r3 - 22}) scale(.8)" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="animation-delay:${(at(r3) + 0.16).toFixed(3)}s"/>`);
    // 批注比事实晚 0.14s：先印事实，后写人话
    parts.push(`<g class="p-f" style="animation-delay:${(at(r3) + 0.14).toFixed(3)}s">${L.text(FACT_VX, r3, p.note, { size: NOTE_SIZE, cls: 'p-rd', font: HAND })}</g>`);
    g.push(`<g transform="rotate(-2.4 ${FACT_VX} ${r3})">${parts.join('')}</g>`);
  } else {
    // 没批注：保留标签 + 一条完整字段线，不写「暂无」
    g.push(`<line class="p-ln" x1="${FACT_VX}" x2="${RIGHT}" y1="${r3 + 3}" y2="${r3 + 3}" stroke-width="1" stroke-dasharray="3 4" opacity=".55"/>`);
  }

  // 预印的表单线：红页边线、红栏线、行底线。不进遮罩，纸一出来就在
  const rule = (x) => `<line class="p-rs" x1="${x}" x2="${x}" y1="2" y2="${h - 2}" stroke-width="1" opacity=".12"/>`;
  const pre = rule(MARGIN_X) + rule(COL_X)
    + `<line class="p-ln" x1="${PAD}" x2="${RIGHT}" y1="${h - 0.5}" y2="${h - 0.5}" stroke-width="1" opacity=".6"/>`;

  const content = archived ? `<g opacity="${variant === 'dark' ? 0.65 : 0.55}">${g.join('')}</g>` : g.join('');
  const body = [
    printDefs(h),
    `<rect class="p-bg" width="${W}" height="${h}"/>`,
    pre,
    `<g mask="url(#p-m)">${content}</g>`,
    headSvg(delay),
    frame(h),
    perfStrip(h, phase),
  ].join('\n');

  return {
    h,
    css: printCss(h, delay, sweepOf(h)),
    body,
    label: `${num} ${p.name}：${p.summary}`,
    title: `${num} ${p.name}`,
    desc: p.summary,
    chk: {
      sumLines: sumLines.length,
      relRight: FACT_VX + L.textWidth(relValue, 11.5),
      starLeft: sb ? sb.left : null,
      relDroppedLang,
      noteW,
    },
  };
}

// ---------- 分组标题 ----------
// 和项目卡走同一套打印演出（遮罩 + 打印头），只是 28px 一扫就过。
export function groupCard({ role, phase }) {
  const h = GROUP_H;
  const delay = headAt(phase);
  const content = `<rect class="p-gp" x="0" y="0" width="${W}" height="${h}"/>`
    + L.text(PAD, h / 2 + 5, role.title, { size: 15, weight: 700, cls: 'p-ink' })
    + L.text(RIGHT, h / 2 + 4, role.command, { size: 12, cls: 'p-sf', anchor: 'end' });
  const body = [
    printDefs(h),
    `<rect class="p-bg" width="${W}" height="${h}"/>`,
    `<g mask="url(#p-m)">${content}</g>`,
    headSvg(delay),
    frame(h),
    perfStrip(h, phase),
  ].join('\n');
  return { h, css: printCss(h, delay, sweepOf(h)), body, label: `${role.title} · ${role.command}`, title: role.title, desc: role.command };
}

// ---------- 海报：0 秒起完整可见，不参与打印演出 ----------
export function posterCard({ variant, phase, total, sections }) {
  const t = themes[variant];
  const paper = variant === 'dark' ? t.ink : t.bg; // 暗色下纸色和墨底几乎同色，抬头文字改用墨色
  const h = POSTER_H;
  const b = [];

  // 顶部撕纸孔
  b.push(`<line class="p-ln" x1="0" y1="6" x2="${W}" y2="6" stroke-width="3" stroke-dasharray="0.1 8" stroke-linecap="round"/>`);

  // 反白墨块抬头
  const HT = 12;
  const HH = 138;
  const head = [];
  head.push(`<rect class="p-bf" x="0" y="${HT}" width="${W}" height="${HH}"/>`);
  head.push(`<line class="p-rs" x1="0" y1="${HT + HH - 1.5}" x2="${W}" y2="${HT + HH - 1.5}" stroke-width="3"/>`);
  head.push(L.text(PAD, 38, `${L.LOGIN}@desk — PATCH ORDER`, { size: 12, cls: 'p-bt p-dim' }));
  head.push(`<line class="p-ps" x1="${PAD}" y1="48" x2="700" y2="48" stroke-width="1" opacity=".3"/>`);
  head.push(L.text(PAD, 118, L.LOGIN, { size: 82, weight: 700, cls: 'p-bt' }));
  head.push(`<rect class="p-bt p-cur" x="${Math.round(PAD + L.textWidth(L.LOGIN, 82) + 8)}" y="52" width="31" height="66"/>`);
  const META_R = 838;
  const metaRow = (y, parts) => {
    const size = 11.5;
    let x = META_R - parts.reduce((n, [s]) => n + L.textWidth(s, size), 0);
    let out = '';
    for (const [s, bright] of parts) {
      out += L.text(Math.round(x), y, s, { size, cls: bright ? 'p-bt' : 'p-bt p-dim', weight: bright ? 700 : 400 });
      x += L.textWidth(s, size);
    }
    return out;
  };
  head.push(`<rect class="p-ps" x="742" y="24" width="106" height="110" fill="none" stroke-width="1" opacity=".55"/>`);
  head.push(metaRow(44, [['NO.', 0], [' ', 0], [`PO-${total}`, 1]]));
  head.push(metaRow(64, [[String(sections), 1], [' ', 0], ['SECTIONS', 0]]));
  head.push(metaRow(84, [['STATUS', 0], [' ', 0], ['OPEN', 1]]));
  head.push(L.barcode(761, 94, 26, 11, { cls: 'p-bt' }));
  // 抬头用 p-mh（masthead），不能叫 p-hd：那是打印头的类名，静态默认 opacity:0
  b.push(`<g class="p-mh">${head.join('')}</g>`);

  // 介绍区
  b.push(prompt(PAD, 178, 'cat intro.md'));
  b.push(L.text(PAD, 210, L.data.profile.intro, { size: 16, cls: 'p-bl', font: HAND }));
  b.push(prompt(PAD, 254, 'git diff 别人的工具 我补过的版本'));

  // 补丁段：BEFORE / AFTER
  const TAG_W = 52;
  const BX = PAD + TAG_W + 10;
  const tag = (yy, label, fill) => `<rect class="${fill}" x="${PAD}" y="${yy - 12}" width="${TAG_W}" height="17" rx="2"/>`
    + L.text(PAD + TAG_W / 2, yy - 1, label, { size: 9, weight: 700, cls: 'p-bt', anchor: 'middle', ls: 0.5 });
  {
    const y = 290;
    const s = `- ${L.data.profile.hero.before}`;
    const w = L.textWidth(s, 14);
    b.push(tag(y, 'BEFORE', 'p-rd') + L.text(BX, y, s, { size: 14, cls: 'p-sf' })
      + `<path class="p-rs p-draw" pathLength="100" d="M${BX - 2} ${y - 5}H${Math.round(BX + w + 2)}" fill="none" stroke-width="2" stroke-linecap="round" style="animation-delay:.25s"/>`);
  }
  {
    const y = 324;
    const s = `+ ${L.data.profile.hero.after}`;
    const w = L.textWidth(s, 14);
    b.push(tag(y, 'AFTER', 'p-ink')
      + `<path class="p-hl p-draw" pathLength="100" d="M${BX - 3} ${y - 5}H${Math.round(BX + w + 3)}" fill="none" stroke-width="20" style="animation-delay:.45s"/>`
      + L.text(BX, y, s, { size: 14, cls: 'p-ink' }));
  }
  b.push(L.text(PAD, 362, '# 往下翻是这份补丁的明细，每一条都能点进 GitHub 核对。', { size: 12, cls: 'p-sf' }));

  // 附件 A：贡献蛇 + 细框 + 四角裁切线
  const sn = L.snake(variant);
  const SNAKE_X = 40;
  const SNAKE_W = 800;
  const SNAKE_Y = 436;
  const SNAKE_H = Number(((SNAKE_W * sn.height) / sn.width).toFixed(2));
  const FX0 = PAD;
  const FX1 = W - PAD;
  const FY0 = SNAKE_Y - 8;
  const FY1 = FY0 + Math.round(SNAKE_H + 16);
  const tick = (cx, cy, sx, sy) => `<path class="p-rs" d="M${cx + sx * 6} ${cy + sy * 4}V${cy + sy * 16}M${cx + sx * 4} ${cy + sy * 6}H${cx + sx * 16}" fill="none" stroke-width="1.5"/>`;
  b.push(L.text(PAD, 400, 'ATTACHMENT A — 贡献热力图', { size: 12, weight: 700, cls: 'p-ink', ls: 0.5 })
    + L.text(RIGHT, 400, '# 这一年的提交，蛇吃掉的每一格都是一次贡献', { size: 11, cls: 'p-sf', anchor: 'end' })
    + `<rect class="p-ln" x="${FX0}" y="${FY0}" width="${FX1 - FX0}" height="${FY1 - FY0}" fill="none" stroke-width="1"/>`
    + tick(FX0, FY0, -1, -1) + tick(FX1, FY0, 1, -1) + tick(FX0, FY1, -1, 1) + tick(FX1, FY1, 1, 1)
    + sn.svg(SNAKE_X, SNAKE_Y, SNAKE_W));

  b.unshift(`<rect class="p-bg" width="${W}" height="${h}"/>`);
  b.push(frame(h, { top: true }), perfStrip(h, phase));
  const css = [`.p-mh .p-bt{fill:${paper}}`, `.p-ps{stroke:${paper}}`, '.p-dim{opacity:.72}'].join('');
  return { h, css, body: b.join('\n'), label: '抬头 · 介绍 · 贡献蛇', title: `${L.LOGIN} 的补丁单`, desc: L.data.profile.intro };
}

// ---------- 存根 ----------
export function stubCard({ phase, summary, total, date = EDITION_DATE }) {
  const h = STUB_H;
  const delay = headAt(phase);
  const TEAR = 16;
  const g = [];
  g.push(`<rect class="p-stub" x="0" y="0" width="${W}" height="${h}"/>`);
  g.push(`<line class="p-fr" x1="0" x2="${W}" y1="${TEAR}" y2="${TEAR}" stroke-width="1.5" stroke-dasharray="7 5" stroke-linecap="round" opacity=".35"/>`);
  // 骑缝编号：上半在撕线上方，下半在下方，虚线从中间穿过
  g.push(L.text(760, TEAR - 5, `NO.${String(total).padStart(3, '0')}-`, { size: 11, weight: 700, cls: 'p-ink', anchor: 'middle', ls: 1 }));
  g.push(L.text(760, TEAR + 13, date.slice(0, 4), { size: 11, weight: 700, cls: 'p-ink', anchor: 'middle', ls: 1 }));

  // 左列：竖排「存根 / STUB」
  const lx = 56;
  g.push(L.text(lx, 52, '存', { size: 15, weight: 700, cls: 'p-ink', anchor: 'middle' }));
  g.push(L.text(lx, 72, '根', { size: 15, weight: 700, cls: 'p-ink', anchor: 'middle' }));
  g.push(`<line class="p-rs" x1="${lx - 10}" x2="${lx + 10}" y1="81" y2="81" stroke-width="1.5"/>`);
  ['S', 'T', 'U', 'B'].forEach((c, i) => g.push(L.text(lx, 95 + i * 12, c, { size: 11, weight: 700, cls: 'p-sf', anchor: 'middle' })));
  g.push(`<line class="p-ln" x1="84" x2="84" y1="28" y2="128" stroke-width="1"/>`);

  // 汇总、网址、图例
  g.push(L.text(100, 54, summary, { size: 15, weight: 700, cls: 'p-ink' }));
  g.push(L.text(100, 78, L.data.profile.site.replace('https://', ''), { size: 12, cls: 'p-bl' }));
  g.push(L.text(100, 104, '01', { size: 13, weight: 700, cls: 'p-bl' }));
  g.push(L.text(122, 104, '蓝字 = 我维护的仓库', { size: 11, cls: 'p-sf' }));

  // 红楷签名 + 日期（和批注同一种笔迹）
  g.push(`<line class="p-ln" x1="470" x2="640" y1="80" y2="80" stroke-width="1"/>`);
  g.push(L.text(474, 76, L.LOGIN, { size: 22, cls: 'p-rd', font: HAND }));
  g.push(L.text(474, 98, date, { size: 13, cls: 'p-rd', font: HAND }));

  // 套准十字 + 色块 + 版次
  for (const [x, y] of [[28, 36], [852, 36], [28, 130], [852, 130]]) {
    g.push(`<path class="p-ss" d="M${x - 6} ${y}H${x + 6}M${x} ${y - 6}V${y + 6}" fill="none" stroke-width="1"/>`);
  }
  ['p-ink', 'p-rd', 'p-bl', 'p-sf'].forEach((cls, i) => g.push(`<rect class="${cls}" x="${660 + i * 8}" y="112" width="6" height="6"/>`));
  g.push(L.text(RIGHT, 118, `RUN ${String(total).padStart(3, '0')} / SHEET 1/1`, { size: 8, cls: 'p-sf', anchor: 'end', ls: 0.5 }));

  // 存根也走打印演出：打印头扫过，淡黄底、汇总、签名、套准标记才显出来
  const body = [
    printDefs(h),
    `<rect class="p-bg" width="${W}" height="${h}"/>`,
    `<g mask="url(#p-m)">${g.join('')}</g>`,
    headSvg(delay),
    frame(h, { bottom: true }),
    perfStrip(h, phase),
  ].join('\n');
  return { h, css: printCss(h, delay, sweepOf(h)), body, label: `存根 · ${summary}`, title: '存根', desc: summary };
}
