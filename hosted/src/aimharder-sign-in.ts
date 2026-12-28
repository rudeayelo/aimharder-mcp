/**
 * Signing in with the AimHarder account: the only way into the portal.
 *
 * One operation: is this somebody we may ask AimHarder about, does AimHarder
 * accept the email and password, which person is it, save the connection, open
 * the session. The person is AimHarder's numeric account ID, never the email.
 * Nobody signs in without AimHarder's answer, and the saved password is never
 * compared in its place. Repeating a sign-in finishes one that stopped halfway.
 *
 * Better Auth keeps the sessions; this module never writes a cookie or a
 * session. Neither the password, the AimHarder email nor the account ID leaves
 * here except into the encrypted connection and as keyed digests.
 */
import { AimHarderClient } from '../../src/client.js';
import { AimHarderError } from '../../src/errors.js';
import { getIP } from 'better-auth/api';
import { accountOperation, sameCredentials, type AcceptedSignIn } from './account-connection.js';
import { openInvitation, participant, type Invitation } from './admission.js';
import type { createAuth, HostedEnvironment } from './auth.js';
import { emailDigest, identityDigest, keyedDigest, aimharderEmail, usableIdentityKey } from './identity-digest.js';
import { classifyError } from './telemetry.js';
import { decryptConnection, type ConnectionRow } from './vault.js';

/**
 * Why nobody was signed in. `refused` says no more than that: AimHarder
 * rejected the details, this service did not ask it, or it did and the account
 * may not enter (suspended, or its email or invitation is another person's).
 */
export type SignInFailure = 'refused' | 'too-many-attempts' | 'limited' | 'not-responding' | 'no-gym' | 'not-completed';
/** `noGym`: the person is in, and the only thing to do is in Account. */
export type SignInResult = { session: Response; noGym: boolean } | { failure: SignInFailure };

const attemptWindow = 15 * 60_000;
const attemptsPerEmail = 5;
const attemptsPerAddress = 20;

/**
 * Counts this attempt before AimHarder hears about it, or answers null when the
 * limit is reached. One statement, so parallel requests cannot pass together.
 * Every attempt counts, eligible or not: the limit does not tell who takes part.
 */
async function reserveAttempt(env: HostedEnvironment, identityKey: string, request: Request, email: string) {
  // Cloudflare's address of the caller (an IPv6 one by its /64); requests without one share a count.
  const address = getIP(request, { advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } } }) ?? 'unknown';
  const id = crypto.randomUUID();
  const byEmail = await keyedDigest(identityKey, 'attempt-email', aimharderEmail(email));
  const byAddress = await keyedDigest(identityKey, 'attempt-address', address);
  const now = Date.now();
  const reserved = await env.AUTH_DB.prepare(`INSERT INTO portal_sign_in_attempt (id,emailDigest,addressDigest,createdAt) SELECT ?1,?2,?3,?4
    WHERE (SELECT COUNT(*) FROM portal_sign_in_attempt WHERE emailDigest=?2 AND createdAt>?5)<?6
      AND (SELECT COUNT(*) FROM portal_sign_in_attempt WHERE addressDigest=?3 AND createdAt>?5)<?7`)
    .bind(id, byEmail, byAddress, now, now - attemptWindow, attemptsPerEmail, attemptsPerAddress).run();
  if (!reserved.meta.changes) return null;
  return {
    /** Not a failed attempt: AimHarder did not judge it, or the details were right. */
    release: () => env.AUTH_DB.prepare('DELETE FROM portal_sign_in_attempt WHERE id=?').bind(id).run(),
    /** A successful sign-in clears what the email had counted; the addresses that failed keep their count. */
    clear: () => env.AUTH_DB.batch([
      env.AUTH_DB.prepare('DELETE FROM portal_sign_in_attempt WHERE id=?').bind(id),
      env.AUTH_DB.prepare("UPDATE portal_sign_in_attempt SET emailDigest='' WHERE emailDigest=?").bind(byEmail),
    ]),
  };
}
/** Attempts that no longer count, for the scheduled maintenance. */
export const removeOldAttempts = (env: HostedEnvironment, now: number) =>
  env.AUTH_DB.prepare('DELETE FROM portal_sign_in_attempt WHERE createdAt<=?').bind(now - attemptWindow).run();

type Credentials = { email: string; password: string; invitation: string };

/** What AimHarder answered, or why there is no answer to use. */
async function askAimHarder(env: HostedEnvironment, username: string, password: string): Promise<AcceptedSignIn | { failure: SignInFailure }> {
  try {
    const { identity, gyms } = await new AimHarderClient({ username, password, gymTimeZones: {}, defaultGym: undefined }).identifyAccount();
    return { username, password, identity, gyms: gyms.map(gym => gym.id) };
  } catch (error) {
    env.TELEMETRY?.httpOutcome(classifyError(error));
    const code = error instanceof AimHarderError ? error.code : '';
    return { failure: code === 'AUTHENTICATION_FAILED' ? 'refused' : code === 'ACCESS_RESTRICTED' ? 'limited' : code === 'REQUEST_FAILED' ? 'not-responding' : 'not-completed' };
  }
}

