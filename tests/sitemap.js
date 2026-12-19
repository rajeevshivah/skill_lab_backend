// The sitemap stays true to the code:
//   • every API route has a description (the comment above it in routes/*.js)
//   • every API call listed for a website page (services/sitemapPages.js) really exists
//   • every section renders, and routes can be matched from real paths
//   npm run test:sitemap      (no database needed)
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
const sitemap = require('../services/sitemap');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name, extra); } };

const routes = sitemap.apiRoutes();
ok('routes found', routes.length > 150, routes.length);
const bare = routes.filter(r => !r.purpose);
ok('every route has a description', !bare.length, bare.map(r => `${r.method} ${r.path} (${r.file})`).join(', '));
const keys = new Set(routes.map(r => `${r.method} ${r.path}`));
const missing = [];
for (const p of sitemap.pages()) for (const a of p.apis) if (!keys.has(a)) missing.push(`${p.route}: ${a}`);
ok('every page API exists on the backend', !missing.length, missing.join('; '));
ok('route matching', sitemap.matchRoute('POST', '/api/cycles/6af7d541e6cdd379f8b7f10a/open')?.path === '/api/cycles/:id/open');
ok('unknown route → null', sitemap.matchRoute('GET', '/api/nothing-here') === null);
for (const s of ['overview', 'pages', 'api', 'models', 'services', 'tools']) ok(`section ${s} renders`, sitemap.markdown(s).length > 200);
ok('tools listed', sitemap.tools().some(t => t.name === 'call_api'));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
