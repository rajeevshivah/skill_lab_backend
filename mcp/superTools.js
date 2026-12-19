// ─────────────────────────────────────────────────────────────────────
//  Skill Lab MCP tools — FULL COVERAGE (superadmin only)
//
//  The named tools (tools.js, writeTools.js, adminTools.js …) cover the
//  everyday jobs with friendly inputs. These three make sure an AI app can
//  do ANYTHING the website can, even what has no named tool yet:
//
//    get_sitemap — where everything is: pages, API routes, models, services, tools
//    call_api    — call any website API route as you. Reading runs at once;
//                  every change is preview → your yes → save (mcp/confirm.js),
//                  and every website rule applies unchanged (it IS the website route).
//    view_file   — see an image or PDF the website shows: student photos,
//                  project screenshots, Hall of Fame photos, resumes, JDs.
//
//  The website itself cannot be photographed here (no browser on the server):
//  get_sitemap says which API calls a page makes, and call_api returns the
//  same data the page shows.
// ─────────────────────────────────────────────────────────────────────
const { z } = require('zod');
const { ToolError } = require('./tools');
const { makePreviewToken, checkPreviewToken } = require('./confirm');
const sitemap = require('../services/sitemap');

const superTools = [];
const MAX_TEXT = 60000;       // characters of JSON sent back in one answer
const MAX_FILE = 5 * 1024 * 1024;

