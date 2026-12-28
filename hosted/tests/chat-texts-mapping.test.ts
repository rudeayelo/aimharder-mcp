import { expect, test } from 'vitest';
import { chatError, chatFailure, chatResult } from '../src/chat-texts.js';
import type { HostedEnvironment } from '../src/auth.js';
import { AimHarderError, errorCodes, safeError } from '../../src/errors.js';
import { uncertainDeletionNotice } from '../../src/client.js';

// The SDK journeys in chat-texts.test.ts reach the common codes. This table covers
// every code of the shared catalog, including those the hosted service rarely raises.
const env = { BASE_URL: 'https://portal.example.invalid' } as HostedEnvironment;
const signIn = 'https://portal.example.invalid/sign-in';
const account = 'Settings › Account: https://portal.example.invalid/account';
const localAdvice = /restart|AIMHARDER_|environment variable/i;
const zoneTalk = /time.?zone|\bzone\b|IANA/i;
/** What each fixable code says to do, and the page where it is done. */
const steps: Partial<Record<string, [string, string]>> = {
  AUTHENTICATION_FAILED: ['sign in to this service with the new one', signIn],
  DEFAULT_GYM_REQUIRED: ['default gym', account],
  GYM_NOT_ACCESSIBLE: ['default gym', account],
  INVALID_CONFIGURATION: ['Check them', account],
};
const read = (code: (typeof errorCodes)[number]) => chatError(env, safeError(new AimHarderError(code))).message;

test('no shared code reaches a hosted person with local advice or zone talk, and only fixable codes name a portal step', () => {
  for (const code of errorCodes) {
    const message = read(code);
    expect(message, code).not.toMatch(localAdvice);
    expect(message, code).not.toMatch(zoneTalk);
    const step = steps[code];
    if (step) for (const part of step) expect(message, code).toContain(part);
    else expect(message, code).not.toContain('https://');
  }
});

test('hosted deletion texts state the confirmation the server always requires', () => {
  expect(read('INVALID_ACTIVITY_DELETION_EXECUTION_QUERY')).not.toMatch(/when .*enabled/i);
  expect(read('INVALID_ACTIVITY_DELETION_EXECUTION_QUERY')).toMatch(/confirmed: true/);
  const result = chatResult(env, 'execute-activity-deletion', { status: 'uncertain', notices: ['Kept notice.', uncertainDeletionNotice] });
  expect(result.notices).toHaveLength(2);
  expect(result.notices).toContain('Kept notice.');
  for (const notice of result.notices as string[]) expect(notice).not.toMatch(/when enabled/i);
  expect(JSON.stringify(result.notices)).toMatch(/separate confirmation/i);
});

test('statuses without an error get text: the sign-in page, or a no-send claim limited to this request', () => {
  expect(chatFailure(env, { status: 'not-connected' })).toMatchObject({ status: 'not-connected', message: expect.stringContaining(signIn) });
  const unavailable = chatFailure(env, { status: 'unavailable' });
  expect(unavailable.status).toBe('unavailable');
  expect(unavailable.message).toMatch(/sent for this request/i);
  expect(unavailable.message).not.toContain('https://');
});
