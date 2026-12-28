/* Which AimHarder account each person signs in with. Keyed digests only (src/identity-digest.ts):
   the numeric account ID and the email stay readable only inside the encrypted connection.
   emailDigest is empty after another AimHarder account proved it owns that email. */
CREATE TABLE portal_aimharder_identity (
  userId TEXT PRIMARY KEY NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  identityDigest TEXT UNIQUE NOT NULL,
  emailDigest TEXT UNIQUE
);
/* Failed sign-in attempts of the last minutes, and the ones being checked now. Digests only; the scheduled maintenance removes old rows. */
CREATE TABLE portal_sign_in_attempt (
  id TEXT PRIMARY KEY NOT NULL,
  emailDigest TEXT NOT NULL,
  addressDigest TEXT NOT NULL,
  createdAt INTEGER NOT NULL
);
CREATE INDEX portal_sign_in_attempt_email ON portal_sign_in_attempt(emailDigest, createdAt);
CREATE INDEX portal_sign_in_attempt_address ON portal_sign_in_attempt(addressDigest, createdAt);
