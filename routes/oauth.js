// ─────────────────────────────────────────────────────────────────────
//  "Sign in with Skill Lab" — OAuth 2.1 for AI apps.
//
//  Why: Claude on the web and on the phone (and ChatGPT) cannot paste a
//  token. They add a connector by its URL (…/mcp), discover this server,
//  register themselves, send the person here to sign in, and then call /mcp
//  with short-lived access tokens they refresh on their own.
//
//  Who: SUPERADMIN ONLY (the college admin, or the platform owner). Other
//  staff keep using personal tokens from the Connect AI page.
//
//  Endpoints (the standard ones, so any MCP app finds them on its own):
//    GET  /.well-known/oauth-protected-resource[/mcp]  what /mcp is and who signs people in
//    GET  /.well-known/oauth-authorization-server      this server's sign-in addresses
//    POST /oauth/register   an AI app registers (only redirect addresses on MCP_REDIRECT_HOSTS)
//    GET  /oauth/authorize  the sign-in + allow page
//    POST /oauth/authorize  email + password → one-time code back to the app
//    POST /oauth/token      code (+PKCE) → access + refresh token; refresh → new pair
//    POST /oauth/revoke     the app signs out (the grant ends)
//  Connected apps are listed and revoked on the Connect AI page (routes/tokens.js).
// ─────────────────────────────────────────────────────────────────────
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Organization = require('../models/Organization');
const OAuthClient = require('../models/OAuthClient');
const OAuthGrant = require('../models/OAuthGrant');
const tenant = require('../services/tenant');
const { roleIn } = require('../middleware/auth');
const t = require('../services/oauthTokens');

const wellKnown = express.Router();
const router = express.Router();

const SCOPE = 'skilllab';
const signInLimit = require('../services/throttle').limiter({ perIp: 20, perAccount: 6 });
const registerLimit = require('../services/throttle').limiter({ perIp: 20, perAccount: 1000 });

// Which apps may receive sign-ins: their redirect address must be on one of these hosts.
// Render → Environment → MCP_REDIRECT_HOSTS to change (comma separated).
const redirectHosts = () => String(process.env.MCP_REDIRECT_HOSTS || 'claude.ai,claude.com,chatgpt.com,localhost,127.0.0.1')
  .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
function redirectAllowed(uri) {
  let u; try { u = new URL(uri); } catch { return false; }
  if (u.hash) return false;
  const host = u.hostname.toLowerCase();
  const local = host === 'localhost' || host === '127.0.0.1';
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return false;
  return redirectHosts().some(h => host === h || host.endsWith('.' + h));
}

// ── discovery ─────────────────────────────────────────────────────
function resourceMeta(req, res) {
  const base = t.publicBase(req);
  res.set('Cache-Control', 'no-store').json({
    resource: `${base}/mcp`,
    authorization_servers: [base],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: 'Skill Lab (Pramakra)',
  });
}
// OAuth discovery: what /mcp is and which server signs people in.
wellKnown.get('/oauth-protected-resource', resourceMeta);
// Same, at the address MCP apps ask for.
wellKnown.get('/oauth-protected-resource/mcp', resourceMeta);

function serverMeta(req, res) {
  const base = t.publicBase(req);
  res.set('Cache-Control', 'no-store').json({
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    scopes_supported: [SCOPE],
  });
}
// OAuth discovery: this server's sign-in, token and registration addresses.
wellKnown.get('/oauth-authorization-server', serverMeta);
// Same, at the address MCP apps ask for.
wellKnown.get('/oauth-authorization-server/mcp', serverMeta);
// Same, for apps that look here.
wellKnown.get('/openid-configuration', serverMeta);

// ── errors in the shape OAuth apps expect ─────────────────────────
const oauthError = (res, status, error, description) =>
  res.status(status).set('Cache-Control', 'no-store').json({ error, error_description: description });

// ── 1. registration ───────────────────────────────────────────────
// An AI app registers itself (its return address must be on MCP_REDIRECT_HOSTS).
router.post('/register', async (req, res) => {
  try {
    if (registerLimit.blocked(req, 'register')) return oauthError(res, 429, 'slow_down', 'Too many registrations. Try again later.');
    registerLimit.fail(req, 'register');   // counts every registration from this address
    const b = req.body || {};
    const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : [];
    if (!uris.length || uris.length > 10) return oauthError(res, 400, 'invalid_redirect_uri', 'Give 1 to 10 redirect_uris.');
    const bad = uris.find(u => !redirectAllowed(u));
    if (bad) return oauthError(res, 400, 'invalid_redirect_uri', `This server does not send sign-ins to ${bad}. Allowed hosts: ${redirectHosts().join(', ')}.`);
    const method = ['client_secret_post', 'client_secret_basic'].includes(b.token_endpoint_auth_method) ? b.token_endpoint_auth_method : 'none';
    const clientId = 'slc_' + t.random(18);
    const secret = method === 'none' ? null : 'slcs_' + t.random(32);
    const name = String(b.client_name || 'AI app').slice(0, 100);
    await OAuthClient.create({ clientId, name, redirectUris: uris, authMethod: method, secretHash: secret ? t.sha256(secret) : null });
    res.status(201).set('Cache-Control', 'no-store').json({
      client_id: clientId, ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name, redirect_uris: uris, token_endpoint_auth_method: method,
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPE,
    });
  } catch (err) { console.error('[oauth] register:', err); oauthError(res, 500, 'server_error', 'Registration failed.'); }
});

