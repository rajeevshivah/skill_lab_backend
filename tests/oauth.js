// "Sign in with Skill Lab" (OAuth) + the full-coverage AI tools, end to end —
// the way Claude on the web or phone connects:
//   discovery → register → sign-in page → code → token (PKCE) → /mcp with the
//   official MCP client → get_sitemap, call_api (read + preview/confirm), view_file
//   → refresh → revoke from Connect AI.
//
//   npm run test:oauth          (TEST_MONGO_URI=<throwaway db> to use your own)
// Never touches your Atlas database.
process.env.JWT_SECRET = 'test-secret';
process.env.NODE_ENV = 'test';

const crypto = require('crypto');
const mongoose = require('mongoose');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  PASS', name); } else { fail++; console.log('  FAIL', name, extra); } };

let base;
async function http(method, path, { token, body, form, headers = {}, redirect = 'manual' } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  let payload;
  if (form) { h['Content-Type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(form).toString(); }
  else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + path, { method, headers: h, body: payload, redirect });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, body: json, text, headers: res.headers };
}

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const pkce = () => { const verifier = crypto.randomBytes(32).toString('base64url'); return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') }; };

(async () => {
  let mongod = null;
  if (!process.env.TEST_MONGO_URI) { const { MongoMemoryServer } = require('mongodb-memory-server'); mongod = await MongoMemoryServer.create(); }
  await mongoose.connect(process.env.TEST_MONGO_URI || mongod.getUri());
  if (process.env.TEST_MONGO_URI) await mongoose.connection.dropDatabase();
  const college = await require('./college').setup();

  const app = require('../app');
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  base = `http://127.0.0.1:${server.address().port}`;

  const User = require('../models/User');
  const Semester = require('../models/Semester');
  const Batch = require('../models/Batch');
  const Student = require('../models/Student');
  const OAuthGrant = require('../models/OAuthGrant');
  const McpAuditLog = require('../models/McpAuditLog');
  const m = (role) => [{ org: college._id, role, isActive: true }];
  await User.create({ name: 'Rajeev', email: 'admin@x.com', password: 'longpassword1', role: 'superadmin', memberships: m('superadmin') });
  await User.create({ name: 'Lucky', email: 'lucky@x.com', password: 'longpassword1', role: 'trainer', memberships: m('trainer') });
  const sem = await Semester.create({ name: 'Odd 2026', status: 'active' });
  const batch = await Batch.create({ name: 'MERN Track', track: 'MERN', semester: sem._id });
  const stu = await Student.create({ name: 'Aman', roll: '101', batch: batch._id, semester: sem._id, photo: { data: PNG, contentType: 'image/png' } });

  console.log('\n── discovery');
  const noAuth = await http('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  ok('/mcp without a token → 401', noAuth.status === 401);
  ok('401 points to the resource metadata', /resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/mcp"/.test(noAuth.headers.get('www-authenticate') || ''));
  const prm = await http('GET', '/.well-known/oauth-protected-resource/mcp');
  ok('protected resource metadata', prm.status === 200 && prm.body.resource === `${base}/mcp` && prm.body.authorization_servers[0] === base);
  const asm = await http('GET', '/.well-known/oauth-authorization-server');
  ok('authorization server metadata', asm.status === 200 && asm.body.code_challenge_methods_supported.includes('S256') && asm.body.registration_endpoint === `${base}/oauth/register`);

  console.log('\n── registration');
  const evil = await http('POST', '/oauth/register', { body: { client_name: 'Evil', redirect_uris: ['https://evil.example/cb'] } });
  ok('a return address off the allowed hosts is refused', evil.status === 400 && evil.body.error === 'invalid_redirect_uri');
  const http1 = await http('POST', '/oauth/register', { body: { redirect_uris: ['http://claude.ai/cb'] } });
  ok('plain http (not localhost) is refused', http1.status === 400);
  const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
  const reg = await http('POST', '/oauth/register', { body: { client_name: 'Claude', redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none' } });
  ok('Claude registers', reg.status === 201 && /^slc_/.test(reg.body.client_id) && !reg.body.client_secret);
  const clientId = reg.body.client_id;

  console.log('\n── sign-in page');
  const { verifier, challenge } = pkce();
  const q = { client_id: clientId, redirect_uri: REDIRECT, response_type: 'code', state: 'st4te', code_challenge: challenge, code_challenge_method: 'S256', scope: 'skilllab' };
  const pageRes = await http('GET', '/oauth/authorize?' + new URLSearchParams(q));
  ok('sign-in page shows', pageRes.status === 200 && pageRes.text.includes('Sign in and allow') && pageRes.text.includes('claude.ai'));
  ok('page cannot be framed', pageRes.headers.get('x-frame-options') === 'DENY');
  const badRedirect = await http('GET', '/oauth/authorize?' + new URLSearchParams({ ...q, redirect_uri: 'https://claude.ai/other' }));
  ok('unregistered return address → error page, no redirect', badRedirect.status === 400 && !badRedirect.headers.get('location'));
  const noPkce = await http('GET', '/oauth/authorize?' + new URLSearchParams({ ...q, code_challenge: '' }));
  ok('missing PKCE → error sent back to the app', noPkce.status === 302 && noPkce.headers.get('location').includes('error=invalid_request'));
  const wrongPw = await http('POST', '/oauth/authorize', { form: { ...q, email: 'admin@x.com', password: 'nope-nope-nope', decision: 'allow' } });
  ok('wrong password → page again with a message', wrongPw.status === 401 && wrongPw.text.includes('Wrong email or password'));
  const trainer = await http('POST', '/oauth/authorize', { form: { ...q, email: 'lucky@x.com', password: 'longpassword1', decision: 'allow' } });
  ok('a trainer cannot connect this way (superadmin only)', trainer.status === 401 && trainer.text.includes('Only a college admin'));
  const cancel = await http('POST', '/oauth/authorize', { form: { ...q, decision: 'deny' } });
  ok('cancel → access_denied back to the app', cancel.status === 302 && cancel.headers.get('location').startsWith(REDIRECT) && cancel.headers.get('location').includes('error=access_denied'));
  const allow = await http('POST', '/oauth/authorize', { form: { ...q, email: 'Admin@x.com', password: 'longpassword1', decision: 'allow' } });
  const loc = new URL(allow.headers.get('location') || 'http://x/');
  ok('admin signs in → code + state back to Claude', allow.status === 302 && loc.origin + loc.pathname === REDIRECT && /^slac_/.test(loc.searchParams.get('code')) && loc.searchParams.get('state') === 'st4te');
  const code = loc.searchParams.get('code');

  console.log('\n── tokens');
  const badVerifier = await http('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: pkce().verifier } });
  ok('wrong PKCE verifier → invalid_grant', badVerifier.status === 400 && badVerifier.body.error === 'invalid_grant');
  const { verifier: v2, challenge: c2 } = pkce();
  const allow2 = await http('POST', '/oauth/authorize', { form: { ...q, code_challenge: c2, email: 'admin@x.com', password: 'longpassword1', decision: 'allow' } });
  const code2 = new URL(allow2.headers.get('location')).searchParams.get('code');
  const tok = await http('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code: code2, client_id: clientId, redirect_uri: REDIRECT, code_verifier: v2 } });
  ok('code + verifier → access and refresh tokens', tok.status === 200 && tok.body.token_type === 'Bearer' && tok.body.expires_in === 3600 && /^slrt_/.test(tok.body.refresh_token));
  const reuse = await http('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code: code2, client_id: clientId, redirect_uri: REDIRECT, code_verifier: v2 } });
  ok('a code works once only', reuse.status === 400);
  const access = tok.body.access_token;
  const asWebsite = await http('GET', '/api/batches', { token: access });
  ok('the AI access token is NOT a website login', asWebsite.status === 401);
  const unused = await http('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: verifier } });
  ok('the first code (failed PKCE) can no longer be used', unused.status === 400);

  console.log('\n── /mcp with the access token (official MCP client)');
  const client = new Client({ name: 'claude-phone-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), { requestInit: { headers: { Authorization: `Bearer ${access}` } } }));
  const names = (await client.listTools()).tools.map(t => t.name);
  ok('superadmin sees the new tools', ['get_sitemap', 'call_api', 'view_file', 'whoami', 'plan_cycles'].every(n => names.includes(n)), names.length);
  const who = await client.callTool({ name: 'whoami', arguments: {} });
  ok('whoami = the admin', JSON.stringify(who.structuredContent || who.content).includes('admin@x.com'));

  const sm = await client.callTool({ name: 'get_sitemap', arguments: {} });
  ok('get_sitemap overview', !sm.isError && sm.content[0].text.includes('How a request flows'));
  const smf = await client.callTool({ name: 'get_sitemap', arguments: { section: 'api', filter: 'holiday' } });
  ok('get_sitemap filter', smf.content[0].text.includes('/api/settings/holidays') && !smf.content[0].text.includes('/api/placement/drives'));

  const read = await client.callTool({ name: 'call_api', arguments: { method: 'GET', path: '/api/batches' } });
  ok('call_api GET runs at once', !read.isError && read.structuredContent.body.batches[0].name === 'MERN Track');
  const badPath = await client.callTool({ name: 'call_api', arguments: { method: 'GET', path: '/api/../etc' } });
  ok('call_api refuses odd paths', badPath.isError);
  const body = { name: 'Even 2027' };
  const prev = await client.callTool({ name: 'call_api', arguments: { method: 'POST', path: '/api/semesters', body } });
  ok('call_api POST → preview only', !prev.isError && prev.structuredContent.mode === 'preview' && prev.structuredContent.preview_token);
  ok('preview says what the route does', /semester/i.test(prev.structuredContent.what_this_route_does || ''), prev.structuredContent.what_this_route_does);
  ok('nothing saved yet', (await Semester.countDocuments({ name: 'Even 2027' })) === 0);
  const tampered = await client.callTool({ name: 'call_api', arguments: { method: 'POST', path: '/api/semesters', body: { name: 'Other' }, confirm: true, preview_token: prev.structuredContent.preview_token } });
  ok('changed arguments → refused', tampered.isError);
  const saved = await client.callTool({ name: 'call_api', arguments: { method: 'POST', path: '/api/semesters', body, confirm: true, preview_token: prev.structuredContent.preview_token } });
  ok('confirm → saved through the website route', !saved.isError && saved.structuredContent.saved && (await Semester.countDocuments({ name: 'Even 2027' })) === 1);
  const again = await client.callTool({ name: 'call_api', arguments: { method: 'POST', path: '/api/semesters', body, confirm: true, preview_token: prev.structuredContent.preview_token } });
  ok('a preview confirms once only', again.isError);
  const del = await client.callTool({ name: 'call_api', arguments: { method: 'DELETE', path: `/api/batches/${batch._id}` } });
  ok('DELETE preview warns there is no undo', del.structuredContent?.warning?.includes('no undo'));

  const img = await client.callTool({ name: 'view_file', arguments: { path: `/api/students/${stu._id}/photo` } });
  ok('view_file returns the photo as an image', !img.isError && img.content[0].type === 'image' && img.content[0].mimeType === 'image/png' && img.content[0].data === PNG);
  const notFile = await client.callTool({ name: 'view_file', arguments: { path: '/api/batches' } });
  ok('view_file on data → clear message', notFile.isError);
  const audit = await McpAuditLog.find({ tool: 'call_api' }).lean();
  ok('every call is in the AI activity log, with the app name', audit.length >= 5 && audit.every(a => a.tokenName === 'Claude (signed in)'));
  ok('saved change logged as a write', audit.some(a => a.kind === 'write'));
  await client.close();

  console.log('\n── refresh, Connect AI page, revoke');
  const ref = await http('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: tok.body.refresh_token, client_id: clientId } });
  ok('refresh → a new pair', ref.status === 200 && ref.body.refresh_token !== tok.body.refresh_token);
  const old = await http('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: tok.body.refresh_token, client_id: clientId } });
  ok('the old refresh token stops working', old.status === 400);
  const login = await http('POST', '/api/auth/login', { body: { email: 'admin@x.com', password: 'longpassword1' } });
  const list = await http('GET', '/api/tokens', { token: login.body.token });
  const conn = list.body.connections || [];
  ok('Connect AI lists the signed-in app', list.status === 200 && list.body.canSignIn === true && conn.some(c => c.app === 'Claude'));
  const lucky = await http('POST', '/api/auth/login', { body: { email: 'lucky@x.com', password: 'longpassword1' } });
  const luckyList = await http('GET', '/api/tokens', { token: lucky.body.token });
  ok('a trainer sees no sign-in option and no one else\'s apps', luckyList.body.canSignIn === false && luckyList.body.connections.length === 0);
  const theirs = await http('DELETE', `/api/tokens/connections/${conn[0]._id}`, { token: lucky.body.token });
  ok('a trainer cannot remove the admin\'s connection', theirs.status === 404);
  const rm = await http('DELETE', `/api/tokens/connections/${conn.find(c => c.app === 'Claude')._id}`, { token: login.body.token });
  ok('admin removes it', rm.status === 200);
  const after = await http('POST', '/mcp', { token: ref.body.access_token, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers: { Accept: 'application/json, text/event-stream' } });
  ok('removed connection → /mcp refuses at once', after.status === 401);
  const refAfter = await http('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: ref.body.refresh_token, client_id: clientId } });
  ok('…and cannot refresh', refAfter.status === 400);

  console.log('\n── a demoted admin');
  const { verifier: v3, challenge: c3 } = pkce();
  const a3 = await http('POST', '/oauth/authorize', { form: { ...q, code_challenge: c3, email: 'admin@x.com', password: 'longpassword1', decision: 'allow' } });
  const t3 = await http('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code: new URL(a3.headers.get('location')).searchParams.get('code'), client_id: clientId, redirect_uri: REDIRECT, code_verifier: v3 } });
  await User.updateOne({ email: 'admin@x.com' }, { $set: { 'memberships.0.role': 'trainer' } });
  require('../services/userCache').forget();
  const demoted = await http('POST', '/mcp', { token: t3.body.access_token, body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers: { Accept: 'application/json, text/event-stream' } });
  ok('no longer superadmin → /mcp refuses', demoted.status === 401);
  const r3 = await http('POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t3.body.refresh_token, client_id: clientId } });
  ok('…and refresh ends the connection', r3.status === 400 && (await OAuthGrant.findOne({ revokedAt: { $ne: null }, refreshHash: { $ne: null } }).setOptions({ allOrgs: true })));

  console.log(`\n${pass} passed, ${fail} failed`);
  server.close(); await mongoose.disconnect(); if (mongod) await mongod.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
