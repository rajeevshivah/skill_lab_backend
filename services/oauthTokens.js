// ─────────────────────────────────────────────────────────────────────
//  Small helpers shared by "Sign in with Skill Lab" (routes/oauth.js) and the
//  /mcp door (middleware/mcpAuth.js).
//
//  Access tokens are short JWTs signed with a key DERIVED from JWT_SECRET
//  (never the website's own key), so an AI access token can never be used as
//  a website login, and a website login can never be used at /mcp.
// ─────────────────────────────────────────────────────────────────────
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const ACCESS_TTL_S   = 60 * 60;                 // 1 hour
const REFRESH_TTL_MS = 60 * 24 * 3600 * 1000;   // 60 days
const CODE_TTL_MS    = 5 * 60 * 1000;           // 5 minutes

const key = () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update('mcp-oauth-access-v1').digest('hex');
};
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const random = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

// The public address of this backend, e.g. https://skill-lab-backend-t3th.onrender.com
// (PUBLIC_BASE_URL when set; else worked out from the request Render forwards).
function publicBase(req) {
  const fromEnv = process.env.PUBLIC_BASE_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  return `${proto}://${req.get('host')}`;
}

function signAccess({ grant, user, org }, audience) {
  return jwt.sign({ kind: 'mcp-oauth', gid: String(grant), id: String(user._id), org: String(org), v: user.tokenVersion || 0 },
    key(), { expiresIn: ACCESS_TTL_S, audience });
}
// → the payload, or null when it is not a valid, unexpired access token for this audience
function verifyAccess(token, audience) {
  try {
    const d = jwt.verify(token, key(), { audience });
    return d.kind === 'mcp-oauth' ? d : null;
  } catch { return null; }
}

// PKCE (S256): the app proves it is the one that started the sign-in.
const pkceOk = (verifier, challenge) =>
  !!verifier && !!challenge && /^[A-Za-z0-9\-._~]{43,128}$/.test(verifier) &&
  crypto.createHash('sha256').update(verifier).digest('base64url') === challenge;

module.exports = { ACCESS_TTL_S, REFRESH_TTL_MS, CODE_TTL_MS, sha256, random, publicBase, signAccess, verifyAccess, pkceOk };
