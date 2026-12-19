// ─────────────────────────────────────────────────────────────────────
//  The sitemap — where everything is and what it is for, built from the code
//  itself so it never goes stale:
//    • API routes  — read from app.js (where each router is mounted) and the
//                    route files (method, path, guards, the comment above it)
//    • models      — every mongoose model with its fields and header comment
//    • services    — the header comment of each services/*.js file
//    • AI tools    — every MCP tool (name, title, who sees it)
//    • pages       — the website's pages (services/sitemapPages.js, by hand)
//
//  Used by the get_sitemap AI tool and by `npm run sitemap` (→ SITEMAP.md).
// ─────────────────────────────────────────────────────────────────────
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const lines = (s) => s.split(/\r?\n/);

// The first block of // comments in a file (its "header"), as one paragraph.
function header(src) {
  const out = [];
  for (const l of lines(src).slice(0, 40)) {
    const m = l.match(/^\s*\/\/\s?(.*)$/);
    if (m) { if (!/^[─═\-\s]*$/.test(m[1])) out.push(m[1].trim()); }
    else if (out.length) break;
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

// ── API routes ──────────────────────────────────────────────────────
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const MODULE_GUARDS = { training: 'module:training', fame: 'module:hallOfFame', studentApp: 'module:studentApp', ai: 'module:ai', placement: 'module:placement', fameOnly: null };   // fameOnly only guards the public Hall of Fame parts

// app.js: app.use('/api/x', guard, require('./routes/file')[.prop])
function mounts() {
  const src = read('app.js');
  const out = [];
  const rx = /app\.use\(\s*'([^']+)'\s*,\s*([^;]*?)require\('\.\/routes\/([\w-]+)'\)(?:\.(\w+))?\s*\)/g;
  let m;
  while ((m = rx.exec(src))) {
    const guards = m[2].split(',').map(s => s.trim()).filter(Boolean).map(g => g in MODULE_GUARDS ? MODULE_GUARDS[g] : g).filter(Boolean);
    out.push({ prefix: m[1], file: m[3], prop: m[4] || null, guards });
  }
  return out;
}

// One route file → which router variable each export name is, and every route on each router.
function parseRouteFile(file) {
  const src = read(`routes/${file}.js`);
  const L = lines(src);
  const exportsMap = {};                          // export name ('' = default) → variable
  let m;
  const def = src.match(/module\.exports\s*=\s*(\w+)\s*;/);
  if (def) exportsMap[''] = def[1];
  const obj = src.match(/module\.exports\s*=\s*\{([^}]*)\}/);
  if (obj) for (const part of obj[1].split(',')) {
    const [k, v] = part.split(':').map(s => s.trim());
    if (k) exportsMap[k] = v || k;
  }
  const propRx = /module\.exports\.(\w+)\s*=\s*(\w+)/g;
  while ((m = propRx.exec(src))) exportsMap[m[1]] = m[2];
  if (exportsMap.router && !exportsMap['']) exportsMap[''] = exportsMap.router;

  const routes = [];
  const routeRx = new RegExp(`^\\s*(\\w+)\\.(${METHODS.join('|')})\\(\\s*['\`]([^'\`]+)['\`]\\s*,?(.*)$`);
  L.forEach((line, i) => {
    const r = line.match(routeRx);
    if (!r) return;
    // the comment block right above
    const c = [];
    for (let j = i - 1; j >= 0 && j > i - 12; j--) {
      const cm = L[j].match(/^\s*\/\/\s?(.*)$/);
      if (!cm) break;
      if (/^[─═\-\s]*$/.test(cm[1]) || /^──/.test(cm[1].trim())) break;   // a section divider ends the block
      c.unshift(cm[1].trim());
    }
    // "GET /api/x?a=1  (admin) — what it does" → "(admin) — what it does (query: a=1)"
    let purpose = c.join(' ').replace(/\s+/g, ' ').trim();
    const head = purpose.match(/^(GET|POST|PUT|PATCH|DELETE)\s+(\/\S*)\s*(.*)$/i);
    if (head) {
      const q = head[2].includes('?') ? head[2].split('?')[1] : '';
      purpose = [head[3].replace(/^[—–-]\s*/, ''), q ? `(query: ${q})` : ''].filter(Boolean).join(' ').trim();
    }
    const guards = (r[4].match(/\b(protect|superadminOnly|noCotrainer|placementStaff|studentAuth|studentProtect|restrictTo\([^)]*\)|staffOnly|ownerOnly|platformOwner\w*)\b/g) || []);
    routes.push({ router: r[1], method: r[2].toUpperCase(), sub: r[3], line: i + 1, purpose, guards });
  });
  return { exportsMap, routes };
}