/** The active participant who last signed in with this AimHarder email. */
async function activeOwnerOf(env: HostedEnvironment, hashedEmail: string): Promise<string | null> {
  const owner = await env.AUTH_DB.prepare('SELECT userId FROM portal_aimharder_identity WHERE emailDigest=?').bind(hashedEmail).first<{ userId: string }>();
  return owner && await participant(env, owner.userId) ? owner.userId : null;
}

/** An address belongs to one person: whether somebody else who takes part has it. */
async function addressTaken(env: HostedEnvironment, address: string, userId: string | null): Promise<boolean> {
  return Boolean(await env.AUTH_DB.prepare('SELECT u.id FROM user u JOIN portal_participant p ON p.userId=u.id WHERE u.email=? AND u.id IS NOT ?').bind(address, userId).first());
}

/**
 * A person who already has an account consumes an invitation: it becomes theirs,
 * with its address and the AimHarder email they signed in with. False when the
 * invitation stopped being usable meanwhile, or the person was suspended.
 */
async function takeInvitation(env: HostedEnvironment, userId: string, invitation: Invitation, hashedEmail: string): Promise<boolean> {
  const now = Date.now();
  const taken = 'EXISTS (SELECT 1 FROM portal_invitation WHERE id=? AND acceptedUserId=? AND acceptedAt=?)';
  const [claimed] = await env.AUTH_DB.batch([
    env.AUTH_DB.prepare("UPDATE portal_invitation SET acceptedUserId=?,acceptedAt=? WHERE id=? AND revokedAt IS NULL AND acceptedAt IS NULL AND expiresAt>? AND EXISTS (SELECT 1 FROM portal_participant WHERE userId=? AND status='active')").bind(userId, now, invitation.id, now, userId),
    env.AUTH_DB.prepare(`DELETE FROM user WHERE email=? AND id<>? AND NOT EXISTS (SELECT 1 FROM portal_participant WHERE userId=user.id) AND ${taken}`).bind(invitation.email, userId, invitation.id, userId, now),
    env.AUTH_DB.prepare(`UPDATE user SET email=?,updatedAt=? WHERE id=? AND email<>? AND ${taken}`).bind(invitation.email, new Date(now).toISOString(), userId, invitation.email, invitation.id, userId, now),
    env.AUTH_DB.prepare(`UPDATE portal_aimharder_identity SET emailDigest=NULL WHERE emailDigest=? AND userId<>? AND ${taken}`).bind(hashedEmail, userId, invitation.id, userId, now),
    env.AUTH_DB.prepare(`UPDATE portal_aimharder_identity SET emailDigest=? WHERE userId=? AND ${taken}`).bind(hashedEmail, userId, invitation.id, userId, now),
  ]);
  return claimed!.meta.changes > 0;
}

/**
 * A new person: the account, its AimHarder identity, its admission and the used
 * invitation are one write, or none. Null when the invitation or the identity
 * was used by another request meanwhile.
 */
async function admitPerson(env: HostedEnvironment, invitation: Invitation, hashedIdentity: string, hashedEmail: string): Promise<string | null> {
  const userId = crypto.randomUUID();
  const now = Date.now();
  const moment = new Date(now).toISOString();
  const usable = 'EXISTS (SELECT 1 FROM portal_invitation WHERE id=? AND revokedAt IS NULL AND acceptedAt IS NULL AND expiresAt>?)';
  const created = 'EXISTS (SELECT 1 FROM user WHERE id=?)';
  const [, person] = await env.AUTH_DB.batch([
    // A sign-up from before that never became a participant must not keep the address.
    env.AUTH_DB.prepare(`DELETE FROM user WHERE email=? AND NOT EXISTS (SELECT 1 FROM portal_participant WHERE userId=user.id) AND ${usable}`).bind(invitation.email, invitation.id, now),
    // The invitation reached this address, so it counts as verified.
    env.AUTH_DB.prepare(`INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) SELECT ?,'',?,1,?,? WHERE ${usable} AND NOT EXISTS (SELECT 1 FROM portal_aimharder_identity WHERE identityDigest=?)`)
      .bind(userId, invitation.email, moment, moment, invitation.id, now, hashedIdentity),
    env.AUTH_DB.prepare(`UPDATE portal_aimharder_identity SET emailDigest=NULL WHERE emailDigest=? AND ${created}`).bind(hashedEmail, userId),
    env.AUTH_DB.prepare(`INSERT INTO portal_aimharder_identity (userId,identityDigest,emailDigest) SELECT ?,?,? WHERE ${created}`).bind(userId, hashedIdentity, hashedEmail, userId),
    env.AUTH_DB.prepare(`UPDATE portal_invitation SET acceptedUserId=?,acceptedAt=? WHERE id=? AND ${created}`).bind(userId, now, invitation.id, userId),
    env.AUTH_DB.prepare(`INSERT INTO portal_participant (userId,invitationId,role,admittedAt) SELECT ?,id,role,? FROM portal_invitation WHERE id=? AND acceptedUserId=?`).bind(userId, now, invitation.id, userId),
  ]);
  return person!.meta.changes ? userId : null;
}

