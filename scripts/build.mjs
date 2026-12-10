// 从 data/projects.json 生成个人页 README 和 36 张 SVG（海报 2 + 分组标题 10 + 项目卡 22 + 存根 2）
// 用法：node scripts/build.mjs
import { readFile, writeFile, mkdir, access, readdir, unlink } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './lib.mjs';
import * as P from './parts.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const assetsDir = resolve(root, 'assets');
const cachePath = resolve(assetsDir, 'stars-cache.json');
const run = promisify(execFile);

// ---------- star 取数：四级降级，任何一级失败都不能让生成失败 ----------
async function viaGh(repos) {
  const fields = repos.map((r, i) => {
    const [owner, name] = r.split('/');
    return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { stargazerCount }`;
  }).join('\n');
  const { stdout } = await run('gh', ['api', 'graphql', '-f', `query={${fields}}`], { timeout: 30000 });
  const j = JSON.parse(stdout);
  const out = {};
  repos.forEach((r, i) => {
    const n = j?.data?.[`r${i}`]?.stargazerCount;
    if (Number.isInteger(n)) out[r.toLowerCase()] = n;
  });
  if (!Object.keys(out).length) throw new Error('graphql 没返回任何星数');
  return out;
}

async function viaRest(repos) {
  const out = {};
  for (const r of repos) {
    const res = await fetch(`https://api.github.com/repos/${r}`, {
      headers: { accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`REST ${res.status}`);
    const j = await res.json();
    if (Number.isInteger(j.stargazers_count)) out[r.toLowerCase()] = j.stargazers_count;
  }
  return out;
}

async function readCache() {
  try {
    const c = JSON.parse(await readFile(cachePath, 'utf8'));
    if (c && typeof c.stars === 'object') return c;
  } catch { /* 没有缓存或缓存坏了，当空的 */ }
  return { version: 1, stars: {} };
}

async function loadStars(repos) {
  const cache = await readCache();
  let fresh = null;
  let source = '缓存';
  try {
    fresh = await viaGh(repos);
    source = 'gh api graphql';
  } catch (e1) {
    try {
      fresh = await viaRest(repos);
      source = '匿名 REST';
    } catch (e2) {
      console.log(`star 取数降级到缓存：gh 失败（${e1.message.slice(0, 80)}），REST 失败（${e2.message.slice(0, 80)}）`);
    }
  }
  const now = `${new Date().toISOString().slice(0, 19)}Z`;
  const stars = { ...cache.stars };
  if (fresh) {
    for (const [k, v] of Object.entries(fresh)) {
      const old = stars[k];
      // 只在计数变化时改时间戳，避免每天只改时间戳的空提交
      if (!old || old.count !== v) stars[k] = { count: v, updatedAt: now };
    }
  }
  const next = { version: 1, stars };
  if (JSON.stringify(next) !== JSON.stringify(cache)) {
    await writeFile(cachePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  }
  return { map: Object.fromEntries(Object.entries(stars).map(([k, v]) => [k, v.count])), source, stars };
}

// ---------- 数据 ----------
const list = L.projectList();
const groups = L.grouped();
const total = L.data.projects.length;
const repos = [...new Set(list.map(({ p }) => p.repo))];
const { map: starMap, source: starSource, stars: starRecords } = await loadStars(repos);
// 没取到就是 null：不画星、不写 0（0 是「真的没人标」，null 是「不知道」）
const countOf = (p) => {
  const v = starMap[p.repo.toLowerCase()];
  return Number.isInteger(v) ? v : null;
};

// 存根上印的日期：星数缓存里最新的 updatedAt 的日期部分
const editionDate = Object.values(starRecords)
  .map((r) => r?.updatedAt)
  .filter((s) => typeof s === 'string')
  .sort()
  .at(-1)?.slice(0, 10) ?? P.EDITION_DATE;

// 存根汇总：只写能从数据算准的数，不写 PR 数（projects.json 里对不上）
const summary = `${total} 项 · ${groups.length} 组 · ${L.data.projects.filter((p) => p.status === 'archived').length} 个已停更 · ${L.data.projects.filter((p) => p.role === 'contributor').length} 个给了别人`;

// ---------- 链接 ----------
// 自己的项目链仓库；参与 / 正在补的链到「我在上游提的 PR」列表
const itemHref = (p) => {
  const rel = P.relation(p);
  if (rel === '自建' || rel === '上游重写' || rel === '学习') return `https://github.com/${p.repo}`;
  return `https://github.com/${p.upstream ?? p.repo}/pulls?q=is%3Apr+author%3A${L.LOGIN}`;
};

// ---------- 图的顺序：海报 → 每组（分组条 + 该组项目卡）→ 存根 ----------
const entries = [{ kind: 'poster', base: 'poster', href: L.data.profile.site, alt: '抬头 · 介绍 · 贡献蛇' }];
for (const role of groups) {
  const mine = list.filter((e) => e.role.id === role.id);
  const first = mine[0].index;
  entries.push({ kind: 'group', base: `group-${role.id}`, href: itemHref(mine[0].p), alt: `${role.title} · ${role.command}`, role, first });
  for (const e of mine) {
    entries.push({
      kind: 'item',
      base: `item-${e.slug}`,
      href: itemHref(e.p),
      alt: `${String(e.index + 1).padStart(2, '0')} ${e.p.name}：${e.p.summary}`,
      ...e,
      lead: e.index === first,
    });
  }
}
entries.push({ kind: 'stub', base: 'stub', href: L.data.profile.site, alt: `存根 · ${summary}` });

// ---------- 生成 ----------
await mkdir(assetsDir, { recursive: true });

// 清掉 assets/ 下所有生成的 SVG，避免改名后残留没人引用的图。
// snake*.svg 由 snake Action 每天生成，绝不能碰；stars-cache.json 不是 SVG，不在删除范围。
const stale = (await readdir(assetsDir)).filter((f) => f.endsWith('.svg') && !/^snake.*\.svg$/.test(f));
for (const f of stale) await unlink(resolve(assetsDir, f));

const checks = [];
for (const variant of ['light', 'dark']) {
  let y = 0;
  for (const e of entries) {
    let card;
    if (e.kind === 'poster') {
      card = P.posterCard({ variant, phase: y, total, sections: groups.length });
    } else if (e.kind === 'group') {
      // 分组条是预印的：第 1 条 0.3s 出现，其余比该组第 1 张卡早 0.3s
      card = P.groupCard({ role: e.role, phase: y, delay: e.first === 0 ? 0.3 : P.cardDelay(e.first) - 0.3 });
    } else if (e.kind === 'item') {
      card = P.itemCard({ p: e.p, index: e.index, lead: e.lead, variant, phase: y, count: countOf(e.p) });
    } else {
      card = P.stubCard({ phase: y, delay: P.cardDelay(total - 1) + P.SWEEP - 0.3, summary, total, date: editionDate });
    }
    await writeFile(resolve(assetsDir, `${e.base}-${variant}.svg`), P.doc({ ...card, variant }), 'utf8');
    if (variant === 'light') checks.push({ base: e.base, y, h: card.h, ...card.chk });
    y += card.h;
  }
}

// ---------- README ----------
// 每张图都显式包 <a>（裸 <img> 会被 GitHub 自动包成「点开原图」），
// 全部在同一个 <p> 里、每张带 align="left"：实测只有这种写法图缝是 0px。
const snippet = `<p>${entries.map((e) => `<a href="${e.href}"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/${e.base}-dark.svg"><img src="assets/${e.base}-light.svg" width="100%" align="left" alt="${L.xml(e.alt)}"></picture></a>`).join('')}</p>`;

const readme = [
  `# ${L.LOGIN}`,
  '',
  L.data.profile.intro,
  '',
  snippet,
  '',
  `[个人网站](${L.data.profile.site}) · [GitHub](${L.data.profile.github})`,
  '',
  '---',
  '',
  '本页由 [`data/projects.json`](data/projects.json) 生成。改完数据运行 `node scripts/build.mjs`，GitHub 上的 Action 也会自动跑。',
  '',
].join('\n');
await writeFile(resolve(root, 'README.md'), readme, 'utf8');

// ---------- 给网站留一份生成副本（本地工作区才有） ----------
const siteDir = resolve(root, '../site/data');
try {
  await access(siteDir);
  await writeFile(resolve(siteDir, 'projects.json'), `${JSON.stringify(L.data, null, 2)}\n`, 'utf8');
} catch { /* 在个人页仓库里没有 site/，跳过 */ }

// ---------- 自检输出 ----------
const files = (await readdir(assetsDir)).filter((f) => f.endsWith('.svg') && !/^snake/.test(f));
const bad = P.dotsOutsideStar();
console.log(`star 来源：${starSource}；存根日期：${editionDate}`);
console.log(`生成 ${files.length} 个 SVG；整张纸高 ${checks.at(-1).y + checks.at(-1).h}px`);
console.log(`点阵星越界的点：${bad.length ? bad.join('、') : '无'}`);
console.log(`时间轴：第 1 张卡 ${P.FIRST_CARD}s 开始，每张 ${P.CARD_STEP}s，最后一张 ${P.cardDelay(total - 1) + P.SWEEP}s 打完`);
for (const c of checks.filter((x) => x.base.startsWith('item-'))) {
  const star = c.starLeft == null ? '无星' : `星标左沿 ${c.starLeft.toFixed(0)} / REL 右沿 ${c.relRight.toFixed(0)}`;
  console.log(`  ${c.base.padEnd(34)} h=${c.h} 说明 ${c.sumLines} 行 | ${star}${c.relDroppedLang ? ' | REL 去掉了语言' : ''}`);
}
console.log('已写入 README.md 和 assets/*.svg');
