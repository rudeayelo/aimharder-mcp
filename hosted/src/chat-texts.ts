import type { HostedEnvironment } from './auth.js';
import type { ActivityFeature } from './activity-policy.js';

/**
 * What a hosted person reads in the AI chat. The shared client writes its error
 * messages for the local server («restart», `AIMHARDER_…` variables); here they
 * are replaced by code, naming the portal page that fixes the problem. Codes,
 * statuses and every other structured field stay as they are.
 */
type SafeError = { code: string; message: string; accessibleGymIds?: string[] };

/** Where the person fixes it. Every place is the AimHarder connection page today. */
function connection(env: HostedEnvironment, section = '') {
  return `Settings › AimHarder connection${section}: ${new URL('/aimharder', env.BASE_URL).href}`;
}

const messages: Record<string, (env: HostedEnvironment) => string> = {
  AUTHENTICATION_FAILED: env => `AimHarder did not accept the saved sign-in for this account. Update it in ${connection(env, ' › Update AimHarder password')}`,
  DEFAULT_GYM_REQUIRED: env => `This AimHarder account reaches several gyms and none is the default. Choose the default gym in ${connection(env)}`,
  GYM_NOT_ACCESSIBLE: env => `The requested gym, or the saved default gym, is not one this AimHarder account can use now. If the default gym is no longer available, choose it again in ${connection(env)}`,
  INVALID_CONFIGURATION: env => `The saved AimHarder connection settings could not be used. Check them in ${connection(env)}`,
  // Zone overrides are an operator setting, not a portal one: there is no page to send the person to.
  INVALID_TIME_ZONE_CONFIGURATION: () => 'The saved settings for this account’s gyms could not be used. Nothing was sent.',
  GYM_TIME_ZONE_REQUIRED: () => 'The gym’s local dates could not be established. No date query was made.',
  CONFIRMED_GYM_TIME_ZONE_REQUIRED: () => 'The gym’s local time could not be established for this action. Nothing was prepared or sent.',
  // Also the code of failures inside the service, so it does not only blame AimHarder.
  REQUEST_FAILED: () => 'AimHarder did not respond as expected, or the service could not complete the request. The service did not retry. Try again later.',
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
    return { ...envelope, message: `AimHarder is not connected to this account. Connect it in ${connection(env)}` };
  // Reached before any AimHarder request: the service was unavailable or this account may no longer use it.
  if (envelope.status === 'unavailable')
    return { ...envelope, message: 'The service could not use this account’s AimHarder connection for this request. Nothing was sent.' };
  return envelope;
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