/** Whose account the AimHarder identity opens, admitting a new person who brings a valid invitation. */
async function resolvePerson(env: HostedEnvironment, identityKey: string, token: string, accepted: AcceptedSignIn): Promise<{ userId: string } | { failure: SignInFailure }> {
  const hashedIdentity = await identityDigest(identityKey, accepted.identity);
  const hashedEmail = await emailDigest(identityKey, accepted.username);
  // A second look when another request used the invitation or the identity in between.
  for (let look = 0; look < 2; look++) {
    const invitation = await openInvitation(env, token);
    const known = await env.AUTH_DB.prepare('SELECT userId FROM portal_aimharder_identity WHERE identityDigest=?').bind(hashedIdentity).first<{ userId: string }>();
    if (known) {
      if (!await participant(env, known.userId)) return { failure: 'refused' };
      if (!invitation) return await activeOwnerOf(env, hashedEmail) === known.userId ? known : { failure: 'refused' };
      if (await addressTaken(env, invitation.email, known.userId)) return { failure: 'refused' };
      if (await takeInvitation(env, known.userId, invitation, hashedEmail)) return known;
    } else {
      if (!invitation || await addressTaken(env, invitation.email, null)) return { failure: 'refused' };
      if (!accepted.gyms.length) return { failure: 'no-gym' };
      const userId = await admitPerson(env, invitation, hashedIdentity, hashedEmail);
      if (userId) return { userId };
    }
  }
  return { failure: 'refused' };
}

/**
 * The saved connections this sign-in may replace, as they are before AimHarder
 * is asked. An invitation may bring anybody back, with an AimHarder email this
 * service has not seen, so with one it reads everybody's.
 */
async function savedBefore(env: HostedEnvironment, owner: string | null, invited: boolean): Promise<Map<string, ConnectionRow>> {
  const rows = await env.AUTH_DB.prepare('SELECT userId,revision,envelope FROM portal_aimharder_connection WHERE ? OR userId=?').bind(invited ? 1 : 0, owner).all<ConnectionRow>();
  return new Map(rows.results.map(row => [row.userId, row]));
}

async function enter(request: Request, env: HostedEnvironment, identityKey: string, auth: ReturnType<typeof createAuth>, credentials: Credentials): Promise<SignInResult> {
  const username = credentials.email.trim();
  const invited = Boolean(await openInvitation(env, credentials.invitation));
  const owner = await activeOwnerOf(env, await emailDigest(identityKey, username));
  if (!invited && !owner) return { failure: 'refused' };
  const saved = await savedBefore(env, owner, invited);
  const accepted = await askAimHarder(env, username, credentials.password);
  if ('failure' in accepted) return accepted;
  const person = await resolvePerson(env, identityKey, credentials.invitation, accepted);
  if ('failure' in person) return person;
  const connection = saved.get(person.userId);
  const stored = connection && await decryptConnection(env, connection).catch(() => null);
  // Other credentials end the person's sessions, before they are saved: stopping here ends too many and never too few.
  if (connection && !(stored && sameCredentials(stored, accepted))) await (await auth.$context).internalAdapter.deleteUserSessions(person.userId);
  // Saved only over that connection: AimHarder may have accepted a newer password while this request waited.
  const answer = await accountOperation(env, person.userId, { kind: 'sign-in', input: { ...accepted, revision: connection?.revision ?? null } });
  if (!answer.ok) return { failure: 'not-completed' };
  const session = await auth.openSession(request, person.userId);
  return session.ok ? { session, noGym: !accepted.gyms.length } : { failure: 'not-completed' };
}

/** Signs in with an AimHarder email and password, with an invitation (its token) or without one (empty). */
export async function signInWithAimHarder(request: Request, env: HostedEnvironment, auth: ReturnType<typeof createAuth>, credentials: Credentials): Promise<SignInResult> {
  // Without the key nobody can be recognized, and it is not their fault.
  const identityKey = usableIdentityKey(env.IDENTITY_KEY);
  if (!identityKey) {
    env.TELEMETRY?.httpOutcome({ outcome: 'technical_failure', code: 'IDENTITY_KEY_UNAVAILABLE' });
    return { failure: 'not-completed' };
  }
  // No AimHarder account has these: there is nothing to ask or to count.
  if (!credentials.email.trim() || credentials.email.length > 512 || !credentials.password.trim() || credentials.password.length > 4096) return { failure: 'refused' };
  const attempt = await reserveAttempt(env, identityKey, request, credentials.email);
  if (!attempt) return { failure: 'too-many-attempts' };
  let result: SignInResult | undefined;
  try { return result = await enter(request, env, identityKey, auth, credentials); }
  finally {
    if (result && 'session' in result) await attempt.clear();
    else if (result?.failure !== 'refused') await attempt.release();
  }
}
