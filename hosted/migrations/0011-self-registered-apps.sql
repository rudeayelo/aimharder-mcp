/* AI apps register themselves (docs/adr/2026-12-28-ai-apps-register-themselves.md). */
/* Registrations of the last hour, counted per caller address. Keyed digests only, like portal_sign_in_attempt; the scheduled maintenance removes old rows. */
CREATE TABLE portal_client_registration (
  id TEXT PRIMARY KEY NOT NULL,
  addressDigest TEXT NOT NULL,
  createdAt INTEGER NOT NULL
);
CREATE INDEX portal_client_registration_address ON portal_client_registration(addressDigest, createdAt);
/* The callback a grant's authorization returned to, so Settings names the app as its consent page did. Null for grants from before. */
ALTER TABLE portal_mcp_grant ADD COLUMN callback TEXT;
