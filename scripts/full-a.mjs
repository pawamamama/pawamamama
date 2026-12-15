// profile-next 满幅版整页（统一版）：一张连续打印的补丁工单，下面带几联可撕的票。
// 母题只有一个：工单。贯穿全页的只有走纸孔、虚线、等宽字；颜色：孔版双色（荧光粉 + 蓝）加两色叠印的深靛，见 PAL。
//   1-top   抬头 + 补丁标签（全页唯一焦点）+ MERGED 章
//   2-head  头条：每项一张双联票，左存根可撕（竖齿孔 + 上下半圆缺口）
//   3-lines 明细：细线小标题分组，一项一行
//   4-total 合计：签收栏 + 条码 + 底部锯齿撕口
// 读（只读）：../profile/data/projects.json、../profile/assets/stars-cache.json、data/layout.json
// 写：assets/f-*-{light,dark}.svg、preview/full-a.html、shots/fa-{light,dark}-{830,727}.png
// 合入上游的日期用 gh 只读查询（8 秒超时），查不到就不写日期。用法：node scripts/full-a.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { W, r2, xml, text, textWidth, starPath, wrap, wrapBalanced, MONO, SANS, HAND } from './core.mjs';
import { assignTiers } from './tiers.mjs';
import { loadStars } from './stars.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (p) => resolve(ROOT, p);
const readJson = (p) => JSON.parse(readFileSync(at(p), 'utf8'));
const ceil20 = (n) => Math.ceil(n / 20) * 20; // 高度取 20 的倍数，走纸孔跨图才连得上
const L = 48, R = 848, NX = 92; // 内容左沿、右沿、明细名字列

// ---------- 数据（不编造：只用 projects.json、星数缓存、layout 覆盖） ----------
const data = readJson('data/projects.json'); // 2026-12-11 起用 profile-next 自己的数据副本（按 gh 实测重写）
const layout = existsSync(at('data/layout.json')) ? readJson('data/layout.json') : {};
const login = data.profile.login;
// PR 状态以 data/prs.json 为准（scripts/prs.mjs 自动生成）：覆盖手写的 pr 和「纯状态」文案
// （PR 待审 / N 个 PR 已合并），说明性的 stat（如「2 个修复被采纳」）保持手写不动
const prsFile = existsSync(at('data/prs.json')) ? JSON.parse(readFileSync(at('data/prs.json'), 'utf8')) : null;
const prsOf = (p) => prsFile?.repos?.[(p.upstream ?? p.repo).toLowerCase()] ?? null;
const plainStat = (s) => /^(?:\d+\s*个\s*)?PR\s*(?:已合并|待审)(?:[，,]\s*\d+\s*个?\s*待审)?$/.test(String(s ?? '').trim());
for (const p of data.projects) {
  const r = prsOf(p);
  if (!r) continue;
  if (p.role === 'contributor' || p.role === 'active') {
    // 只给「贡献给上游 / 进行中」的项目改 pr：主视觉和自建项目即使上游有 PR，链接也该指向自己的仓库
    if (r.merged > 0) p.pr = 'merged';
    else if (r.open > 0) p.pr = 'open';
    else delete p.pr;
    if (plainStat(p.stat)) {
      const plain = /^PR\s*(?:已合并|待审)$/.test(String(p.stat).trim());
      p.stat = r.merged && r.open ? `${r.merged} 个 PR 已合并，${r.open} 个待审`
        : r.merged ? (plain ? 'PR 已合并' : `${r.merged} 个 PR 已合并`)
          : r.open ? (plain ? 'PR 待审' : `${r.open} 个 PR 待审`) : '';
    }
  } else if (r.merged > 0) {
    // 自己的项目：只把「N 个修复合入上游」的数字换成自动统计的，+N 个提交不动
    p.stat = String(p.stat ?? '').replace(/(\d+)\s*个修复合入上游/, `${r.merged} 个修复合入上游`);
  }
}
// 星数每次生成时实时取（四级降级，见 stars.mjs），主视觉的上游仓库也一起取
const starRes = await loadStars([...new Set(data.projects.flatMap((p) => [p.repo, p.upstream].filter(Boolean)))], at('assets/stars-cache.json'));
const stars = starRes.stars;
const date = Object.values(starRes.records).map((s) => s.updatedAt).sort().at(-1)?.slice(0, 10) ?? '';
const tiers = assignTiers(data, stars, layout);
const warnings = [...tiers.warnings, ...starRes.missing.map((k) => `「${k}」这次实时没取到星数（有缓存就沿用，没有就不画星）`)];
if (!tiers.hero) throw new Error('没有主视觉项目');
const byName = new Map(data.projects.map((p) => [p.name.toLowerCase(), p]));
let seq = 0;
const full = (v) => ({ ...v, p: byName.get(v.name.toLowerCase()), no: v.tier === 'hero' ? 0 : ++seq });
const heroV = full(tiers.hero);
const headline = tiers.headline.map(full);
const lines = tiers.line.map(full);
const hero = heroV.p;
const own = ['maintainer', 'original'].includes(hero.role);
// 自己维护的项目：大数字用提交数（星少只是没宣发）；别人的项目：用上游星数并注明
const commits = own ? /\+?(\d+)\s*个提交/.exec(hero.stat ?? '') : null;
const useStar = !commits;
const big = commits ? `+${commits[1]}` : String(heroV.stars ?? '');
const topLabel = commits ? `${hero.upstream ? '领先上游' : '提交'} · ${hero.name}` : own ? `★ · ${hero.name}` : `上游 ★ · ${hero.name}`;
const subLine = commits ? (hero.stat.slice(commits.index + commits[0].length).replace(/^[，,、\s]+/, '') || hero.stat) : (hero.stat ?? '');
const upMerged = hero.pr === 'merged' || /合入上游/.test(hero.stat ?? '');
// 小票号固定取星数缓存日期的月日，不跟主视觉数字走
const ticket = `NO. ${date ? date.slice(5).replace('-', '') : '0001'}`;

function mergedDate() {
  const up = hero.upstream ?? (own ? null : hero.repo);
  if (!up) return '';
  try {
    const out = execFileSync('gh', ['pr', 'list', '-R', up, '--author', login, '--state', 'merged', '--json', 'mergedAt', '--limit', '20'],
      { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] });
    return JSON.parse(out).map((x) => x.mergedAt).sort().at(-1)?.slice(0, 10) ?? '';
  } catch {
    warnings.push('合入日期查不到（gh 不可用或超时），章上不写日期');
    return '';
  }
}
// 合入日期优先用 prs.json 里的（和 PR 状态同一份来源），没有才去查 gh
const mDate = upMerged ? (prsOf(hero)?.latestMergedAt ?? mergedDate()) : '';

