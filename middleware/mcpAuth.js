const ApiToken = require('../models/ApiToken');
const User     = require('../models/User');
const tenant   = require('../services/tenant');
const OAuthGrant = require('../models/OAuthGrant');
const oauth    = require('../services/oauthTokens');
const { roleIn, asRequestUser } = require('./auth');

// Auth for the /mcp endpoint.
//
// The AI app sends:   Authorization: Bearer slmcp_xxxxxxxx
// We hash it, find the matching ApiToken, check it's not revoked/expired,
// and load the user. From then on the AI is treated exactly as that user —
// same role, same batches.
//
// Or, for apps that "Sign in with Skill Lab" (Claude web/phone, ChatGPT —
// routes/oauth.js): a 1-hour OAuth access token. Superadmin only.
//
// Normal website login JWTs are NOT accepted here on purpose: tokens are
// separate so each AI connection can be revoked on its own.

// Simple in-memory rate limit per token: 120 calls per minute.
const WINDOW_MS = 60 * 1000;
const MAX_CALLS = 120;
const hits = new Map(); // tokenId -> { count, start }

function rateLimited(tokenId) {
  const now = Date.now();
  const rec = hits.get(tokenId);
  if (!rec || now - rec.start > WINDOW_MS) { hits.set(tokenId, { count: 1, start: now }); return false; }
  rec.count += 1;
  return rec.count > MAX_CALLS;
}
setInterval(() => {
  const cutoff = Date.now() - WINDOW_MS;
  for (const [k, v] of hits) if (v.start < cutoff) hits.delete(k);
}, WINDOW_MS).unref?.();

function deny(res, status, message, req) {
  // JSON-RPC shaped error so MCP clients show a readable message. The
  // resource_metadata pointer is how Claude / ChatGPT find "Sign in with Skill Lab".
  if (status === 401) res.set('WWW-Authenticate',
    `Bearer realm="skilllab-mcp", resource_metadata="${oauth.publicBase(req)}/.well-known/oauth-protected-resource/mcp"`);
  return res.status(status).json({ jsonrpc: '2.0', error: { code: -32001, message }, id: null });
}

// The college behind a token, checked (paused colleges and colleges without AI refuse).
async function collegeFor(orgId, res, req) {
  const org = await require('./org').load().then(c => c.byId.get(String(orgId)));
  if (!org) { deny(res, 401, 'This connection is not linked to a college.', req); return null; }
  if (org.status === 'suspended') { deny(res, 403, `${org.name}'s subscription is paused.`, req); return null; }
  if (org.modules?.ai === false) { deny(res, 403, `${org.name} has not switched on AI connections.`, req); return null; }
  return org;
}

// "Sign in with Skill Lab" access token → the same req.user / req.org as a personal token.
async function oauthAuth(req, res, next, plain) {
  const d = oauth.verifyAccess(plain, `${oauth.publicBase(req)}/mcp`);
  if (!d) return deny(res, 401, 'Sign in again: this AI connection has expired.', req);
  const grant = await OAuthGrant.findOne({ _id: d.gid }).setOptions({ allOrgs: true }).lean();
  if (!grant || grant.revokedAt) return deny(res, 401, 'This AI connection was removed. Add the connector again to sign in.', req);
  const user = await User.findById(d.id).select('-password');
  if (!user || (user.tokenVersion || 0) !== d.v) return deny(res, 401, 'Your password changed. Sign in again.', req);
  if (roleIn(user, grant.org) !== 'superadmin') return deny(res, 401, 'Only a college admin can use this connection.', req);
  if (rateLimited(String(grant._id))) return deny(res, 429, 'Too many requests — slow down (limit 120 per minute).', req);
  if (!grant.lastUsedAt || Date.now() - new Date(grant.lastUsedAt).getTime() > 60 * 1000)
    OAuthGrant.updateOne({ _id: grant._id }, { lastUsedAt: new Date() }).setOptions({ allOrgs: true }).catch(() => {});
  const org = await collegeFor(grant.org, res, req);
  if (!org) return;
  req.org = org;
  req.user = asRequestUser(user, 'superadmin', org._id);
  req.apiToken = { _id: grant._id, name: `${grant.clientName || 'AI app'} (signed in)` };
  tenant.run(org._id, next);
}

exports.mcpAuth = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    const plain  = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (plain && !plain.startsWith(ApiToken.TOKEN_PREFIX)) return await oauthAuth(req, res, next, plain);
    if (!plain)
      return deny(res, 401, 'Sign in to Skill Lab (or use a token from "Connect AI" in the Skill Lab app).', req);

    // the token decides the college (AI apps call from no college web address)
    const token = await ApiToken.findOne({ hash: ApiToken.hashToken(plain) }).setOptions({ allOrgs: true });
    if (!token || !token.isUsable())
      return deny(res, 401, 'This token is invalid, revoked or expired. Generate a new one under "Connect AI".', req);

    const user = await User.findById(token.user).select('-password');
    const role = roleIn(user, token.org);
    if (!role)
      return deny(res, 401, 'The account behind this token is inactive.', req);

    if (rateLimited(token._id.toString()))
      return deny(res, 429, 'Too many requests — slow down (limit 120 per minute).', req);

    // Record last use at most once a minute (avoids a write on every call).
    if (!token.lastUsedAt || Date.now() - token.lastUsedAt.getTime() > 60 * 1000) {
      ApiToken.updateOne({ _id: token._id }, { lastUsedAt: new Date() }).setOptions({ allOrgs: true }).catch(() => {});
    }

    const org = await collegeFor(token.org, res, req);
    if (!org) return;
    req.org = org;
    req.user = asRequestUser(user, role, org._id);
    req.apiToken = token;
    tenant.run(org._id, next);
  } catch (err) {
    return deny(res, 500, 'Auth check failed', req);
  }
};