let apiCache = null;
function apiRoutes() {
  if (apiCache) return apiCache;
  const out = [];
  const parsed = {};
  for (const mt of mounts()) {
    const p = parsed[mt.file] || (parsed[mt.file] = parseRouteFile(mt.file));
    const variable = p.exportsMap[mt.prop || ''] || (mt.prop ? null : 'router');
    for (const r of p.routes.filter(x => x.router === variable)) {
      const full = (mt.prefix + (r.sub === '/' ? '' : r.sub)).replace(/\/+$/, '') || '/';
      out.push({ method: r.method, path: full, file: `routes/${mt.file}.js:${r.line}`,
        access: [...mt.guards, ...r.guards].join(' ') || 'public', purpose: r.purpose });
    }
  }
  apiCache = out;
  return out;
}

// Does a concrete path like /api/cycles/abc123/open match a listed route?
function matchRoute(method, urlPath) {
  const clean = urlPath.split('?')[0].replace(/\/+$/, '') || '/';
  return apiRoutes().find(r => r.method === method && new RegExp('^' + r.path.replace(/[.+*?^${}()|[\]\\]/g, '\\$&').replace(/:\w+/g, '[^/]+') + '$').test(clean)) || null;
}

// ── models, services, tools ─────────────────────────────────────────
function models() {
  const mongoose = require('mongoose');
  const dir = path.join(ROOT, 'models');
  return fs.readdirSync(dir).filter(f => f.endsWith('.js')).map(f => {
    const src = read(`models/${f}`);
    let fields = [];
    try {
      require(path.join(dir, f));
      const names = mongoose.modelNames().filter(n => src.includes(`model('${n}'`) || src.includes(`model("${n}"`));
      fields = names.map(n => `${n}: ` + Object.keys(mongoose.model(n).schema.paths).filter(k => !['_id', '__v', 'createdAt', 'updatedAt'].includes(k) && !k.includes('.')).join(', '));
    } catch { /* a model that fails to load still gets its comment */ }
    return { file: `models/${f}`, about: header(src), fields };
  });
}
function services() {
  return fs.readdirSync(path.join(ROOT, 'services')).filter(f => f.endsWith('.js'))
    .map(f => ({ file: `services/${f}`, about: header(read(`services/${f}`)) }));
}
function tools() {
  const { allTools } = require('../mcp/registry');
  return allTools().map(t => ({ name: t.name, title: t.title || '', who: t.admin ? 'admin' : t.placement ? 'placement' : 'all staff', changes: !!t.write }));
}
const pages = () => require('./sitemapPages');

