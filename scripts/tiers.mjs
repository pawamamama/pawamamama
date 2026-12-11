// 档位逻辑（CONCEPT 第三节）：纯函数，不读写文件，不写死任何项目名。
// 输入 projects.json 数据、星数表、layout 覆盖；输出 { hero, headline, line, hidden, warnings }。

export const HEADLINE_MAX = 3;   // 头条软上限：超了照样显示，但警告
export const HEADLINE_STARS = 100;
export const HEADLINE_FILL = 10;  // 头条不满名额时，补位项目的最低星数

// 关系推导（与现行版 parts.mjs 的 relation 一致）
export function relation(p, login) {
  if (p.role === 'learning') return '学习';
  const own = p.repo.toLowerCase().startsWith(`${login.toLowerCase()}/`);
  if (own && p.upstream) return '上游重写';
  if (own) return '自建';
  return '参与';
}

const key = (s) => String(s).trim().toLowerCase();

// stars: { 'owner/repo'（小写）: 整数 }；拿不到的项目不在表里（不当成 0）
export function assignTiers(data, stars, layout = {}, { lastHero = null } = {}) {
  const login = data.profile.login;
  const warnings = [];
  const byName = new Map(data.projects.map((p) => [key(p.name), p]));
  const starOf = (p) => stars[p.repo.toLowerCase()];
  const desc = (a, b) => (starOf(b) ?? -1) - (starOf(a) ?? -1);
  const find = (field, name) => {
    const p = byName.get(key(name));
    if (!p) warnings.push(`${field} 里的「${name}」在 projects.json 找不到，已忽略`);
    return p;
  };

  // 1. hide
  const hidden = new Set((layout.hide ?? []).map((n) => find('hide', n)).filter(Boolean));
  const pool = data.projects.filter((p) => !hidden.has(p));

  // 2. hero：先看手动指定，不成立就退回自动规则
  // 自动主视觉：先选提交数最多的主力维护项目（stat 里的「+N 个提交」）；没有就退回「已合并 PR 里星数最高的」
  const commitsOf = (p) => Number(/\+?(\d+)\s*个提交/.exec(p.stat ?? '')?.[1] ?? NaN);
  const autoHero = () => pool.filter((p) => p.role === 'maintainer' && Number.isFinite(commitsOf(p))).sort((a, b) => commitsOf(b) - commitsOf(a))[0]
    ?? pool.filter((p) => p.pr === 'merged' && starOf(p) != null).sort(desc)[0] ?? null;
  let hero = null;
  if (layout.hero) {
    const p = find('hero', layout.hero);
    if (p && hidden.has(p)) warnings.push(`hero「${layout.hero}」同时在 hide 里，退回自动规则`);
    else if (p && starOf(p) == null) warnings.push(`hero「${layout.hero}」星数拿不到，退回自动规则`);
    else if (p) hero = p;
  }
  if (!hero) {
    hero = autoHero();
    if (!hero) warnings.push('没有可做 hero 的项目（需要已合并 PR 且星数可得），B 区将不画');
    else if (lastHero && key(lastHero) !== key(hero.name)) warnings.push(`自动 hero 变了：${lastHero} → ${hero.name}`);
  }

  // 3. headline：pin 在前（按 pin 顺序），再接自动选出的
  const rest = pool.filter((p) => p !== hero);
  const pinned = [];
  for (const n of layout.pin ?? []) {
    const p = find('pin', n);
    if (!p) continue;
    if (p === hero) { warnings.push(`pin「${n}」已是 hero，不重复做头条`); continue; }
    if (hidden.has(p)) { warnings.push(`pin「${n}」同时在 hide 里，按 hide 处理`); continue; }
    if (!pinned.includes(p)) pinned.push(p);
  }
  // 头条自动规则：除学习仓库外，按星数从高到低（星数拿不到的不进头条）
  const autoPick = rest.filter((p) => !pinned.includes(p) && p.role !== 'learning' && starOf(p) != null).sort(desc);
  // pin 超名额照样全收并警告；自动的只补到名额为止，超出降为 line（并说出来）
  const room = Math.max(0, HEADLINE_MAX - pinned.length);
  const headline = [...pinned, ...autoPick.slice(0, room)];
  if (pinned.length) for (const p of autoPick.slice(room).filter((q) => (starOf(q) ?? 0) > Math.min(...headline.map((h) => starOf(h) ?? 0)))) warnings.push(`「${p.name}」够头条条件，但名额被 pin 占满，降为明细行`);
  // 补位：不满名额时，从剩下的非学习项目里按星数补（≥ HEADLINE_FILL）
  if (headline.length < HEADLINE_MAX) {
    const fill = rest.filter((p) => !headline.includes(p) && p.role !== 'learning' && (starOf(p) ?? 0) >= HEADLINE_FILL).sort(desc);
    headline.push(...fill.slice(0, HEADLINE_MAX - headline.length));
  }
  if (pinned.length > HEADLINE_MAX) warnings.push(`headline 有 ${pinned.length} 个，超过软上限 ${HEADLINE_MAX}`);

  // 4. line：其余，按分组顺序、组内星数降序
  for (const p of pool) if (p !== hero && starOf(p) == null) warnings.push(`「${p.name}」星数拿不到，不画星`);
  const roleOrder = data.roles.map((r) => r.id);
  const line = rest.filter((p) => !headline.includes(p))
    .sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role) || desc(a, b));

  // 5. 批注：layout.notes 优先，回退 projects.json 的 note 字段；空串视为没有
  const notes = Object.fromEntries(Object.entries(layout.notes ?? {}).map(([n, v]) => [key(n), v]));
  for (const n of Object.keys(layout.notes ?? {})) find('notes', n);
  const noteOf = (p) => (notes[key(p.name)] ?? p.note ?? '').trim() || null;

  const view = (p, tier) => ({ tier, name: p.name, repo: p.repo, role: p.role, rel: relation(p, login), stars: starOf(p) ?? null, note: noteOf(p) });
  return {
    hero: hero ? view(hero, 'hero') : null,
    headline: headline.map((p) => view(p, 'headline')),
    line: line.map((p) => view(p, 'line')),
    hidden: [...hidden].map((p) => p.name),
    warnings,
  };
}
