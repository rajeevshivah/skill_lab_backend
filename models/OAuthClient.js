const mongoose = require('mongoose');

// ─────────────────────────────────────────────────────────────────────
//  An AI app that registered itself to "Sign in with Skill Lab" (OAuth).
//  Claude (web, phone, desktop), ChatGPT and similar register on their own
//  the first time someone adds the connector (dynamic client registration).
//
//  Platform-wide, not per college: the same Claude app can be used by any
//  college. Which college and which person it acts for is decided when a
//  person signs in (models/OAuthGrant.js).
// ─────────────────────────────────────────────────────────────────────
const oauthClientSchema = new mongoose.Schema({
  clientId:     { type: String, required: true, unique: true },
  name:         { type: String, default: 'AI app', maxlength: 100 },
  redirectUris: { type: [String], required: true },
  // 'none' = public app with PKCE only; else it also sends a secret (only its hash is kept)
  authMethod:   { type: String, enum: ['none', 'client_secret_post', 'client_secret_basic'], default: 'none' },
  secretHash:   { type: String, default: null },
}, { timestamps: true });

module.exports = mongoose.model('OAuthClient', oauthClientSchema);