// ── as markdown ─────────────────────────────────────────────────────
const OVERVIEW = `# Skill Lab (Pramakra) — sitemap

Where everything is and what it is for. Built from the code (\`services/sitemap.js\`); pages are listed by hand in \`services/sitemapPages.js\`.

## The two repos
- **skill_lab_backend** — Express + MongoDB API, hosted on Render. Entry: \`server.js\` (connect, seed) → \`app.js\` (middleware + every route). AI connection at \`/mcp\` (\`mcp/\`).
- **skilllab-vercel** — React + Vite website, hosted on Vercel. Entry: \`src/main.jsx\` → \`src/App.jsx\` (every page route). API clients: \`src/api/index.js\` (staff, token \`sl_token\`) and \`src/api/student.js\` (students, token \`sl_student_token\`). \`VITE_API_URL\` points at the backend's \`/api\`.

## How a request flows
1. \`middleware/org.js\` decides the college (token, else the web address) → every database query is limited to that college (\`services/tenant.js\`).
2. \`requireModule(...)\` refuses modules the college has not switched on (training, hallOfFame, studentApp, ai, placement).
3. \`middleware/auth.js\` \`protect\` loads the staff user and their role in this college: **superadmin** (college admin), **trainer**, **cotrainer**, **viewer** (management, read-only), **placement** (placement pages only). Students use a separate token (\`routes/student.js\`).
4. The route runs; services hold the shared rules.

## Data model in one line
College (Organization) → Semester → Batch (training group; trainers, roster of Student records) → Cycle (2–3 weeks, ends with project day) → CyclePlan (class rows), DailyLog (per class, attendance), CycleMark (per student), Top 3 (on the cycle) → Hall of Fame. A Person is one real student across batches and modules (placement uses it).

## AI connection (MCP)
- Address: \`<backend>/mcp\`. Personal tokens (\`slmcp_…\`) from Connect AI, or "Sign in with Skill Lab" (OAuth, superadmin only — \`routes/oauth.js\`) for Claude web/phone and ChatGPT.
- Every change: preview → the person says yes → save (\`mcp/confirm.js\`). Everything is logged (\`McpAuditLog\`).
- For anything without its own tool, superadmin uses \`call_api\` with a route from the API list below; \`view_file\` shows photos, screenshots and PDFs.
`;

function pagesMd(filter) {
  const rows = pages().filter(p => !filter || JSON.stringify(p).toLowerCase().includes(filter));
  return '## Website pages (skilllab-vercel/src)\n\n' + rows.map(p =>
    `### ${p.route} — ${p.title}\n- File: \`src/${p.file}\` · Who: ${p.who}\n- ${p.purpose}\n- Calls: ${p.apis.length ? p.apis.map(a => `\`${a}\``).join(', ') : '—'}`).join('\n\n') + '\n';
}
function apiMd(filter) {
  const rows = apiRoutes().filter(r => !filter || `${r.method} ${r.path} ${r.purpose} ${r.file}`.toLowerCase().includes(filter));
  const groups = {};
  for (const r of rows) (groups[r.path.split('/').slice(0, 3).join('/')] ||= []).push(r);
  return '## API routes (skill_lab_backend)\n\nAccess: module:x = the college must have module x · protect = signed-in staff · superadminOnly = college admin.\n\n' +
    Object.entries(groups).map(([g, rs]) => `### ${g}\n` + rs.map(r =>
      `- \`${r.method} ${r.path}\` — ${r.purpose || '(no comment)'} _[${r.access}; ${r.file}]_`).join('\n')).join('\n\n') + '\n';
}
function modelsMd(filter) {
  return '## Data models (skill_lab_backend/models)\n\n' + models().filter(m => !filter || JSON.stringify(m).toLowerCase().includes(filter))
    .map(m => `### ${m.file}\n${m.about ? m.about + '\n' : ''}${m.fields.map(f => `- ${f}`).join('\n')}`).join('\n\n') + '\n';
}
function servicesMd(filter) {
  return '## Services — shared rules (skill_lab_backend/services)\n\n' + services().filter(s => !filter || JSON.stringify(s).toLowerCase().includes(filter))
    .map(s => `- \`${s.file}\` — ${s.about || '(no header comment)'}`).join('\n') + '\n';
}
function toolsMd(filter) {
  return '## AI tools (skill_lab_backend/mcp)\n\n' + tools().filter(t => !filter || JSON.stringify(t).toLowerCase().includes(filter))
    .map(t => `- \`${t.name}\` — ${t.title}${t.changes ? ' (changes data: preview first)' : ''} · ${t.who}`).join('\n') + '\n';
}

// section: overview | pages | api | models | services | tools | all
function markdown(section = 'all', filter = '') {
  const f = String(filter || '').toLowerCase().trim();
  const parts = { overview: () => OVERVIEW, pages: () => pagesMd(f), api: () => apiMd(f), models: () => modelsMd(f), services: () => servicesMd(f), tools: () => toolsMd(f) };
  if (section === 'all') return Object.values(parts).map(fn => fn()).join('\n');
  return (parts[section] || parts.overview)();
}

module.exports = { markdown, apiRoutes, matchRoute, pages, models, services, tools, mounts };
