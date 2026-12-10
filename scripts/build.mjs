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
// 一次 graphql 拿完星数和最近推送时间（排序要用），不额外多发请求
async function viaGh(repos) {
  const fields = repos.map((r, i) => {
    const [owner, name] = r.split('/');
    return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { stargazerCount pushedAt }`;
  }).join('\n');
  const { stdout } = await run('gh', ['api', 'graphql', '-f', `query={${fields}}`], { timeout: 30000 });
  const j = JSON.parse(stdout);
  const out = {};
  repos.forEach((r, i) => {
    const n = j?.data?.[`r${i}`]?.stargazerCount;
    if (Number.isInteger(n)) out[r.toLowerCase()] = { stars: n, pushedAt: j?.data?.[`r${i}`]?.pushedAt ?? null };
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
    if (Number.isInteger(j.stargazers_count)) out[r.toLowerCase()] = { stars: j.stargazers_count, pushedAt: j.pushed_at ?? null };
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
  // 缓存里只留还在数据里的仓库，项目删掉后不留残条
  const keep = new Set(repos.map((r) => r.toLowerCase()));
  const stars = Object.fromEntries(Object.entries(cache.stars).filter(([k]) => keep.has(k)));
  if (fresh) {
    for (const [k, v] of Object.entries(fresh)) {
      const old = stars[k];
      // 只在计数变化时改时间戳，避免每天只改时间戳的空提交
      if (!old || old.count !== v.stars) stars[k] = { count: v.stars, updatedAt: now };
    }
  }
  const next = { version: 1, stars };
  if (JSON.stringify(next) !== JSON.stringify(cache)) {
    await writeFile(cachePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  }
  // info 给排序用：星数取缓存（降级时也有），推送时间只有实时取到才有
  const info = Object.fromEntries(Object.entries(stars).map(([k, v]) => [k, {
    stars: v.count,
    pushedAt: fresh?.[k]?.pushedAt ?? null,
  }]));
  return { map: Object.fromEntries(Object.entries(stars).map(([k, v]) => [k, v.count])), info, source, stars };
}

// ---------- 数据校验 ----------
// 在取数、生成之前先查一遍。role 拼错的项目会被 grouped() 静默丢掉，生成照样成功、
// 存根却还把它算进「N 项」——所以这里直接停下，把出问题的项目逐条列出来。
function validateProjects() {
  const roleIds = new Set(L.data.roles.map((r) => r.id));
  const errors = [];
  L.data.projects.forEach((p, i) => {
    const at = `第 ${i + 1} 项「${p.name ?? '(没有 name)'}」`;
    if (!p.name) errors.push(`${at}：缺 name`);
    if (typeof p.repo !== 'string' || !/^[^/\s]+\/[^/\s]+$/.test(p.repo)) errors.push(`${at}：repo 必须是 owner/name 形式，现在是 ${JSON.stringify(p.repo)}`);
    if (!roleIds.has(p.role)) errors.push(`${at}：role「${p.role}」不在 roles 里（可选：${[...roleIds].join(' / ')}）`);
    if (typeof p.summary !== 'string' || !p.summary.trim()) errors.push(`${at}：缺 summary`);
    if (p.pr != null && p.pr !== 'merged' && p.pr !== 'open') errors.push(`${at}：pr 只能是 "merged" 或 "open"，现在是 ${JSON.stringify(p.pr)}`);
  });
  if (errors.length) {
    console.error(`data/projects.json 有 ${errors.length} 处错误，没有生成任何文件：`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
}
validateProjects();

// ---------- 数据 ----------
const total = L.data.projects.length;
const repos = [...new Set(L.data.projects.map((p) => p.repo))];
const { map: starMap, info: repoInfo, source: starSource, stars: starRecords } = await loadStars(repos);
// 组内排序：星数多的在前，0 星的按最近推送时间
const groups = L.grouped().map((role) => ({ ...role, items: L.rankItems(role.items, repoInfo) }));
const list = L.projectList(groups);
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

// 存根汇总：只写能从数据算准的数，不写 PR 数（projects.json 里对不上）；计数为 0 的项不写
const count = (fn) => L.data.projects.filter(fn).length;
const summary = [
  `${total} 项`,
  `${groups.length} 组`,
  count((p) => p.status === 'archived') && `${count((p) => p.status === 'archived')} 个已停更`,
  count((p) => p.role === 'contributor') && `${count((p) => p.role === 'contributor')} 个给了别人`,
].filter(Boolean).join(' · ');

// ---------- 链接 ----------
// 跳哪里由数据里的 pr 字段决定，不靠猜「这个 fork 是为了 PR 还是独立项目」：
//   pr: 'merged' → 上游主项目（东西已经合进去了，看结果）
//   pr: 'open'   → 我在上游提的 PR 列表（还没合，看 PR）
//   没写 pr      → 我自己的仓库（自建 / 上游重写 / 学习）
const itemHref = (p) => {
  if (p.pr === 'merged') return `https://github.com/${p.upstream ?? p.repo}`;
  if (p.pr === 'open') return `https://github.com/${p.upstream ?? p.repo}/pulls?q=is%3Apr+author%3A${L.LOGIN}`;
  return `https://github.com/${p.repo}`;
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
      card = P.groupCard({ role: e.role, phase: y });
    } else if (e.kind === 'item') {
      card = P.itemCard({ p: e.p, index: e.index, lead: e.lead, variant, phase: y, count: countOf(e.p) });
    } else {
      card = P.stubCard({ phase: y, summary, total, date: editionDate });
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

// README 里只有这一个 <p>：标题、介绍、链接、生成说明都印在海报里了，
// 上下再放文字会和「一张纸」的样子打架，而且会多出上下边距。
const readme = `${snippet}\n`;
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
const paperH = checks.at(-1).y + checks.at(-1).h;
console.log(`时间轴：打印头 ${P.FIRST_CARD}s 进纸，匀速 ${P.HEAD_SPEED}px/s，${(P.headAt(paperH)).toFixed(2)}s 打到纸底`);
for (const c of checks.filter((x) => x.base.startsWith('item-'))) {
  const star = c.starLeft == null ? '无星' : `星标左沿 ${c.starLeft.toFixed(0)} / REL 右沿 ${c.relRight.toFixed(0)}`;
  console.log(`  ${c.base.padEnd(34)} h=${c.h} 说明 ${c.sumLines} 行 | ${star}${c.relDroppedLang ? ' | REL 去掉了语言' : ''}`);
}
console.log('已写入 README.md 和 assets/*.svg');
