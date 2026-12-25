/**
 * A participant's sign-in methods, as Account shows them and the unlink guard
 * enforces them: one query, one meaning of «has a password».
 */

/**
 * What restoration writes in place of a password hash (`recovery-plan.ts`):
 * email recovery stays possible, signing in with a password does not.
 */
export const recoveryMarker = 'recovery-proof-required';

/** `usable`: a password signs in. `recovery`: only email recovery can set one. `none`: no password record. */
export type PasswordState = 'usable' | 'recovery' | 'none';
export type SignInMethods = { google: { id: string } | false; password: PasswordState };

export async function signInMethods(db: D1Database, userId: string): Promise<SignInMethods> {
  const rows = (await db.prepare(
    "SELECT id,providerId,CASE WHEN password IS NULL THEN 'none' WHEN password=? THEN 'recovery' ELSE 'usable' END AS password FROM account WHERE userId=?",
  ).bind(recoveryMarker, userId).all<{ id: string; providerId: string; password: PasswordState }>()).results;
  const google = rows.find(row => row.providerId === 'google');
  const credential = rows.find(row => row.providerId === 'credential');
  return { google: google ? { id: google.id } : false, password: credential?.password ?? 'none' };
}

/** Google can go only while a password that signs in remains; nothing removes a password. */
export const canUnlinkGoogle = (methods: SignInMethods, accountId: unknown) =>
  methods.google !== false && methods.google.id === accountId && methods.password === 'usable';
