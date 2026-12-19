const mongoose = require('mongoose');

// ─────────────────────────────────────────────────────────────────────
//  One "Sign in with Skill Lab" connection: a person allowed one AI app
//  (models/OAuthClient.js) to act as them in one college.
//
//  Life of a grant (routes/oauth.js):
//    1. they sign in on the consent page  → a one-time code (5 minutes)
//    2. the AI app swaps the code         → an access token (1 hour) + a refresh token (60 days)
//    3. the AI app refreshes              → a new pair; the old refresh token stops working
//  Revoking the grant (Connect AI page, or the app's revoke call) ends it at once.
//  Only hashes of the code and refresh token are kept, never the values.
// ─────────────────────────────────────────────────────────────────────
const oauthGrantSchema = new mongoose.Schema({
  clientId:        { type: String, required: true, index: true },
  clientName:      { type: String, default: '' },
  user:            { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  redirectUri:     { type: String, required: true },
  codeHash:        { type: String, default: null, index: true },
  codeChallenge:   { type: String, default: null },
  codeExpiresAt:   { type: Date, default: null },
  refreshHash:     { type: String, default: null, index: true },
  refreshExpiresAt:{ type: Date, default: null },
  lastUsedAt:      { type: Date, default: null },
  revokedAt:       { type: Date, default: null },
}, { timestamps: true });

oauthGrantSchema.plugin(require('../services/tenant').plugin);   // college wall: belongs to one college
module.exports = mongoose.model('OAuthGrant', oauthGrantSchema);