// ── 2. the sign-in + allow page ───────────────────────────────────
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PARAMS = ['client_id', 'redirect_uri', 'response_type', 'state', 'code_challenge', 'code_challenge_method', 'scope', 'resource'];

function page(res, { title, body, status = 200 }) {
  res.status(status)
    .set('Content-Type', 'text/html; charset=utf-8')
    .set('Cache-Control', 'no-store')
    .set('X-Frame-Options', 'DENY')
    .set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https: http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'")
    .set('Referrer-Policy', 'no-referrer')
    .send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;background:#f4f2ee;color:#1d1b2e;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px}
.card{background:#fff;border:1px solid #e2ded6;border-radius:16px;padding:28px;max-width:420px;width:100%}
h1{font-size:21px;margin:0 0 6px}p{font-size:15px;line-height:1.55;color:#4a4760;margin:0 0 14px}
label{display:block;font-size:14px;font-weight:600;margin:14px 0 6px}input,select{width:100%;font-size:16px;padding:12px;border:1px solid #cfcac0;border-radius:10px}
.row{display:flex;gap:10px;margin-top:20px}button{flex:1;font-size:16px;font-weight:600;padding:13px;border-radius:10px;border:1.5px solid #2c2a6b;cursor:pointer}
.go{background:#2c2a6b;color:#fff}.no{background:#fff;color:#2c2a6b}.err{background:#fde8e6;color:#8b1d12;padding:10px 12px;border-radius:10px;font-size:14px;margin-bottom:12px}
.app{background:#f4f2ee;border-radius:10px;padding:10px 12px;font-size:14px;line-height:1.5}small{color:#6b6880;font-size:13px}
</style></head><body><main class="card">${body}</main></body></html>`);
}

// Check the app's request. → { client, p } or { fatal } (shown on the page: never redirect to an unchecked address)
async function checkRequest(src) {
  const p = {}; for (const k of PARAMS) p[k] = src[k] === undefined ? '' : String(src[k]);
  const client = p.client_id && await OAuthClient.findOne({ clientId: p.client_id }).lean();
  if (!client) return { fatal: 'This AI app is not registered here. Remove the connector and add it again.' };
  if (!client.redirectUris.includes(p.redirect_uri)) return { fatal: 'This sign-in link has a return address the app did not register.' };
  if (p.response_type !== 'code') return { client, p, redirectError: 'unsupported_response_type' };
  if (!p.code_challenge || p.code_challenge_method !== 'S256') return { client, p, redirectError: 'invalid_request', redirectText: 'PKCE (S256) is required.' };
  return { client, p };
}
function backToApp(res, p, params) {
  const u = new URL(p.redirect_uri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  if (p.state) u.searchParams.set('state', p.state);
  res.redirect(302, u.toString());
}
const hidden = (p) => PARAMS.map(k => `<input type="hidden" name="${k}" value="${esc(p[k])}">`).join('');

function signInPage(res, { client, p, error, email = '', collegeName }) {
  const host = (() => { try { return new URL(p.redirect_uri).host; } catch { return p.redirect_uri; } })();
  page(res, { title: 'Sign in — Skill Lab', status: error ? 401 : 200, body: `
<h1>Connect ${esc(client.name)}</h1>
<p>${esc(client.name)} wants to use ${esc(collegeName || 'Skill Lab')} as you. It will see and change data the same way you can on the website, and asks you before every change.</p>
<div class="app">App: <b>${esc(client.name)}</b><br>Sends you back to: <b>${esc(host)}</b></div>
<form method="post" action="authorize">${hidden(p)}
${error ? `<div class="err" role="alert" style="margin-top:14px">${esc(error)}</div>` : ''}
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required value="${esc(email)}">
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>
<p style="margin-top:12px"><small>Only a college admin (superadmin) can connect an AI app this way. Other staff use a token from the Connect AI page.</small></p>
<div class="row"><button class="no" type="submit" name="decision" value="deny" formnovalidate>Cancel</button><button class="go" type="submit" name="decision" value="allow">Sign in and allow</button></div>
</form>` });
}

// The sign-in + allow page an AI app sends the person to (superadmin only).
router.get('/authorize', async (req, res) => {
  try {
    const r = await checkRequest(req.query);
    if (r.fatal) return page(res, { title: 'Cannot connect', status: 400, body: `<h1>Cannot connect</h1><p>${esc(r.fatal)}</p>` });
    if (r.redirectError) return backToApp(res, r.p, { error: r.redirectError, error_description: r.redirectText });
    signInPage(res, { client: r.client, p: r.p, collegeName: req.org?.name });
  } catch (err) { console.error('[oauth] authorize page:', err); page(res, { title: 'Error', status: 500, body: '<h1>Something went wrong</h1><p>Please try again.</p>' }); }
});

// The colleges where this person is admin (the platform owner: every college).
async function adminColleges(user) {
  const all = await Organization.find({ status: { $ne: 'suspended' } }).select('name').sort('name').lean();
  return all.filter(o => roleIn(user, o._id) === 'superadmin');
}

// Email + password (and college if several) → one-time code back to the AI app.
router.post('/authorize', async (req, res) => {
  try {
    const r = await checkRequest(req.body || {});
    if (r.fatal) return page(res, { title: 'Cannot connect', status: 400, body: `<h1>Cannot connect</h1><p>${esc(r.fatal)}</p>` });
    if (r.redirectError) return backToApp(res, r.p, { error: r.redirectError, error_description: r.redirectText });
    const { client, p } = r;
    const b = req.body || {};
    if (b.decision !== 'allow') return backToApp(res, p, { error: 'access_denied', error_description: 'The person cancelled.' });

    // Step 2 of 2 for someone who is admin in several colleges: the college they picked.
    let user, colleges;
    if (b.ticket) {
      let d; try { d = jwt.verify(String(b.ticket), process.env.JWT_SECRET + '|oauth-ticket'); } catch { d = null; }
      if (!d || d.cid !== p.client_id) return signInPage(res, { client, p, error: 'That took too long. Sign in again.', collegeName: req.org?.name });
      user = await User.findById(d.uid);
      if (!user || !user.isActive || (user.tokenVersion || 0) !== d.v) return signInPage(res, { client, p, error: 'Sign in again.', collegeName: req.org?.name });
      colleges = await adminColleges(user);
    } else {
      const email = String(b.email || '').trim().toLowerCase();
      if (signInLimit.blocked(req, email)) return signInPage(res, { client, p, email, error: 'Too many failed attempts. Try again in 15 minutes.', collegeName: req.org?.name });
      user = email && await User.findOne({ email });
      if (!user || !(await user.comparePassword(String(b.password || ''))) || !user.isActive) {
        signInLimit.fail(req, email);
        return signInPage(res, { client, p, email, error: 'Wrong email or password.', collegeName: req.org?.name });
      }
      colleges = await adminColleges(user);
      if (!colleges.length) {
        signInLimit.fail(req, email);
        return signInPage(res, { client, p, email, error: 'Only a college admin (superadmin) can connect an AI app this way. Use a token from the Connect AI page instead.', collegeName: req.org?.name });
      }
      signInLimit.clear(req, email);
    }

    // Which college: the one picked, else this address's college if they are admin there, else their only one.
    let org = null;
    if (b.college) org = colleges.find(c => String(c._id) === String(b.college));
    else if (req.org && colleges.some(c => String(c._id) === String(req.org._id))) org = colleges.find(c => String(c._id) === String(req.org._id));
    else if (colleges.length === 1) org = colleges[0];
    if (!org) {
      if (!colleges.length) return signInPage(res, { client, p, error: 'You are no longer admin of a college.' });
      const ticket = jwt.sign({ uid: String(user._id), v: user.tokenVersion || 0, cid: p.client_id }, process.env.JWT_SECRET + '|oauth-ticket', { expiresIn: '5m' });
      return page(res, { title: 'Choose college', body: `
<h1>Which college?</h1><p>You are admin of more than one college. ${esc(client.name)} will work in the one you choose.</p>
<form method="post" action="authorize">${hidden(p)}<input type="hidden" name="ticket" value="${esc(ticket)}">
<label for="college">College</label><select id="college" name="college">${colleges.map(c => `<option value="${esc(c._id)}">${esc(c.name)}</option>`).join('')}</select>
<div class="row"><button class="no" type="submit" name="decision" value="deny">Cancel</button><button class="go" type="submit" name="decision" value="allow">Allow</button></div></form>` });
    }

    const code = 'slac_' + t.random(32);
    await tenant.run(org._id, () => OAuthGrant.create({
      clientId: client.clientId, clientName: client.name, user: user._id, redirectUri: p.redirect_uri,
      codeHash: t.sha256(code), codeChallenge: p.code_challenge, codeExpiresAt: new Date(Date.now() + t.CODE_TTL_MS),
    }));
    backToApp(res, p, { code });
  } catch (err) { console.error('[oauth] authorize:', err); page(res, { title: 'Error', status: 500, body: '<h1>Something went wrong</h1><p>Please try again.</p>' }); }
});

// ── 3. tokens ─────────────────────────────────────────────────────
// The app identifies itself: client_id (+ secret if it registered with one).
async function clientFrom(req) {
  const b = req.body || {};
  let id = b.client_id, secret = b.client_secret;
  const h = req.headers.authorization || '';
  if (h.startsWith('Basic ')) {
    const [u, s] = Buffer.from(h.slice(6), 'base64').toString().split(':');
    id = decodeURIComponent(u || ''); secret = decodeURIComponent(s || '');
  }
  const client = id && await OAuthClient.findOne({ clientId: String(id) }).lean();
  if (!client) return null;
  if (client.authMethod !== 'none' && (!secret || t.sha256(secret) !== client.secretHash)) return null;
  return client;
}

async function issue(res, grant, req) {
  const user = await User.findById(grant.user);
  const role = user && user.isActive ? roleIn(user, grant.org) : null;
  if (role !== 'superadmin') {
    await OAuthGrant.updateOne({ _id: grant._id }, { revokedAt: new Date() }).setOptions({ allOrgs: true });
    return oauthError(res, 400, 'invalid_grant', 'This account is no longer a college admin.');
  }
  const refresh = 'slrt_' + t.random(40);
  await OAuthGrant.updateOne({ _id: grant._id }, {
    refreshHash: t.sha256(refresh), refreshExpiresAt: new Date(Date.now() + t.REFRESH_TTL_MS), lastUsedAt: new Date(),
  }).setOptions({ allOrgs: true });
  res.set('Cache-Control', 'no-store').set('Pragma', 'no-cache').json({
    access_token: t.signAccess({ grant: grant._id, user, org: grant.org }, `${t.publicBase(req)}/mcp`),
    token_type: 'Bearer', expires_in: t.ACCESS_TTL_S, refresh_token: refresh, scope: SCOPE,
  });
}

// AI app swaps the code (+PKCE) for an access + refresh token, or refreshes.
router.post('/token', async (req, res) => {
  try {
    const client = await clientFrom(req);
    if (!client) return oauthError(res, 401, 'invalid_client', 'Unknown app, or wrong client secret.');
    const b = req.body || {};

    if (b.grant_type === 'authorization_code') {
      // one use only: the code is cleared in the same step that finds it
      const grant = await OAuthGrant.findOneAndUpdate(
        { codeHash: t.sha256(b.code || ''), clientId: client.clientId, revokedAt: null },
        { $set: { codeHash: null } }, { new: false }).setOptions({ allOrgs: true });
      if (!grant) return oauthError(res, 400, 'invalid_grant', 'This sign-in code is wrong, used or expired.');
      if (!grant.codeExpiresAt || grant.codeExpiresAt < new Date()) return oauthError(res, 400, 'invalid_grant', 'This sign-in code expired. Sign in again.');
      if (b.redirect_uri && b.redirect_uri !== grant.redirectUri) return oauthError(res, 400, 'invalid_grant', 'redirect_uri does not match.');
      if (!t.pkceOk(String(b.code_verifier || ''), grant.codeChallenge)) return oauthError(res, 400, 'invalid_grant', 'PKCE check failed.');
      return issue(res, grant, req);
    }

    if (b.grant_type === 'refresh_token') {
      const grant = await OAuthGrant.findOne({ refreshHash: t.sha256(b.refresh_token || ''), clientId: client.clientId }).setOptions({ allOrgs: true });
      if (!grant || grant.revokedAt || !grant.refreshExpiresAt || grant.refreshExpiresAt < new Date())
        return oauthError(res, 400, 'invalid_grant', 'Sign in again: this connection ended or expired.');
      return issue(res, grant, req);
    }
    oauthError(res, 400, 'unsupported_grant_type', 'Use authorization_code or refresh_token.');
  } catch (err) { console.error('[oauth] token:', err); oauthError(res, 500, 'server_error', 'Could not issue a token.'); }
});

// The app signs out: the whole connection ends (refresh or access token accepted).
router.post('/revoke', async (req, res) => {
  try {
    const token = String((req.body || {}).token || '');
    let grantId = null;
    const d = t.verifyAccess(token, `${t.publicBase(req)}/mcp`);
    if (d) grantId = d.gid;
    const q = grantId ? { _id: grantId } : { refreshHash: t.sha256(token) };
    if (token) await OAuthGrant.updateOne({ ...q, revokedAt: null }, { revokedAt: new Date() }).setOptions({ allOrgs: true });
    res.status(200).json({});
  } catch (err) { res.status(200).json({}); }   // per the standard: always 200
});

module.exports = { router, wellKnown, redirectAllowed };