// ---------- 配色：纸、墨、深蓝抬头、黄 + 红；存根是黄的浅色版（暗色用抬头蓝的浅一档，不用绿和橄榄） ----------
// 2026-12-11 第二版配色：照「黑墨 + 一种专色」的孔版印刷思路收紧。
// 抬头从藏青改成和正文同一种墨黑；红改成偏橙的朱红；存根从奶油黄改成暖灰（黄只留给补丁标签）；套色错位改成低透明度的深蓝。
// 2026-12-11 第三版配色：孔版印刷（Riso）双色套印。只有两种油墨：荧光粉 #FF48B0、蓝 #0078BF。
// 两色叠印 = 正片叠底：(255,72,176)×(0,120,191)/255 ≈ #002284，略提亮成 #1D2A6E，当正文墨和抬头满版色。写死，不靠 mix-blend-mode。
// 分工：粉 = 补丁标签、存根浅底、抬头光标；蓝 = 印章、星、批注、已合并；叠印色 = 正文、抬头。
// 类名沿用旧的（yel/red 只是槽位名）：yel 槽放粉，red 槽放蓝，mr 是套色错位那一版（另一种墨）。
const PAL = {
  light: { paper: '#F5F0E6', ink: '#1D2A6E', soft: '#3F6DA3', rule: '#C6D5E6', band: '#1D2A6E', bandInk: '#F5F0E6',
    red: '#0078BF', mr: '#FF48B0', mrOp: 0.55, yel: '#FF48B0', yelInk: '#1D2A6E', stub: '#FFD9EC', lab: '#F6BCD6',
    shadow: 0.12, tape: '#9CC3E4', tapeOp: 0.6, grunge: 5.6 },
  dark: { paper: '#11131F', ink: '#ECE8F4', soft: '#8FA6C8', rule: '#2B3350', band: '#1C2552', bandInk: '#ECE8F4',
    red: '#3D9BFF', mr: '#FF48B0', mrOp: 0.5, yel: '#FF48B0', yelInk: '#11131F', stub: '#2E1D36', lab: '#C86A97',
    shadow: 0.5, tape: '#9CC3E4', tapeOp: 0.35, grunge: 6.3 },
};
const css = (t) => [
  `.p-pp{fill:${t.paper}}`, `.p-pps{stroke:${t.paper}}`, `.p-ink{fill:${t.ink}}`, `.p-inks{stroke:${t.ink}}`, `.p-sf{fill:${t.soft}}`, `.p-ss{stroke:${t.soft}}`,
  `.p-ru{stroke:${t.rule}}`, `.p-bd{fill:${t.band}}`, `.p-bi{fill:${t.bandInk}}`, `.p-bis{stroke:${t.bandInk}}`,
  `.p-rd{fill:${t.red}}`, `.p-rds{stroke:${t.red}}`, `.p-mr{fill:${t.mr}}`, `.p-mrs{stroke:${t.mr}}`, `.p-mrg{opacity:${t.mrOp}}`,
  `.p-yl{fill:${t.yel}}`, `.p-lab{fill:${t.lab}}`, `.p-yi{fill:${t.yelInk}}`, `.p-yis{stroke:${t.yelInk}}`, `.p-st{fill:${t.stub}}`,
  `.p-sh{fill:#000;opacity:${t.shadow}}`, `.p-tp{fill:${t.tape};opacity:${t.tapeOp}}`,
].join('');
const grunge = (t) => '<filter id="p-gr" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">'
  + '<feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="3" seed="7" result="n"/>'
  + `<feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -7 0 0 0 ${t.grunge}" result="m"/>`
  + '<feComposite in="SourceGraphic" in2="m" operator="in"/></filter>';
