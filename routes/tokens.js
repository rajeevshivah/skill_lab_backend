const express     = require('express');
const ApiToken    = require('../models/ApiToken');
const McpAuditLog = require('../models/McpAuditLog');
const OAuthGrant  = require('../models/OAuthGrant');
const { protect } = require('../middleware/auth');
const router      = express.Router();

// Every route here uses the normal website login (JWT). A user manages
// only THEIR OWN tokens. Superadmin can additionally see everyone's AI activity.

const MAX_ACTIVE_TOKENS = 5;
const ALLOWED_EXPIRY_DAYS = [30, 90, 365, 0]; // 0 = never expires

// Where AI apps should connect. Set PUBLIC_BASE_URL on Render to be exact,
// e.g. https://skill-lab-backend-t3th.onrender.com — otherwise we derive it.
function mcpUrl(req) {
  const base = (process.env.PUBLIC_BASE_URL ||
    `${(req.headers['x-forwarded-proto'] || req.protocol).split(',')[0]}://${req.get('host')}`).replace(/\/+$/, '');
  return `${base}/mcp`;
}

const publicShape = (t) => ({
  _id: t._id, name: t.name, prefix: t.prefix,
  createdAt: t.createdAt, lastUsedAt: t.lastUsedAt, expiresAt: t.expiresAt,
  expired: !!(t.expiresAt && t.expiresAt.getTime() < Date.now()),
});

// AI apps I connected with "Sign in with Skill Lab" (routes/oauth.js) that are still signed in
const connectionShape = (g) => ({ _id: g._id, app: g.clientName || 'AI app', connectedAt: g.createdAt, lastUsedAt: g.lastUsedAt, expiresAt: g.refreshExpiresAt });
const myConnections = (user) => OAuthGrant.find({ user: user._id, revokedAt: null, refreshExpiresAt: { $gt: new Date() } }).sort('-createdAt').lean();

// GET /api/tokens — my active tokens, my signed-in AI apps, and the MCP URL to paste into AI apps.
// canSignIn: only superadmin may connect Claude web/phone or ChatGPT by signing in.
router.get('/', protect, async (req, res) => {
  try {
    const [tokens, connections] = await Promise.all([
      ApiToken.find({ user: req.user._id, revokedAt: null }).sort('-createdAt'), myConnections(req.user)]);
    res.json({ tokens: tokens.map(publicShape), connections: connections.map(connectionShape), mcpUrl: mcpUrl(req), canSignIn: req.user.role === 'superadmin' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// DELETE /api/tokens/connections/:id — sign one of MY connected AI apps out (it stops working at once)
router.delete('/connections/:id', protect, async (req, res) => {
  try {
    const r = await OAuthGrant.updateOne({ _id: req.params.id, user: req.user._id, revokedAt: null }, { revokedAt: new Date() });
    if (!r.matchedCount) return res.status(404).json({ message: 'Connection not found.' });
    res.json({ ok: true });
  } catch (err) { res.status(400).json({ message: 'Could not remove that connection.' }); }
});

// POST /api/tokens  body: { name, expiresInDays }
// Returns the plain token ONCE. It can never be shown again.
router.post('/', protect, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim().slice(0, 60);
    if (!name) return res.status(400).json({ message: 'Give the token a name, e.g. "Claude on my laptop".' });

    const days = req.body.expiresInDays === undefined ? 90 : Number(req.body.expiresInDays);
    if (!ALLOWED_EXPIRY_DAYS.includes(days))
      return res.status(400).json({ message: 'Expiry must be 30, 90, 365 days or never.' });

    const active = await ApiToken.countDocuments({ user: req.user._id, revokedAt: null });
    if (active >= MAX_ACTIVE_TOKENS)
      return res.status(400).json({ message: `You already have ${MAX_ACTIVE_TOKENS} tokens. Revoke one first.` });

    const { plain, hash, prefix } = ApiToken.generate();
    const record = await ApiToken.create({
      user: req.user._id, name, hash, prefix,
      expiresAt: days ? new Date(Date.now() + days * 86400000) : null,
    });
    res.status(201).json({ token: plain, record: publicShape(record), mcpUrl: mcpUrl(req) });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// DELETE /api/tokens/:id — revoke one of MY tokens (it stops working immediately)
router.delete('/:id', protect, async (req, res) => {
  try {
    const t = await ApiToken.findOne({ _id: req.params.id, user: req.user._id, revokedAt: null });
    if (!t) return res.status(404).json({ message: 'Token not found' });
    t.revokedAt = new Date();
    await t.save();
    res.json({ message: 'Token revoked' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// GET /api/tokens/activity — recent AI tool calls.
// Trainers see their own; superadmin sees everyone's.
router.get('/activity', protect, async (req, res) => {
  try {
    const filter = req.user.role === 'superadmin' ? {} : { user: req.user._id };
    if (req.query.kind === 'write') filter.kind = 'write';
    const rows = await McpAuditLog.find(filter)
      .populate('user', 'name')
      .sort('-createdAt')
      .limit(Math.min(parseInt(req.query.limit) || 50, 200));
    res.json({
      activity: rows.map(r => ({
        _id: r._id, at: r.createdAt, user: r.user?.name || '—', tokenName: r.tokenName,
        tool: r.tool, kind: r.kind || 'read', args: r.args, ok: r.ok, error: r.error, durationMs: r.durationMs,
      })),
    });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

module.exports = router;
