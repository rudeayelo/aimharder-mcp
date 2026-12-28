import type { HostedEnvironment } from './auth.js';
import type { ActivityFeature } from './activity-policy.js';
import { AimHarderError } from '../../src/errors.js';
import { uncertainDeletionNotice } from '../../src/client.js';

/**
 * What a hosted person reads in the AI chat. The shared client writes its error
 * messages for the local server («restart», `AIMHARDER_…` variables); here they
 * are replaced by code, naming the portal page that fixes the problem. Codes,
 * statuses and every other structured field stay as they are.
 */
type SafeError = { code: string; message: string; accessibleGymIds?: string[] };

/** Where the person fixes it: signing in again saves the current password, and Settings › Account has the default gym. */
const signIn = (env: HostedEnvironment) => new URL('/sign-in', env.BASE_URL).href;
const account = (env: HostedEnvironment) => `Settings › Account: ${new URL('/account', env.BASE_URL).href}`;

const messages: Record<string, (env: HostedEnvironment) => string> = {
  // Also raised for an unrecognized login answer, so the cause is not asserted.
  AUTHENTICATION_FAILED: env => `The sign-in to AimHarder could not be completed. If the AimHarder password changed, sign in to this service with the new one: ${signIn(env)}`,
  DEFAULT_GYM_REQUIRED: env => `This AimHarder account reaches several gyms and none is the default. Choose the default gym in ${account(env)}`,
  // Also raised when the same gym reappears under another membership.
  GYM_NOT_ACCESSIBLE: env => `Access to the gym could not be verified. If the default gym is no longer available, choose it again in ${account(env)}`,
  INVALID_CONFIGURATION: env => `The saved AimHarder settings could not be used. Check them in ${account(env)}`,
  // Zone overrides are an operator setting, not a portal one: there is no page to send the person to.
  INVALID_TIME_ZONE_CONFIGURATION: () => 'The saved settings for this account’s gyms could not be used. Nothing was sent for this request.',
  GYM_TIME_ZONE_REQUIRED: () => 'The gym’s local dates could not be established. No date query was made.',
  CONFIRMED_GYM_TIME_ZONE_REQUIRED: () => 'The gym’s local time could not be established for this action. Nothing was prepared or sent.',
  // Also the code of failures inside the service, and a read may already have been retried once.
  REQUEST_FAILED: () => 'AimHarder did not respond as expected, or the service could not complete the request. Try again later.',
  // The hosted service always requires deletion confirmation; the shared text says «when enabled».
  INVALID_ACTIVITY_DELETION_EXECUTION_QUERY: () => 'Supply a fresh deletion reference, its exact sourceActivityId, and confirmed: true after the account holder confirms the exact preview.',
};

export function chatError(env: HostedEnvironment, error: SafeError): SafeError {
  const message = messages[error.code];
  return message ? { ...error, message: message(env) } : error;
}

/** A failed account operation as the chat shows it: statuses without text get one. */
export function chatFailure(env: HostedEnvironment, envelope: Record<string, unknown>): Record<string, unknown> {
  const error = envelope.error;
  if (error && typeof error === 'object' && typeof (error as SafeError).code === 'string')
    return { ...envelope, error: chatError(env, error as SafeError) };
  if (envelope.status === 'not-connected')
    return { ...envelope, message: `No AimHarder sign-in is saved for this account. Sign in with AimHarder: ${signIn(env)}` };
  // Reached before any AimHarder request of this call; an earlier action is not covered.
  if (envelope.status === 'unavailable')
    return { ...envelope, message: 'The service could not use this account’s saved AimHarder sign-in for this request. Nothing was sent for this request.' };
  return envelope;
}

/** The catalog code whose shared message a result carries as text, if any. */
function catalogCode(text: string) {
  return Object.keys(messages).find(code => new AimHarderError(code as never).message === text);
}

/**
 * A successful result as the chat shows it. Two shared texts can sit inside one:
 * the error message that ended a partial activity read, and the uncertain-deletion
 * notice. Entries, dates and every other field stay as they are.
 */
export function chatResult(env: HostedEnvironment, kind: string, result: Record<string, unknown>): Record<string, unknown> {
  if (kind === 'personal-activity') {
    const coverage = result.coverage as Record<string, unknown> | undefined;
    const code = typeof coverage?.reason === 'string' ? catalogCode(coverage.reason) : undefined;
    return code ? { ...result, coverage: { ...coverage, reason: messages[code]!(env) } } : result;
  }
  if (kind === 'execute-activity-deletion' && Array.isArray(result.notices) && result.notices.includes(uncertainDeletionNotice))
    return { ...result, notices: result.notices.map(notice => notice === uncertainDeletionNotice
      ? 'The DELETE transport or response was uncertain. A new explicitly requested attempt requires a new exact preview and separate confirmation.' : notice) };
  return result;
}

/**
 * A role rule of this service, never an AimHarder answer. It claims nothing about
 * what was sent: the same check also guards read-back of a possibly sent action.
 */
export function activityNotAllowedMessage(feature: ActivityFeature) {
  return feature === 'publication'
    ? 'This service does not allow this account to publish activity entries.'
    : 'This service does not allow this account to delete activity entries.';
}

/** The grant check of this service stopped the action; it may also guard read-back, so nothing about sending is claimed. */
export const clientAccessInactiveMessage = 'This AI app’s access to the account is no longer active.';
