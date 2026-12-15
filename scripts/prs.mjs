// 自动拉「我提的 PR」的合并 / 待审数量，写到 data/prs.json，供 full-a.mjs 覆盖手写的 pr / stat。
// 为什么需要：定时任务只按 projects.json 生成页面，不会查 PR 状态，PR 合并后页面会一直停在「待审」。
//  - 只统计别人的仓库（repo / upstream 的 owner 不是自己）：自己的仓库没有「贡献给上游」这回事
//  - 用 gh pr list -R 逐个仓库查（REST，不依赖搜索索引；Actions 里 search 偶发返回空的坑绕开）
//  - 每个跟踪仓库都写一条（0/0 也写），页面才知道「这个仓库现在真的没有 PR」
//  - 键名排序 + 不写时间戳：内容没变就不改文件，配合 workflow 的「有变化才提交」保持幂等
//  - 某个仓库拉取失败：沿用旧值并打 ::warning::；全部失败才让这步失败（页面别拿空数据去覆盖）
// 读：data/projects.json、旧的 data/prs.json
// 写：data/prs.json
// 用法：node scripts/prs.mjs（CI 里由 build.yml 在生成前跑）
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (p) => resolve(ROOT, p);
const data = JSON.parse(readFileSync(at('data/projects.json'), 'utf8'));
const login = data.profile.login;
const file = at('data/prs.json');
const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { repos: {} };

// 跟踪的仓库：别人的仓库才可能有「我提的 PR」
const tracked = [];
for (const p of data.projects) {
  const repo = p.upstream ?? p.repo;
  if (repo.split('/')[0].toLowerCase() === login.toLowerCase()) continue;
  if (!tracked.includes(repo)) tracked.push(repo);
}

const listPrs = (repo) => JSON.parse(execFileSync('gh', [
  'pr', 'list', '-R', repo, '--author', login, '--state', 'all',
  '--limit', '200', '--json', 'number,state,mergedAt',
], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] }));

const repos = {};
const failed = [];
for (const repo of tracked) {
  const key = repo.toLowerCase();
  try {
    const list = listPrs(repo);
    const mergedList = list.filter((x) => x.state === 'MERGED');
    let merged = mergedList.length;
    const prev = old.repos?.[key];
    // PR 合并不可能回退：自动数比旧值少，多半是拉取异常（仓库改名、接口抖动），保留旧值
    if (prev && merged < prev.merged) {
      console.error(`::warning::${repo} 已合并数 ${merged} 少于上次的 ${prev.merged}，保留旧值`);
      merged = prev.merged;
    }
    const latest = mergedList.map((x) => (x.mergedAt ?? '').slice(0, 10)).sort().at(-1);
    repos[key] = {
      merged,
      open: list.filter((x) => x.state === 'OPEN').length,
      ...(latest ? { latestMergedAt: latest } : {}),
    };
  } catch (e) {
    failed.push(repo);
    console.error(`::warning::拉取 ${repo} 的 PR 失败：${String(e.message).split('\n')[0]}`);
    if (old.repos?.[key]) repos[key] = old.repos[key];
  }
}

if (failed.length && !Object.keys(repos).length) {
  console.error('::error::所有仓库都拉取失败，本次不改写 data/prs.json，页面沿用上次的数据');
  process.exit(1);
}

const sorted = Object.fromEntries(Object.entries(repos).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const out = `${JSON.stringify({ version: 1, repos: sorted }, null, 2)}\n`;
if (!existsSync(file) || readFileSync(file, 'utf8') !== out) {
  writeFileSync(file, out);
  console.log('data/prs.json 已更新');
} else {
  console.log('data/prs.json 无变化');
}
console.log(Object.entries(sorted).map(([k, v]) => `  ${k}：合并 ${v.merged} · 待审 ${v.open}`).join('\n'));