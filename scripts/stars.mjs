// 星数取数：四级降级——gh api graphql → 匿名 REST（每个仓库 8 秒超时）→ 本地缓存 → 不画星。
// 任何一级失败都不让生成失败；拿不到的仓库不进结果表（不当成 0：0 是「真没人标」，没有是「不知道」）。
// 只在计数变化时改 updatedAt，避免定时任务每天只改时间戳的空提交；缓存只留还在数据里的仓库。
// 改写自 profile/scripts/build.mjs 的 loadStars（原件不动）。
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

function viaGh(repos) {
  const fields = repos.map((r, i) => {
    const [owner, name] = r.split('/');
    return `r${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { stargazerCount }`;
  }).join('\n');
  let raw;
  try {
    raw = execFileSync('gh', ['api', 'graphql', '-f', `query={${fields}}`], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    // 某个仓库被删或被封时 gh 退出码非 0，但 stdout 里其余仓库的数据还在
    raw = e.stdout;
    if (!raw) throw e;
  }
  const j = JSON.parse(raw);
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
  let last = '';
  for (const r of repos) {
    try {
      const res = await fetch(`https://api.github.com/repos/${r}`, {
        headers: { accept: 'application/vnd.github+json', 'user-agent': 'profile-next' },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) { last = `REST ${res.status}`; continue; }
      const j = await res.json();
      if (Number.isInteger(j.stargazers_count)) out[r.toLowerCase()] = j.stargazers_count;
    } catch (e) { last = e.message; }
  }
  if (!Object.keys(out).length) throw new Error(last || 'REST 没返回任何星数');
  return out;
}

// 返回 { stars: {小写 owner/repo: 整数}, records: 缓存条目, source: 来源说明, changed: 缓存是否改写, missing: 这次实时没取到的仓库 }
export async function loadStars(repos, cachePath, now = new Date()) {
  let cache = { version: 1, stars: {} };
  try {
    const c = JSON.parse(readFileSync(cachePath, 'utf8'));
    if (c && typeof c.stars === 'object') cache = c;
  } catch { /* 没有缓存或缓存坏了，当空的 */ }
  let fresh = null;
  let source = '缓存';
  try {
    fresh = viaGh(repos);
    source = 'gh api graphql';
  } catch (e1) {
    try {
      fresh = await viaRest(repos);
      source = '匿名 REST';
    } catch (e2) {
      source = `缓存（gh 失败：${String(e1.message).slice(0, 60)}；REST 失败：${String(e2.message).slice(0, 60)}）`;
    }
  }
  const keep = new Set(repos.map((r) => r.toLowerCase()));
  const stars = Object.fromEntries(Object.entries(cache.stars).filter(([k]) => keep.has(k)));
  const ts = `${now.toISOString().slice(0, 19)}Z`;
  const missing = [];
  for (const k of keep) {
    const n = fresh?.[k];
    if (Number.isInteger(n)) { if (stars[k]?.count !== n) stars[k] = { count: n, updatedAt: ts }; }
    else if (fresh) missing.push(k);
  }
  const next = { version: 1, stars };
  const changed = JSON.stringify(next) !== JSON.stringify(cache);
  if (changed) writeFileSync(cachePath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  return { stars: Object.fromEntries(Object.entries(stars).map(([k, v]) => [k, v.count])), records: stars, source, changed, missing };
}