const svg = (h, body, variant, label, defs = '', anim = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="${xml(label)}">`
  + `<style>${css(PAL[variant])}${anim}</style><defs>${grunge(PAL[variant])}${defs}</defs>\n${body}\n</svg>\n`;

// ---------- 小部件 ----------
const T = (x, y, s, o = {}) => text(x, y, s, { anchor: 'start', font: SANS, ...o });
const no2 = (n) => String(n).padStart(2, '0');
const paper = (h) => `<rect class="p-pp" width="${W}" height="${h}"/>`;
const holes = (y0, h, x = 20) => `<pattern id="p-perf" width="16" height="20" patternUnits="userSpaceOnUse" x="${x - 8}" y="0">`
  + '<circle class="p-ss" cx="8" cy="10" r="3.2" fill="none" stroke-width="1.4" opacity=".7"/></pattern>'
  + `<rect x="${x - 8}" y="${y0}" width="16" height="${h}" fill="url(#p-perf)"/>`;
// 条码宽度按固定序列变化，两次生成完全一致；返回实际宽度方便居中
function barcode(x, y, h, n, cls, k = 1.4) {
  const s = [2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 2, 3, 1, 2];
  let out = '';
  let cx = x;
  for (let i = 0; i < n; i++) {
    const w = s[i % s.length] * k;
    out += `<rect class="${cls}" x="${r2(cx)}" y="${y}" width="${r2(w)}" height="${h}"/>`;
    cx += w + 1.8;
  }
  return out;
}
const barW = (n, k = 1.4) => { const s = [2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 2, 3, 1, 2]; let w = 0; for (let i = 0; i < n; i++) w += s[i % s.length] * k + 1.8; return w - 1.8; };
const tape = (x, y, rot) => `<rect class="p-tp" x="${x}" y="${y}" width="90" height="26" transform="rotate(${rot} ${x + 45} ${y + 13})"/>`;
function tornRect(x0, y0, w, h) {
  let d = `M${x0} ${y0} H${x0 + w}`;
  for (let i = 1; i * 10 <= h; i++) d += ` L${x0 + w - (i % 2 ? 4 : 0)} ${y0 + i * 10}`;
  d += ` H${x0}`;
  for (let i = Math.floor(h / 10) - 1; i >= 0; i--) d += ` L${x0 + (i % 2 ? 3 : 0)} ${y0 + i * 10}`;
  return `${d} Z`;
}
// 盖章：同一份画两遍（套色错位版 + 吃缺墨滤镜的主版）
const inked = (cx, cy, rot, draw, dx = 2.5, dy = 1.5) => `<g transform="rotate(${rot} ${cx} ${cy})">`
  + `<g class="p-mrg" transform="translate(${dx} ${dy})">${draw('p-mr', 'p-mrs')}</g><g filter="url(#p-gr)">${draw('p-rd', 'p-rds')}</g></g>`;
const frame2 = (s, x, y, w, h, rx = 8) => `<rect class="${s}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="none" stroke-width="3.5"/>`
  + `<rect class="${s}" x="${x + 6}" y="${y + 6}" width="${w - 12}" height="${h - 12}" rx="${rx / 2}" fill="none" stroke-width="1.2"/>`;
const starW = (n, size) => (n ? textWidth(String(n), size) + 3 + size * 0.84 : 0);
function starT(xr, y, n, size) {
  if (!n) return ''; // 拿不到或 0 星都不画
  const r = size * 0.42;
  return `<path class="p-sf" d="${starPath(xr - textWidth(String(n), size) - 3 - r, y - size * 0.36, r)}"/>`
    + T(xr, y, String(n), { size, cls: 'p-sf', font: MONO, anchor: 'end' });
}
const dotsL = (x1, x2, y) => `<line class="p-ss" x1="${r2(x1)}" x2="${r2(x2)}" y1="${y}" y2="${y}" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="0.01 6" opacity=".8"/>`;
const sectionHead = (y, s, x = L, x2 = R) => T(x, y, s, { size: 14, cls: 'p-sf', font: MONO, ls: 2 })
  + `<line class="p-ru" x1="${r2(x + textWidth(s, 14) + s.length * 2 + 12)}" x2="${x2}" y1="${y - 5}" y2="${y - 5}" stroke-width="1"/>`;
const note = (x, y, s) => `<g transform="rotate(-2 ${x} ${y})">`
  + `<path class="p-rds" d="M${x} ${y - 7} l4 5 l9 -12" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
  + T(x + 22, y, s, { size: 19, cls: 'p-rd', font: HAND }) + '</g>';
function clip(s, maxPx, size) {
  if (textWidth(s, size) <= maxPx) return s;
  const cs = [...String(s)];
  while (cs.length && textWidth(`${cs.join('')}…`, size) > maxPx) cs.pop();
  return `${cs.join('').trimEnd()}…`;
}
const origin = (p) => (p.upstream ? `fork 自 ${p.upstream.split('/')[0]}` : p.repo);
// 先按句号断句，每句再按词折行：避免平衡折行把一句话拦腰截断
const bySentence = (s, w, size) => String(s).split(/(?<=。)/).map((x) => x.trim()).filter(Boolean).flatMap((x) => wrap(x, w, size));
// 数据行以语言开头（如「Java 8」）时，它比单写语言信息更多，存根上用它
const langLine = (p) => (p.stat && p.lang && p.stat.startsWith(p.lang) ? p.stat : (p.lang ?? ''));

// ================= 动效（只用 SVG 内部 CSS 动画，只动 transform / opacity） =================
// 规则：元素的静态样式就是成品；动画用 both 填充，只描述「从哪来」。动画全关或不支持时看到的仍是成品。
// 首屏四拍：0–0.5s 逐字打出名字、光标跟着跳格（之后一直闪）；0.6–1.15s 标签贴上、1.05s 胶带；1.2–2.2s 数字逐位滚动；2.0–2.4s 盖章，套色层晚 80ms。
// 头条：2.25s 起，所有要撕的存根同时沿齿孔撕下掉落（0.7s），2.95s 前全部结束。
const TYN = [...login].length, TYD = r2(TYN * 0.05), TYW = r2(textWidth(login, 60) + 6); // 打字：格数、时长、总位移
const DLH = r2(104 * 1.15); // 滚轮里相邻两个数字的间距（大数字字号 104）
const RM = '@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
const ANIM_TOP = [
  `.p-ty{transform:translateX(${TYW}px);animation:p-tyk ${TYD}s steps(${TYN}) both}`,
  `@keyframes p-tyk{from{transform:none}to{transform:translateX(${TYW}px)}}`,
  `.p-cur{animation:p-cmk ${TYD}s steps(${TYN}) both,p-blink 1.1s step-end ${r2(TYD + 0.15)}s infinite}`,
  `@keyframes p-cmk{from{transform:translateX(${-TYW}px)}to{transform:none}}`,
  '@keyframes p-blink{0%{opacity:1}50%{opacity:0}}',
  '.p-lb{transform-box:fill-box;transform-origin:50% 50%;animation:p-lbk .55s ease-out .6s both}',
  '@keyframes p-lbk{0%{opacity:0;transform:translate(150px,-100px) rotate(10deg) scale(1.12)}65%{opacity:1;transform:translate(-5px,4px) rotate(-1.2deg) scale(.985)}100%{opacity:1;transform:none}}',
  '.p-tg{transform-box:fill-box;transform-origin:50% 50%;animation:p-tgk .25s ease-out 1.05s both}',
  '@keyframes p-tgk{from{opacity:0;transform:scale(1.4)}to{opacity:1;transform:none}}',
  // 每位滚的格数不同（从 0 滚到目标，目标是 0 就转满一圈 = 10 格），按格数各生成一套关键帧
  ...Array.from({ length: 10 }, (_, s) => `.p-dg${s + 1}{animation:p-dk${s + 1} .8s cubic-bezier(.15,.7,.25,1) both}@keyframes p-dk${s + 1}{from{transform:translateY(${r2(DLH * (s + 1))}px)}to{transform:none}}`),
  '.p-sa,.p-sb{transform-box:fill-box;transform-origin:50% 50%;animation:p-sak .4s ease-out 2s both}',
  '.p-sb{animation-delay:2.08s}',
  '@keyframes p-sak{0%{opacity:0;transform:scale(1.5)}55%{opacity:1;transform:scale(.93)}80%{transform:scale(1.03)}100%{opacity:1;transform:none}}',
  RM,
].join('');
const ANIM_HEAD = [
  '.p-tr{opacity:0;transform-box:fill-box;transform-origin:0 0;animation:p-trk .7s ease-in both}',
  '@keyframes p-trk{0%{opacity:1;transform:none}20%{opacity:1;transform:rotate(-2deg)}45%{opacity:1;transform:translate(-4px,6px) rotate(9deg)}100%{opacity:0;transform:translate(-24px,170px) rotate(26deg)}}',
  RM,
].join('');
// 计数器式大数字：每位数字是一条竖排滚轮（目标数字在最下面），静态时就停在目标上，动画全关也是成品
function odometer(x, y, s, size) {
  const cw = size * 0.6;
  const o = { size, cls: 'p-yi', weight: 800, font: MONO };
  let out = '';
  let d = 0;
  [...s].forEach((c, i) => {
    const cx = x + cw * i + cw / 2;
    if (!/\d/.test(c)) { out += text(cx, y, c, o); return; }
    const n = Number(c);
    const steps = n === 0 ? 10 : n; // 从 0 滚到目标；目标是 0 就转满一圈
    let col = '';
    for (let k = 0; k <= steps; k++) col += text(cx, y - (steps - k) * DLH, String(k % 10), o);
    out += `<clipPath id="p-dc${i}"><rect x="${r2(cx - cw / 2)}" y="${r2(y - size * 0.82)}" width="${r2(cw)}" height="${r2(size * 1.02)}"/></clipPath>`
      + `<g clip-path="url(#p-dc${i})"><g class="p-dg${steps}" style="animation-delay:${(1.2 + d * 0.15).toFixed(2)}s">${col}</g></g>`;
    d++;
  });
  return out;
}

// ================= 1 首屏：抬头 + 补丁标签 + MERGED 章 =================
function headerA() {
  const b = [`<rect class="p-bd" x="0" y="0" width="${W}" height="120"/>`, `<rect class="p-yl" x="0" y="120" width="${W}" height="4"/>`];
  b.push(`<line class="p-bis" x1="0" x2="${W}" y1="7" y2="7" stroke-width="3" stroke-dasharray="0.1 8" stroke-linecap="round" opacity=".5"/>`);
  b.push(T(L, 40, `${login}@desk — PATCH ORDER`, { size: 14, cls: 'p-bi', font: MONO, ls: 1, extra: 'opacity=".75"' }));
  b.push(T(46, 102, login, { size: 60, weight: 800, cls: 'p-bi', font: MONO }));
  // 打字动画：抬头底色的窄条按字宽一格一格右移，逐字露出名字；光标跟着跳格，打完后一直闪（动画全关时是常亮的成品）
  const tw = textWidth(login, 60);
  b.push(`<clipPath id="p-nmc"><rect x="44" y="48" width="${r2(tw + 6)}" height="64"/></clipPath>`
    + `<g clip-path="url(#p-nmc)"><rect class="p-bd p-ty" x="44" y="48" width="${r2(tw + 6)}" height="64"/></g>`);
  b.push(`<rect class="p-yl p-cur" x="${r2(52 + tw)}" y="56" width="28" height="48"/>`);
  b.push('<rect class="p-bis" x="700" y="18" width="148" height="94" fill="none" stroke-width="1" opacity=".6"/>');
  b.push(T(836, 40, ticket, { size: 14, weight: 700, cls: 'p-bi', font: MONO, anchor: 'end' }));
  const roles = new Set(data.projects.map((p) => p.role)).size;
  b.push(T(836, 60, `${data.projects.length} 项 · ${roles} 组`, { size: 14, cls: 'p-bi', anchor: 'end', extra: 'opacity=".8"' }));
  b.push(T(836, 80, 'STATUS OPEN', { size: 14, cls: 'p-bi', font: MONO, anchor: 'end', extra: 'opacity=".8"' }));
  b.push(barcode(714, 90, 14, 30, 'p-bi'));
  b.push(T(L, 160, data.profile.intro, { size: 16, cls: 'p-sf' }));
  return b.join('\n');
}
function patchA() {
  const cx = 330, cy = 290, w = 520, h = 200, x0 = cx - w / 2, y0 = cy - h / 2;
  const size = 104, starR = 30, gap = 14;
  const sw = useStar ? starR * 2 + gap : 0;
  const gx = cx - (sw + textWidth(big, size)) / 2;
  const numY = y0 + 148;
  return `<g class="p-lb"><g transform="rotate(-3.5 ${cx} ${cy})">`
    + `<path class="p-sh" d="${tornRect(x0 + 5, y0 + 7, w, h)}"/><path class="p-lab" d="${tornRect(x0, y0, w, h)}"/>`
    + T(x0 + 22, y0 + 30, 'PATCH LABEL · 补丁标签', { size: 14, cls: 'p-yi', font: MONO, ls: 1, extra: 'opacity=".85"' })
    + T(x0 + w - 22, y0 + 30, hero.lang ?? '', { size: 14, cls: 'p-yi', font: MONO, anchor: 'end', extra: 'opacity=".85"' })
    + `<line class="p-yis" x1="${x0 + 22}" x2="${x0 + w - 22}" y1="${y0 + 40}" y2="${y0 + 40}" stroke-width="1" stroke-dasharray="4 4" opacity=".45"/>`
    + text(cx, y0 + 64, topLabel, { size: 18, cls: 'p-yi', weight: 700 })
    + (useStar ? `<path class="p-rd" d="${starPath(gx + starR, numY - size * 0.36, starR)}"/>` : '')
    + odometer(gx + sw, numY, big, size)
    + text(cx, y0 + 184, subLine, { size: 17, cls: 'p-yi', weight: 700 })
    + '<g class="p-tg">' + tape(x0 + 6, y0 - 9, -8) + tape(x0 + w - 96, y0 - 11, 7) + '</g>'
    + '</g></g>';
}
// MERGED 章只写合入日期，「合入上游」这几个字只留在标签底行
const stampA = () => {
  const draw = (f, s) => frame2(s, 562, 330, 196, 84)
    + text(660, mDate ? 376 : 384, 'MERGED', { size: 30, cls: f, weight: 800, font: MONO, ls: 3 })
    + (mDate ? text(660, 400, mDate, { size: 14, cls: f, weight: 700, font: MONO }) : '');
  const rot = (s) => `<g transform="rotate(-9 660 372)">${s}</g>`;
  // 外层 g 只给动画用（CSS transform 会覆盖元素自己的 transform 属性，所以旋转放里层）；套色层先画在下面
  return `<g class="p-sb">${rot(`<g class="p-mrg" transform="translate(2.5 1.5)">${draw('p-mr', 'p-mrs')}</g>`)}</g>`
    + `<g class="p-sa">${rot(`<g filter="url(#p-gr)">${draw('p-rd', 'p-rds')}</g>`)}</g>`;
};
function specA() {
  const n = heroV.stars;
  const st = n == null ? '—' : `★ ${n}${own && n < 10 ? ' · 还没宣发' : ''}${own ? '' : ' 是上游的星'}`;
  const rows = hero.upstream
    ? [['上游', hero.upstream.split('/')[0]], ['语言 · 关系', `${hero.lang} · 上游重写`], ['星数', st]]
    : [['仓库', hero.repo], ['语言 · 关系', `${hero.lang} · ${own ? '自己的仓库' : '别人的仓库'}`], ['星数', st]];
  const b = ['<line class="p-ru" x1="610" x2="610" y1="170" y2="300" stroke-width="1"/>'];
  rows.forEach(([l, v], i) => {
    const y = 186 + i * 44;
    b.push(T(626, y, l, { size: 14, cls: 'p-sf', font: MONO }), T(626, y + 20, clip(v, 222, 14), { size: 14, font: MONO }));
  });
  return b.join('');
}
function secA() {
  const cut = hero.summary.indexOf('我');
  const story = cut > 0
    ? [[hero.summary.slice(0, cut).trim(), 0], [hero.summary.slice(cut), 1]]
    : [...wrapBalanced(hero.summary, 800, 15).map((s) => [s, 0]), ...(hero.note ? [[hero.note, 1]] : [])];
  const e = 446 + (story.length - 1) * 22;
  const H = ceil20(e + 30);
  const body = [
    paper(H), holes(124, H - 124), headerA(), patchA(), upMerged ? stampA() : '', specA(),
    ...story.map(([s, b], i) => T(L, 446 + i * 22, s, b ? { size: 16, weight: 700 } : { size: 15, cls: 'p-sf' })),
  ].join('\n');
  return { h: H, body, label: `${topLabel}：${big}。${subLine}。${hero.summary}`, anim: ANIM_TOP };
}

// ================= 2 头条：每项一张双联票，左存根可撕 =================
const SW = 172;          // 存根宽
const TX = L + SW;       // 竖齿孔 x
const CX2 = TX + 28;     // 正联内容左沿
const RX = R - 22;       // 正联内容右沿
const SC = L + SW / 2;   // 存根中线
let tornAt = null;       // 被撕存根那张票在头条图里的 y（截放大图用）
// 检票孔：纸色圆 = 镂空透出底下的纸，上半圈压一道暗边当孔壁
const punch = (cx, cy) => `<circle class="p-pp" cx="${cx}" cy="${cy}" r="9"/>`
  + `<path class="p-ss" d="M${cx - 9} ${cy} A9 9 0 0 1 ${cx + 9} ${cy}" fill="none" stroke-width="2.6" opacity=".85"/>`
  + `<circle class="p-ss" cx="${cx}" cy="${cy}" r="9" fill="none" stroke-width="1" opacity=".7"/>`;
// 撕掉存根的票：正联左边是不规则毛边（固定序列，两次生成一致），原存根位置只剩虚线框
const JAG = [3, 0, 4, 1, -1, 2, 4, 0, 3, -1, 1, 4];
// 撕掉存根后，原位置照样印星数（和完整存根同一位置），读者一眼能比出哪个项目星多；拿不到星数就写「已合入上游」
function ghostMid(it, y0) {
  const numY = y0 + 76;
  if (!it.stars) return text(SC, numY - 2, '已合入上游', { size: 18, weight: 800, cls: 'p-sf' });
  const r = 11, gap = 6, num = String(it.stars);
  const gx = SC - (r * 2 + gap + textWidth(num, 30)) / 2;
  return `<path class="p-rd" d="${starPath(gx + r, numY - 11, r)}"/>` + T(gx + r * 2 + gap, numY, num, { size: 30, weight: 800, cls: 'p-rd', font: MONO })
    + text(SC, numY + 24, '上游的星', { size: 14, cls: 'p-sf' });
}
function tornTicket(it, y0, h, tear = 0) {
  const pts = [];
  for (let k = 0; k * 6 < h; k++) pts.push([TX + 2 + JAG[k % JAG.length], y0 + k * 6]);
  pts.push([TX + 2, y0 + h]);
  const edge = [...pts].reverse().map(([x, y]) => `L${r2(x)} ${r2(y)}`).join(' ');
  const shape = `M${R - 4} ${y0} Q${R} ${y0} ${R} ${y0 + 4} V${y0 + h - 4} Q${R} ${y0 + h} ${R - 4} ${y0 + h} ${edge} Z`;
  const ghost = `<rect class="p-ru" x="${L}" y="${y0}" width="${SW}" height="${h}" rx="4" fill="none" stroke-width="1.2" stroke-dasharray="5 5"/>`
    + text(SC, y0 + 30, `NO. ${no2(it.no)}`, { size: 14, cls: 'p-sf', font: MONO, ls: 2, extra: 'opacity=".6"' })
    + ghostMid(it, y0)
    + text(SC, y0 + h - 16, '存根已撕 · 已合入上游', { size: 14, cls: 'p-sf' });
  // 撕之前的完整存根：静态透明（成品是撕完的样子），动画里先完整显示，再沿齿孔撕下掉落。纸色窄条盖住毛边
  const stubPath = `M${L + 4} ${y0} H${TX} V${y0 + h} H${L + 4} Q${L} ${y0 + h} ${L} ${y0 + h - 4} V${y0 + 4} Q${L} ${y0} ${L + 4} ${y0} Z`;
  const intact = `<g class="p-tr" style="animation-delay:2.25s">`
    + `<rect class="p-pp" x="${TX - 1}" y="${y0 + 1.5}" width="9" height="${h - 3}"/>`
    + `<path class="p-st p-ss" d="${stubPath}" stroke-width="1.2"/>`
    + `<line class="p-ss" x1="${TX}" x2="${TX}" y1="${y0 + 14}" y2="${y0 + h - 14}" stroke-width="2.2" stroke-dasharray="0.1 8" stroke-linecap="round" opacity=".75"/>`
    + stub(it, y0, h) + '</g>';
  return [ghost, `<path class="p-pp p-ss" d="${shape}" stroke-width="1.2"/>`, intact].join('\n');
}
// 明细小印戳：已合并 = 实心蓝章；待审 = 蓝框；其他 = 灰框。只有框吃缺墨滤镜，字不加（14 号字吃滤镜会糊）
// 每个章的角度、位置、墨色深浅都错开一点（固定序列，两次生成一致），避免看着像复制粘贴
const ROT = [-6, 4, -3, 5, -5, 2];
const JX = [0, 1.5, -1, 2, -1.5, 1];
const JY = [0, -1, 1.5, -0.5, 1, -1.5];
const JO = [1, 0.86, 0.95, 0.8, 0.92, 0.84];
const miniW = (s) => textWidth(s, 14) + 16;
function miniStamp(xr, y, s, kind, rot) {
  const w = miniW(s), h = 22, x = xr - w, cy = y - 5;
  const box = kind === 'solid' ? `<rect class="p-rd" x="${r2(x)}" y="${cy - h / 2}" width="${r2(w)}" height="${h}" rx="3"/>`
    : `<rect class="${kind === 'blue' ? 'p-rds' : 'p-ss'}" x="${r2(x)}" y="${cy - h / 2}" width="${r2(w)}" height="${h}" rx="3" fill="none" stroke-width="1.6"/>`;
  const cls = kind === 'solid' ? 'p-pp' : kind === 'blue' ? 'p-rd' : 'p-sf';
  return `<g transform="rotate(${rot} ${r2(x + w / 2)} ${cy})"><g filter="url(#p-gr)">${box}</g>`
    + text(x + w / 2, y, s, { size: 14, cls, weight: 700 }) + '</g>';
}
// 半圆缺口：先用纸色盖掉票框那一小段，再画半圆（top=true 时向下凹）
const notch = (y, top) => `<rect class="p-pp" x="${TX - 10}" y="${y - 1.5}" width="20" height="3"/>`
  + `<path class="p-pp p-ss" d="M${TX - 9} ${y} A9 9 0 0 ${top ? 0 : 1} ${TX + 9} ${y}" stroke-width="1.2"/>`;
function stub(it, y0, h) {
  const p = it.p;
  const b = [text(SC, y0 + 30, `NO. ${no2(it.no)}`, { size: 14, cls: 'p-sf', font: MONO, ls: 2 })];
  const numY = y0 + 76;
  if (it.stars) {
    // 星数：别人的项目标「上游的星」，不把别人的星算成自己的
    const r = 11, gap = 6, num = String(it.stars);
    const gx = SC - (r * 2 + gap + textWidth(num, 30)) / 2;
    b.push(`<path class="p-rd" d="${starPath(gx + r, numY - 11, r)}"/>`, T(gx + r * 2 + gap, numY, num, { size: 30, weight: 800, cls: 'p-rd', font: MONO }));
    b.push(text(SC, numY + 24, it.rel === '参与' ? '上游的星' : it.rel, { size: 14, cls: 'p-sf' }));
  } else {
    // 拿不到星数或 0 星：不写星，写关系
    b.push(text(SC, numY - 2, it.rel, { size: 24, weight: 800, cls: 'p-rd' }));
    b.push(text(SC, numY + 24, langLine(p), { size: 14, cls: 'p-sf', font: MONO }));
  }
  const n = 24;
  b.push(barcode(SC - barW(n) / 2, y0 + h - 56, 22, n, 'p-ink'));
  b.push(text(SC, y0 + h - 16, '撕下留底', { size: 14, cls: 'p-sf', ls: 2 }));
  b.push(punch(TX - 26, y0 + 26));
  return b.join('');
}
function ticketC(it, y0, tear = -1) {
  const p = it.p;
  const colW = RX - CX2;
  const b = [];
  let y = y0 + 38;
  // 没星时存根已经写了关系和语言，右上角不再重复；有星时存根写的是星，这里补语言
  const meta = it.stars ? (p.lang ?? '') : '';
  b.push(T(CX2, y, p.name, { size: 22, weight: 800, font: MONO }), T(RX, y, meta, { size: 14, cls: 'p-sf', anchor: 'end' }));
  if (CX2 + textWidth(p.name, 22) + 16 > RX - textWidth(meta, 14)) warnings.push(`头条「${p.name}」名字和右栏挤在一起`);
  y += 24;
  if (p.repo) b.push(T(CX2, y, clip(origin(p), colW, 14), { size: 14, cls: 'p-sf', font: MONO }));
  y += 6;
  for (const ln of bySentence(p.summary, colW, 15)) { y += 24; b.push(T(CX2, y, ln, { size: 15 })); }
  const statOnStub = !it.stars && langLine(p) === p.stat;
  if (p.stat && !statOnStub) { y += 24; b.push(T(CX2, y, clip(`› ${p.stat}`, colW, 14), { size: 14, cls: 'p-sf' })); }
  if (it.note) { y += 34; b.push(note(CX2, y, it.note)); }
  const h = Math.max(168, y - y0 + 26);
  if (tear >= 0) return { h, body: [tornTicket(it, y0, h, tear), ...b].join('\n') };
  const stubPath = `M${L + 4} ${y0} H${TX} V${y0 + h} H${L + 4} Q${L} ${y0 + h} ${L} ${y0 + h - 4} V${y0 + 4} Q${L} ${y0} ${L + 4} ${y0} Z`;
  const out = [
    `<rect class="p-pp p-ss" x="${L}" y="${y0}" width="${R - L}" height="${h}" rx="4" stroke-width="1.2"/>`,
    `<path class="p-st" d="${stubPath}"/>`,
    `<rect class="p-ss" x="${L}" y="${y0}" width="${R - L}" height="${h}" rx="4" fill="none" stroke-width="1.2"/>`,
    `<line class="p-ss" x1="${TX}" x2="${TX}" y1="${y0 + 14}" y2="${y0 + h - 14}" stroke-width="2.2" stroke-dasharray="0.1 8" stroke-linecap="round" opacity=".75"/>`,
    notch(y0, true), notch(y0 + h, false),
    stub(it, y0, h), ...b,
  ];
  return { h, body: out.join('\n') };
}
function secC(items) {
  // 已合并（交付上游）的票都撕掉存根；全部已合并时留第一张不撕，保证至少有一张完整票作对照；少于两张头条不撕
  const mergedF = items.map((it) => it.p.pr === 'merged');
  const allMerged = mergedF.every(Boolean);
  const tornSet = new Set(items.length >= 2 ? mergedF.flatMap((mg, i) => (mg && !(allMerged && i === 0) ? [i] : [])) : []);
  // 小标题单独一张图，每张票各一张图（各自链接到自己的仓库）；票顶留 16、票间距 ≥20，高度取 20 的倍数让走纸孔接得上
  const out = [['2-head', { h: 40, body: [paper(40), holes(0, 40), sectionHead(34, 'HEADLINES · 头条')].join('\n'), label: 'HEADLINES · 头条', href: reposUrl }]];
  let tn = 0;
  items.forEach((it, i) => {
    const torn = tornSet.has(i), y0 = 16, name = `2-head-${i + 1}`;
    const t = ticketC(it, y0, torn ? tn++ : -1);
    const H = ceil20(y0 + t.h + 4);
    if (torn && !tornAt) tornAt = { name, y: y0 };
    out.push([name, { h: H, body: [paper(H), holes(0, H), t.body].join('\n'), label: `头条 ${no2(it.no)}：${it.name}。${it.p.summary}`, anim: torn ? ANIM_HEAD : '', href: itemHref(it.p) }]);
  });
  return out;
}

// ================= 3 明细：细线小标题分组，一项一行 =================
function secD(items) {
  const roles = Object.fromEntries(data.roles.map((r) => [r.id, r]));
  const starCol = Math.max(0, ...items.map((it) => starW(it.stars, 15)));
  // 明细按行拆图：小标题一张，之后每个项目一张（各自链接到自己的仓库）；分组标题画在该组第一项那张图的顶部。
  // 每张高度取 20 的倍数，走纸孔跨图接得上；最后一张多留底边，和合计区隔开。
  const out = [['3-lines', { h: 40, body: [paper(40), holes(0, 40), sectionHead(34, 'ITEMS · 明细')].join('\n'), label: 'ITEMS · 明细', href: reposUrl }]];
  let role = null;
  items.forEach((it, i) => {
    const b = [];
    let y = 0;
    if (it.role !== role) {
      role = it.role;
      const r = roles[role] ?? { title: role };
      y += 36;
      const tw = textWidth(r.title, 15);
      const cw = r.command ? textWidth(r.command, 14) : 0;
      b.push(T(L, y, r.title, { size: 15, weight: 700 }));
      b.push(`<line class="p-ru" x1="${r2(L + tw + 12)}" x2="${r2(R - (cw ? cw + 12 : 0))}" y1="${y - 5}" y2="${y - 5}" stroke-width="1"/>`);
      if (r.command) b.push(T(R, y, r.command, { size: 14, cls: 'p-sf', font: MONO, anchor: 'end' }));
      y += 4;
    }
    y += 28;
    const merged = it.p.pr === 'merged';
    const status = merged ? 'PR 已合并' : it.p.pr === 'open' ? 'PR 待审' : it.rel;
    const statusX = R - (starCol ? starCol + 14 : 0);
    const l = NX + textWidth(it.name, 15) + 10;
    const r = statusX - miniW(status) - 10;
    b.push(T(L, y, no2(it.no), { size: 15, cls: 'p-sf', font: MONO }), T(NX, y, it.name, { size: 15, weight: 600, font: MONO }));
    if (r - l >= 12) b.push(dotsL(l, r, y - 4)); else warnings.push(`明细行「${it.name}」名字太长，挤掉了引导点`);
    const j = it.no % ROT.length;
    b.push(`<g opacity="${JO[j]}">${miniStamp(statusX + JX[j], y + JY[j], status, merged ? 'solid' : it.p.pr === 'open' ? 'blue' : 'soft', ROT[j])}</g>`, starT(R, y, it.stars, 15));
    // 纯状态文案（「PR 待审」「PR 已合并」）不重复写进小字，状态由印章承担；带数字的「3 个 PR 已合并，1 个待审」要保留
    const st = it.p.stat && !/^PR\s*(?:已合并|待审)$/.test(it.p.stat) ? it.p.stat : '';
    const sub = [it.p.lang, st].filter(Boolean).join(' · ');
    if (sub) { y += 22; b.push(T(NX, y, clip(sub, R - NX, 14), { size: 14, cls: 'p-sf' })); }
    const H = ceil20(y + (i === items.length - 1 ? 30 : 10));
    out.push([`3-lines-${i + 1}`, { h: H, body: [paper(H), holes(0, H), ...b].join('\n'), label: `明细 ${no2(it.no)}：${it.name}。${it.p.summary}`, href: itemHref(it.p) }]);
  });
  return out;
}

// ================= 4 合计：签收栏 + 条码 + 底部锯齿撕口 =================
function secE(shown) {
  const H = 300, LX = 500, BX = 572;
  const n = shown.length;
  const m = new Set(shown.map((it) => it.role)).size;
  const k = shown.filter((it) => it.rel === '参与').length;
  // 已合并 PR 按个数算：prs.json 有记录就用自动统计的数，没有才退回 stat 里的「N 个 PR 已合并」或 pr=merged 算 1
  const prN = (p) => {
    const r = prsOf(p);
    if (r) return r.merged;
    const mm = /(\d+)\s*个\s*(?:PR\s*已合并|修复合入上游)/.exec(p.stat ?? '');
    return mm ? Number(mm[1]) : p.pr === 'merged' ? 1 : 0;
  };
  const j = shown.reduce((a, it) => a + prN(it.p), 0);
  let cut = `M0 0 H${W} V${H - 8}`;
  for (let x = W; x > 0; x -= 12) cut += ` L${x - 6} ${H - 1} L${x - 12} ${H - 8}`;
  cut += ' Z';
  // 走纸孔停在撕口上方一格，最后一个孔不被锯齿切掉
  const b = [paper(H), holes(0, H - 20), sectionHead(40, 'TOTAL · 合计')];
  [['项目', `${n} 项`], ['分组', `${m} 组`], ['参与的上游项目', `${k} 个`], ['已合并 PR', `${j} 个`]].forEach(([l, v], i) => {
    const y = 82 + i * 30;
    b.push(T(L, y, l, { size: 15, cls: 'p-sf' }), T(LX, y, v, { size: 15, weight: 700, font: MONO, anchor: 'end' }),
      dotsL(L + textWidth(l, 15) + 10, LX - textWidth(v, 15) - 10, y - 4));
  });
  b.push(`<line class="p-inks" x1="${L}" x2="${LX}" y1="190" y2="190" stroke-width="1.2"/><line class="p-inks" x1="${L}" x2="${LX}" y1="195" y2="195" stroke-width="1.2"/>`);
  // 右：条码 + 网址 + 日期，居中在右栏
  const nb = 56;
  const bc = (BX + R) / 2;
  b.push(barcode(bc - barW(nb) / 2, 70, 56, nb, 'p-ink'));
  b.push(text(bc, 150, ticket, { size: 14, cls: 'p-sf', font: MONO, ls: 3 }));
  const site = String(data.profile.site ?? '').replace(/^https?:\/\//, '');
  if (site) b.push(text(bc, 180, site, { size: 15, weight: 700, font: MONO, ls: 1 }));
  b.push(`<line class="p-ru" x1="${L}" x2="${R}" y1="228" y2="228" stroke-width="1.2" stroke-dasharray="4 4"/>`);
  b.push(T(L, 258, '谢谢光临 · 欢迎来提 issue', { size: 15, cls: 'p-sf' }));
  if (date) b.push(T(R, 258, `星数更新于 ${date} · 本单由脚本生成`, { size: 14, cls: 'p-sf', anchor: 'end' }));
  return {
    h: H, defs: `<clipPath id="p-cut"><path d="${cut}"/></clipPath>`,
    body: `<g clip-path="url(#p-cut)">\n${b.join('\n')}\n</g>`,
    label: `合计：${n} 项 · ${m} 组 · ${k} 个参与的上游项目 · ${j} 个 PR 已合并`,
  };
}

// ---------- 输出 ----------
// ---------- 链接：GitHub 里 SVG 内部的链接点不了，一张图只能整张链接一个地址，所以头条按票拆图 ----------
// 跳哪里由 pr 字段决定：merged → 上游主项目；open → 我在上游提的 PR 列表；没写 → 我自己的仓库
const reposUrl = `https://github.com/${login}?tab=repositories`;
function itemHref(p) {
  const r = p.upstream ?? p.repo;
  if (p.pr === 'merged') return `https://github.com/${r}`;
  if (p.pr === 'open') return `https://github.com/${r}/pulls?q=${encodeURIComponent(`is:pr author:${login}`)}`;
  return `https://github.com/${p.repo}`;
}
const parts = [
  ['1-top', { ...secA(), href: itemHref(hero) }],
  ...(headline.length ? secC(headline) : []),
  ...(lines.length ? secD(lines) : []),
  ['4-total', { ...secE([heroV, ...headline, ...lines]), href: data.profile.site || reposUrl }],
];
for (const d of ['assets', 'preview', 'shots']) mkdirSync(at(d), { recursive: true });
// 拆图后旧文件名会残留，先清掉本脚本生成的 f-*.svg
for (const f of readdirSync(at('assets'))) if (/^f-.*\.svg$/.test(f)) unlinkSync(at(`assets/${f}`));
const sizes = new Set();
for (const [n, s] of parts) {
  for (const v of ['light', 'dark']) {
    const out = svg(s.h, s.body, v, s.label, s.defs ?? '', s.anim ?? '');
    writeFileSync(at(`assets/f-${n}-${v}.svg`), out);
    for (const mm of out.matchAll(/font-size="([\d.]+)"/g)) sizes.add(Number(mm[1]));
  }
}
const total = parts.reduce((a, [, s]) => a + s.h, 0);
console.log(`星数来源：${starRes.source}${starRes.changed ? '（缓存已更新）' : '（缓存无变化）'}`);
console.log(`主视觉：${hero.name} ${big}（${useStar ? '星数' : '提交数'}；★${heroV.stars ?? '—'}；合入日期 ${mDate || '—'}）`);
console.log(`头条：${headline.map((i) => `${i.name}(★${i.stars ?? '—'})`).join('、') || '无'}；明细 ${lines.length} 行`);
console.log(`图 ${parts.length} 张（亮暗各一）：${parts.map(([n, s]) => `${n}=${s.h}`).join('  ')}；纸长 ${total}`);
const small = [...sizes].filter((s) => (s * 727) / W < 11);
console.log(`最小字号 ${Math.min(...sizes)} → @727 显示 ${((Math.min(...sizes) * 727) / W).toFixed(1)}px；<11px：${small.join(', ') || '无'}`);
console.log(warnings.length ? `警告 ${warnings.length} 条：\n  ${warnings.join('\n  ')}` : '自检：无警告');

const pic = ([n, s]) => `<a href="${xml(s.href ?? '#')}"><picture><source media="(prefers-color-scheme: dark)" srcset="../assets/f-${n}-dark.svg"><img align="left" width="100%" src="../assets/f-${n}-light.svg" alt="${xml(s.label ?? n)}"></picture></a>`;
const page = at('preview/full-a.html');
// README：和预览页同一段 <p>（同一 <p>、每张显式包 <a>、align=left，实测图缝 0px），图片路径相对仓库根。
// 只覆盖本脚本生成过的 README（带标记）；已有手写 README 时改写到 README.generated.md，不覆盖。
const MARK = '<!-- profile-next：由 scripts/full-a.mjs 生成，手改会被覆盖 -->';
const readme = `${MARK}\n<p>${parts.map(pic).join('').replaceAll('../assets/', 'assets/')}</p>\n`;
const rmPath = existsSync(at('README.md')) && !readFileSync(at('README.md'), 'utf8').startsWith(MARK) ? at('README.generated.md') : at('README.md');
if (!existsSync(rmPath) || readFileSync(rmPath, 'utf8') !== readme) writeFileSync(rmPath, readme);
console.log(`README → ${rmPath.endsWith('generated.md') ? 'README.generated.md（已有手写 README，未覆盖）' : 'README.md'}`);
writeFileSync(page, [
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>满幅版整页</title>',
  "<script>const w=new URLSearchParams(location.search).get('w');if(w)document.documentElement.style.setProperty('--w',w+'px');</script>",
  '<style>body{margin:0;background:#fff}@media (prefers-color-scheme:dark){body{background:#0d1117}}',
  '.box{width:min(var(--w,830px),calc(100vw - 20px));margin:16px 10px}.box p{margin:0}.box img{max-width:100%;border-style:none}</style>',
  `<div class="box"><p>${parts.map(pic).join('')}</p><br clear="all"></div></html>`, '',
].join('\n'));

// ---------- 截图：830 / 727 栏宽 × 亮暗；量图缝 ----------
// GitHub Action 里没有本机 Chrome：SKIP_SHOT=1 时生成完就停，不截图
if (process.env.SKIP_SHOT === '1') { console.log('跳过截图（SKIP_SHOT=1）'); process.exit(0); }
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9351, VW = 900, VH = 3200;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${at('_chrome-profile-fa')}`, `--window-size=${VW},${VH}`, 'about:blank'], { stdio: 'ignore' });
async function connect() {
  let url;
  for (let i = 0; i < 60 && !url; i++) {
    try { url = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* 还没起来 */ }
    if (!url) await sleep(250);
  }
  if (!url) throw new Error('Chrome 没起来');
  const ws = new WebSocket(url);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  return { ws, send };
}
const MEASURE = `new Promise((ok) => { const go = () => Promise.all([...document.images].map((i) => i.decode().catch(() => 0))).then(() => {
  const im = [...document.images]; const r = im.map((i) => i.getBoundingClientRect()); const box = document.querySelector('.box').getBoundingClientRect();
  ok(JSON.stringify({ n: im.length, broken: im.filter((i) => !i.naturalWidth).length, src: im.map((i) => i.currentSrc.split('/').pop()),
    top: r[0].top + scrollY, bottom: r.at(-1).bottom + scrollY, gaps: r.slice(1).map((b, k) => b.top - r[k].bottom), x: box.x, w: box.width }));
}); if (document.readyState === 'complete') go(); else addEventListener('load', go); })`;
try {
  const { ws, send } = await connect();
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
  for (const scheme of ['light', 'dark']) for (const cw of [830, 727]) {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    await send('Page.navigate', { url: `${pathToFileURL(page).href}?w=${cw}` });
    await sleep(5000); // 等动画播完（最晚约 3.9 秒）再量、再截
    const r = await send('Runtime.evaluate', { expression: MEASURE, awaitPromise: true, returnByValue: true });
    const m = JSON.parse(r.result.result.value);
    const wrong = m.src.filter((s) => !s.endsWith(`-${scheme}.svg`)).length;
    const g = m.gaps.length ? `${Math.min(...m.gaps).toFixed(2)}–${Math.max(...m.gaps).toFixed(2)}px` : '无';
    console.log(`[${scheme} @${cw}] 图 ${m.n} 张，坏图 ${m.broken}，图缝 ${g}，纸高 ${(m.bottom - m.top).toFixed(0)}px，配色${wrong ? `选错 ${wrong} 张` : '正确'}`);
    const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: m.x, y: m.top, width: m.w, height: m.bottom - m.top, scale: 1 } });
    writeFileSync(at(`shots/fa-${scheme}-${cw}.png`), Buffer.from(s.result.data, 'base64'));
    console.log(`  → shots/fa-${scheme}-${cw}.png`);
    // 放大核对：第一张票的上缺口、底部锯齿撕口（4 倍）
    if (cw === 830 && headline.length) {
      const k = m.w / W;
      const offOf = (name) => parts.slice(0, parts.findIndex(([n]) => n === name)).reduce((a, [, s]) => a + s.h, 0);
      const ny = m.top + (offOf('2-head-1') + 16) * k;
      const z1 = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: m.x + (TX - 40) * k, y: ny - 24 * k, width: 80 * k, height: 48 * k, scale: 4 } });
      writeFileSync(at(`shots/fa-zoom-notch-${scheme}.png`), Buffer.from(z1.result.data, 'base64'));
      const z2 = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: m.x, y: m.bottom - 36 * k, width: 240 * k, height: 36 * k, scale: 4 } });
      writeFileSync(at(`shots/fa-zoom-cut-${scheme}.png`), Buffer.from(z2.result.data, 'base64'));
      console.log(`  → 放大：shots/fa-zoom-notch-${scheme}.png、shots/fa-zoom-cut-${scheme}.png`);
      if (tornAt != null) {
        const z3 = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: m.x + (L - 8) * k, y: m.top + (offOf(tornAt.name) + tornAt.y - 8) * k, width: (TX + 160 - L) * k, height: 190 * k, scale: 2 } });
        writeFileSync(at(`shots/fa-zoom-torn-${scheme}.png`), Buffer.from(z3.result.data, 'base64'));
      }
      const li = parts.findIndex(([n]) => n === '3-lines');
      if (li > 0) {
        const off = parts.slice(0, li).reduce((a, [, s]) => a + s.h, 0);
        const z4 = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: m.x + 440 * k, y: m.top + (off + 60) * k, width: 420 * k, height: 150 * k, scale: 2 } });
        writeFileSync(at(`shots/fa-zoom-stamp-${scheme}.png`), Buffer.from(z4.result.data, 'base64'));
      }
      console.log(`  → 放大：shots/fa-zoom-torn-${scheme}.png、shots/fa-zoom-stamp-${scheme}.png`);
    }
  }
  ws.close();
} finally {
  chrome.kill();
}
