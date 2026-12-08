// 从 data/projects.json 生成 README 和亮/暗两版终端卡片
// 用法：node scripts/build.mjs
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const dataPath = resolve(root, 'data/projects.json');
const data = JSON.parse(await readFile(dataPath, 'utf8'));

const MONO = "'JetBrains Mono','Cascadia Mono',Consolas,'Microsoft YaHei','PingFang SC',monospace";
const W = 880;
const PAD = 32;

const themes = {
  light: {
    bg: '#F7F8F2', frame: '#3A4A5C', bar: '#DDEBD9', ink: '#2B2F36',
    soft: '#686F78', line: '#C9CFC4', red: '#C8323C', blue: '#2A4FBF',
  },
  dark: {
    bg: '#1E242B', frame: '#11161B', bar: '#273038', ink: '#E8E6DC',
    soft: '#9AA3A0', line: '#39434C', red: '#FF7A85', blue: '#8FB0FF',
  },
};

const xml = (s) => String(s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;');

const md = (s) => String(s)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replace(/([\[\]])/g, '\\$1');

// 粗略按“中文 1 格、西文 0.55 格”折行，够 SVG 卡片用
function wrap(text, maxUnits) {
  const out = [];
  let line = '';
  let used = 0;
  for (const ch of String(text)) {
    const u = /[⺀-鿿豈-﫿＀-￯]/.test(ch) ? 1 : 0.55;
    if (used + u > maxUnits && line) {
      const cut = line.lastIndexOf(' ');
      if (cut > 8) {
        out.push(line.slice(0, cut));
        line = line.slice(cut + 1);
        used = [...line].reduce((n, c) => n + (/[⺀-鿿]/.test(c) ? 1 : 0.55), 0);
      } else {
        out.push(line);
        line = '';
        used = 0;
      }
    }
    line += ch;
    used += u;
  }
  if (line.trim()) out.push(line.trimEnd());
  return out;
}

function grouped() {
  return data.roles
    .map((role) => ({ ...role, items: data.projects.filter((p) => p.role === role.id) }))
    .filter((role) => role.items.length > 0);
}

function readme() {
  const groups = grouped();
  const lines = [
    '<div align="center">',
    '',
    `# ${md(data.profile.login)}`,
    '',
    md(data.profile.intro),
    '',
    '<picture>',
    '  <source media="(prefers-color-scheme: dark)" srcset="assets/terminal-dark.svg">',
    '  <img src="assets/terminal-light.svg" alt="pawamamama 的项目终端卡片" width="880">',
    '</picture>',
    '',
    `[个人网站](${data.profile.site}) · [GitHub](${data.profile.github})`,
    '',
    '</div>',
    '',
  ];

  for (const role of groups) {
    lines.push(`## ${role.title}`, '');
    for (const p of role.items) {
      const flags = [p.lang, p.stat].filter(Boolean).join(' · ');
      lines.push(`- **[${md(p.name)}](https://github.com/${p.repo})**${flags ? ` · ${flags}` : ''}`);
      lines.push(`  ${md(p.summary)}  `);
      const links = [];
      if (p.upstream) links.push(`[上游](https://github.com/${p.upstream})`);
      if (p.upstream || !p.repo.startsWith(`${data.profile.login}/`)) {
        const repo = p.upstream ?? p.repo;
        links.push(`[我的 PR](https://github.com/${repo}/pulls?q=is%3Apr+author%3A${data.profile.login})`);
      }
      if (links.length) lines.push(`  ${links.join(' · ')}  `);
      lines.push('');
    }
  }

  lines.push('---', '', '本页由 [`data/projects.json`](data/projects.json) 生成。改完数据运行 `node scripts/build.mjs`，GitHub 上的 Action 也会自动跑。', '');
  return lines.join('\n');
}

function svg(themeName) {
  const t = themes[themeName];
  const groups = grouped();
  const body = [];
  let y = 82;

  const text = (x, ty, s, o = {}) => {
    const {
      size = 13, fill = t.ink, weight = 400, anchor = 'start', opacity = 1,
    } = o;
    body.push(`<text x="${x}" y="${ty}" font-family="${MONO}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" opacity="${opacity}">${xml(s)}</text>`);
  };

  for (const line of wrap(data.profile.intro, 64)) {
    text(PAD, y, line, { size: 14, fill: t.soft });
    y += 20;
  }
  y += 6;

  for (const role of groups) {
    y += 24;
    body.push(`<line x1="${PAD}" y1="${y - 17}" x2="${W - PAD}" y2="${y - 17}" stroke="${t.line}" stroke-dasharray="3 6" opacity=".7"/>`);
    text(PAD, y, `# ${role.title}`, { size: 12, fill: t.soft });
    y += 8;

    for (const p of role.items) {
      y += 26;
      text(PAD, y, p.name, { size: 15, weight: 700 });
      text(W - PAD, y, p.lang ?? '', { size: 12, fill: t.soft, anchor: 'end' });
      y += 19;
      text(PAD, y, p.stat ?? '', {
        size: 12, weight: 700,
        fill: p.status === 'archived' ? t.red : t.ink,
      });
      y += 18;
      for (const line of wrap(p.summary, 64)) {
        text(PAD, y, line, { size: 12, fill: t.soft });
        y += 17;
      }
      if (p.upstream) {
        y += 15;
        text(PAD, y, `上游 ${p.upstream}`, { size: 11, fill: t.blue });
      }
      y += 10;
    }
  }

  y += 26;
  body.push(`<line x1="${PAD}" y1="${y - 16}" x2="${W - PAD}" y2="${y - 16}" stroke="${t.line}" stroke-dasharray="3 6" opacity=".7"/>`);
  text(PAD, y, `由 data/projects.json 生成 · ${data.projects.length} 个项目`, { size: 11, fill: t.soft });
  text(W - PAD, y, data.profile.site.replace(/^https?:\/\//, ''), { size: 11, fill: t.soft, anchor: 'end' });
  const height = y + 30;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="img" aria-label="pawamamama 的项目终端卡片">
<title>pawamamama 的项目</title>
<desc>${xml(data.profile.intro)}</desc>
<rect width="${W}" height="${height}" rx="14" fill="${t.bg}" stroke="${t.frame}" stroke-width="2"/>
<path d="M0 14a14 14 0 0 1 14-14h852a14 14 0 0 1 14 14v34H0z" fill="${t.bar}"/>
<circle cx="22" cy="24" r="5" fill="#C8323C"/><circle cx="39" cy="24" r="5" fill="#E0A33A"/><circle cx="56" cy="24" r="5" fill="#4E9E63"/>
<text x="${PAD}" y="29" font-family="${MONO}" font-size="12" fill="${t.soft}">${xml(data.profile.login)}@desk — ~/projects</text>
<text x="${W - PAD}" y="29" font-family="${MONO}" font-size="12" fill="${t.soft}" text-anchor="end">${data.projects.length} 项</text>
${body.join('\n')}
</svg>
`;
}

await mkdir(resolve(root, 'assets'), { recursive: true });
await writeFile(resolve(root, 'README.md'), readme(), 'utf8');
await writeFile(resolve(root, 'assets/terminal-light.svg'), svg('light'), 'utf8');
await writeFile(resolve(root, 'assets/terminal-dark.svg'), svg('dark'), 'utf8');

// 本地工作区里给网站留一份生成副本；在个人页仓库里没有 site/ 就跳过
const siteDir = resolve(root, '../site/data');
try {
  await access(siteDir);
  await writeFile(resolve(siteDir, 'projects.json'), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  console.log('已写入 README.md、两张 SVG，并同步 site/data/projects.json');
} catch {
  console.log('已写入 README.md 和两张 SVG');
}
