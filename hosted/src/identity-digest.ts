/**
 * Keyed digests of what identifies a person at AimHarder. The database holds
 * these and never the values: the key comes from `AUTH_SECRET` under its own
 * label, so rotating that secret means computing them again from the encrypted
 * connections (`scripts/prepare-identity-links.ts`).
 */
const label = 'aimharder-identity-digest-v1';

/** What a digest stands for; the same value gives unrelated digests in two kinds. */
export type DigestKind = 'identity' | 'email' | 'attempt-email' | 'attempt-address';

const encode = (value: string) => new TextEncoder().encode(value);

/** AimHarder emails are compared without case or surrounding spaces. */
export const aimharderEmail = (value: string) => value.trim().toLowerCase();

export async function keyedDigest(secret: string, kind: DigestKind, value: string): Promise<string> {
  const material = await crypto.subtle.importKey('raw', encode(secret), 'HKDF', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: encode(label) },
    material, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encode(`${kind}\0${value}`));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
}
export const identityDigest = (secret: string, identity: number) => keyedDigest(secret, 'identity', String(identity));
export const emailDigest = (secret: string, email: string) => keyedDigest(secret, 'email', aimharderEmail(email));