function checkPath(p) {
  const s = String(p || '').trim();
  if (!s.startsWith('/api/')) throw new ToolError('path must start with /api/ (see get_sitemap section "api").');
  if (s.includes('..') || s.includes('//') || /[\s#]/.test(s) || s.includes('?')) throw new ToolError('Give a plain path (no "..", "//", spaces or "?"); put query values in `query`.');
  return s;
}
const withQuery = (p, q) => {
  const e = Object.entries(q || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return e.length ? `${p}?${new URLSearchParams(e.map(([k, v]) => [k, String(v)])).toString()}` : p;
};
function fit(body) {
  const text = JSON.stringify(body, null, 1) ?? '';
  return text.length <= MAX_TEXT ? { body } : { body_truncated: text.slice(0, MAX_TEXT), note: `Answer cut at ${MAX_TEXT} characters (full size ${text.length}). Narrow it with query filters (e.g. batch, semester, limit).` };
}

// ── get_sitemap ─────────────────────────────────────────────────────
superTools.push({
  name: 'get_sitemap', admin: true,
  title: 'Sitemap: where everything is and what it is for',
  description: 'Map of the Skill Lab platform built from its code: overview (repos, request flow, roles, data model), the website pages ' +
    '(route, file, purpose, which API calls each page makes), every API route (method, path, who may call it, purpose, file), the data models with ' +
    'fields, the services (shared rules) and every AI tool. Read section "overview" first in a new chat. Use `filter` to search (e.g. "holiday", "marks").',
  input: {
    section: z.enum(['overview', 'pages', 'api', 'models', 'services', 'tools', 'all']).optional().describe('Default overview'),
    filter: z.string().optional().describe('Only rows containing this text, e.g. "cycle plan"'),
  },
  async handler(args) {
    const text = sitemap.markdown(args.section || 'overview', args.filter || '');
    return { __mcpContent: [{ type: 'text', text: text.length > 120000 ? text.slice(0, 120000) + '\n…(cut — use a section or filter)' : text }] };
  },
});

// ── call_api ────────────────────────────────────────────────────────
const CHANGE_HELP = ' Reading (GET) runs at once. For POST/PUT/PATCH/DELETE: call WITHOUT confirm first — nothing changes, you get a preview ' +
  'and preview_token; show the user exactly what will change and wait for an explicit yes; then call again with the SAME method/path/query/body + confirm=true + preview_token.';
superTools.push({
  name: 'call_api', admin: true, write: true,
  title: 'Call any website API route (superadmin)',
  description: 'Do anything the website can do, as you, through its own API routes — for jobs without a named tool. Find the route with ' +
    'get_sitemap (section "api" or "pages"). Prefer a named tool when one exists (they check inputs more kindly). DELETE removes records for good: ' +
    'say so plainly in the preview.' + CHANGE_HELP,
  input: {
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
    path: z.string().describe('Route with real ids, e.g. /api/cycles/6af7d541e6cdd379f8b7f10a/open'),
    query: z.record(z.any()).optional().describe('Query values, e.g. { "batch": "<id>" }'),
    body: z.any().optional().describe('JSON body for POST/PUT/PATCH'),
    confirm: z.boolean().optional(),
    preview_token: z.string().optional(),
  },
  async handler(args, user, ctx) {
    const p = checkPath(args.path);
    const route = sitemap.matchRoute(args.method, p);
    const target = withQuery(p, args.query);
    if (args.method === 'GET') {
      const r = await ctx.api('GET', target);
      if (r.status >= 400) throw new ToolError(`${r.status}: ${r.body?.message || 'request failed'}`);
      return { mode: 'read', status: r.status, ...fit(r.body) };
    }
    if (!args.confirm) {
      return {
        mode: 'preview', saved: false,
        summary: `${args.method} ${target}`,
        what_this_route_does: route ? route.purpose || '(no description in the code)' : 'Not a known route — check get_sitemap; it will probably answer 404.',
        who_may_call_it: route?.access,
        body: args.body ?? null,
        ...(args.method === 'DELETE' ? { warning: 'This deletes for good. There is no undo.' } : {}),
        preview_token: makePreviewToken(user._id, 'call_api', args),
        next_step: 'Show this to the user in plain words and ask for a yes. Then call call_api again with the same arguments plus confirm=true and this preview_token.',
      };
    }
    const problem = checkPreviewToken(user._id, 'call_api', args, args.preview_token);
    if (problem) throw new ToolError(problem);
    const r = await ctx.api(args.method, target, args.body);
    if (r.status >= 400) throw new ToolError(`${r.status}: ${r.body?.message || 'request failed'}${Array.isArray(r.body?.errors) ? ' ' + r.body.errors.join('; ') : ''}`);
    return { mode: 'saved', saved: true, status: r.status, summary: `${args.method} ${target}`, ...fit(r.body) };
  },
});

// ── view_file ───────────────────────────────────────────────────────
superTools.push({
  name: 'view_file', admin: true,
  title: 'See an image or PDF (photos, project screenshots, resumes)',
  description: 'Fetch a file the website shows and return it so you can look at it: a student photo (/api/students/<id>/photo), a project ' +
    'screenshot (/api/student-admin/submission/<id>/screenshot — ids from get_project_submissions or GET /api/student-admin/cycle/<cycleId>/submissions), ' +
    'a Hall of Fame photo (/api/cycles/<cycleId>/photo/<rank>), a placement document or JD (/api/placement/documents/<id>). Images come back as images; PDFs as a PDF file.',
  input: { path: z.string().describe('GET route that returns a file'), query: z.record(z.any()).optional() },
  async handler(args, user, ctx) {
    const r = await ctx.api('GET', withQuery(checkPath(args.path), args.query), undefined, { raw: true });
    if (r.status >= 400) throw new ToolError(`${r.status}: ${r.body?.message || 'not found'}`);
    let type = String(r.contentType || '').split(';')[0].trim();
    let buffer = r.buffer;
    // Some routes answer JSON instead of the file: { dataUrl: "data:image/png;base64,…" } or
    // { photo: "<file storage address>" } (services/fileStore.js). Follow those too.
    if (!buffer && r.body && typeof r.body === 'object') {
      const values = Object.values(r.body).filter(v => typeof v === 'string');
      const data = values.find(v => /^data:(image\/[\w.+-]+|application\/pdf);base64,/.test(v));
      const link = values.find(v => /^https:\/\//.test(v));
      if (data) { type = data.slice(5, data.indexOf(';')); buffer = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'); }
      else if (link && process.env.FILES_PUBLIC_URL && new URL(link).host === new URL(process.env.FILES_PUBLIC_URL).host) {
        const f = await fetch(link);            // only our own file storage, never any other address
        if (!f.ok) throw new ToolError('The file could not be fetched from storage.');
        type = String(f.headers.get('content-type') || '').split(';')[0]; buffer = Buffer.from(await f.arrayBuffer());
      }
    }
    if (!buffer) throw new ToolError('That route answers data, not a file. Use call_api with GET for it.');
    if (buffer.length > MAX_FILE) throw new ToolError(`The file is ${Math.round(buffer.length / 1024)} KB — too large to show here (max 5 MB).`);
    const data = buffer.toString('base64');
    r.buffer = buffer;
    if (type.startsWith('image/')) return { __mcpContent: [{ type: 'image', data, mimeType: type }, { type: 'text', text: `${type}, ${Math.round(r.buffer.length / 1024)} KB` }] };
    if (type === 'application/pdf') return { __mcpContent: [{ type: 'resource', resource: { uri: `skilllab:${args.path}`, mimeType: type, blob: data } }, { type: 'text', text: `PDF, ${Math.round(r.buffer.length / 1024)} KB` }] };
    throw new ToolError(`This file is ${type || 'of an unknown type'}, which cannot be shown here.`);
  },
});

module.exports = { superTools };
