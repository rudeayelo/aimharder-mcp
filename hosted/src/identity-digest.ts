/**
 * Keyed digests of what identifies a person at AimHarder. The database holds
 * these and never the values. The key is a platform secret of its own,
 * `IDENTITY_KEY`, which the operator also holds: changing it means computing
 * the links again from the encrypted connections
 * (`scripts/prepare-identity-links.ts`).
 */

/** What a digest stands for; the same value gives unrelated digests in two kinds. */
export type DigestKind = 'identity' | 'email' | 'attempt-email' | 'attempt-address' | 'registration-address';

const encode = (value: string) => new TextEncoder().encode(value);

/** `IDENTITY_KEY`, or null when it is missing or too short to use. */
export const usableIdentityKey = (key: string | undefined) => key && key.length >= 32 ? key : null;

/** AimHarder emails are compared without case or surrounding spaces. */
export const aimharderEmail = (value: string) => value.trim().toLowerCase();

export async function keyedDigest(identityKey: string, kind: DigestKind, value: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encode(identityKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encode(`${kind}\0${value}`));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
}
export const identityDigest = (identityKey: string, identity: number) => keyedDigest(identityKey, 'identity', String(identity));
export const emailDigest = (identityKey: string, email: string) => keyedDigest(identityKey, 'email', aimharderEmail(email));
