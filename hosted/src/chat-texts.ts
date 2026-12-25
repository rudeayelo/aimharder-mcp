import type { HostedEnvironment } from './auth.js';
import type { ActivityFeature } from './activity-policy.js';

/**
 * What a hosted person reads in the AI chat. The shared client writes its error
 * messages for the local server («restart», `AIMHARDER_…` variables); here they
 * are replaced by code, naming the portal page that fixes the problem. Codes,
 * statuses and every other structured field stay as they are.
 */
type SafeError = { code: string; message: string; accessibleGymIds?: string[] };

function connectionPage(env: HostedEnvironment) {
  return new URL('/aimharder', env.BASE_URL).href;
}

const messages: Record<string, (env: HostedEnvironment) => string> = {
  AUTHENTICATION_FAILED: env => `AimHarder did not accept the saved sign-in for this account. Update it in Settings › AimHarder connection › Update AimHarder password: ${connectionPage(env)}`,
  DEFAULT_GYM_REQUIRED: env => `This AimHarder account reaches several gyms and none is the default. Choose the default gym in Settings › AimHarder connection: ${connectionPage(env)}`,
  GYM_NOT_ACCESSIBLE: env => `The requested gym, or the saved default gym, is not one this AimHarder account can use now. If the default gym is no longer available, choose it again in Settings › AimHarder connection: ${connectionPage(env)}`,
  INVALID_CONFIGURATION: env => `The saved AimHarder connection settings could not be used. Check them in Settings › AimHarder connection: ${connectionPage(env)}`,
  INVALID_TIME_ZONE_CONFIGURATION: env => `The saved AimHarder connection settings could not be used. Check them in Settings › AimHarder connection: ${connectionPage(env)}`,
  GYM_TIME_ZONE_REQUIRED: () => 'The gym’s local dates could not be established. No date query was made.',
  CONFIRMED_GYM_TIME_ZONE_REQUIRED: () => 'The gym’s local time could not be established for this action. Nothing was prepared or sent.',
  REQUEST_FAILED: () => 'AimHarder did not respond as expected, and the service did not retry. Try again later.',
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
    return { ...envelope, message: `AimHarder is not connected to this account. Connect it in Settings › AimHarder connection: ${connectionPage(env)}` };
  if (envelope.status === 'unavailable')
    return { ...envelope, message: 'The service could not reach this account’s AimHarder connection, and nothing was sent. Try again later.' };
  return envelope;
}

/** A role rule of this service, never an AimHarder answer. Nothing has been sent when it applies. */
export function activityNotAllowed(feature: ActivityFeature) {
  return feature === 'publication'
    ? 'This service does not allow this account to publish activity entries. Nothing was published.'
    : 'This service does not allow this account to delete activity entries. Nothing was deleted.';
}
