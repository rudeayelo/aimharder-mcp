// Signing in with the AimHarder account (#201, #203): the real Worker, D1,
// Better Auth and account object, with a synthetic AimHarder at the outbound
// boundary. What each case must show: the page, the session, what was stored
// and how many requests AimHarder received.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { startPortal, SyntheticAimHarder, type Portal } from './aimharder-portal-fixture.js';
import { cookieOf, invite, postSignIn } from './sign-in-fixture.js';

const origin = 'http://localhost:8821';
const upstream = new SyntheticAimHarder();
let portal: Portal;
const gym = (id: string, boid: number) => ({ role: 'client', gym: `Gym ${id}`, centre_url: `${id}.aimharder.es`, boid });
let accounts = 0;
/** A new person at AimHarder, with their own email, password and ID. */
function person(gyms = [gym('north', 200)]) {
  const id = 1000 + ++accounts;
  const email = `athlete-${id}@example.invalid`;
  upstream.accounts.set(email, { id, password: `synthetic-password-${id}`, gyms });
  return { id, email, password: `synthetic-password-${id}` };
}
const get = (path: string, cookie = '') => portal.worker.dispatchFetch(origin + path, { headers: { cookie }, redirect: 'manual' });
const sessionOf = async (cookie: string) => (await get('/api/auth/get-session', cookie)).json() as Promise<{ user: { id: string; email: string } } | null>;

beforeAll(async () => { portal = await startPortal(upstream, 'aimharder-sign-in-worker', origin); });
beforeEach(() => { upstream.calls.length = 0; });
afterAll(() => portal?.dispose());

test('an invited person signs in with an AimHarder email that is not the invited one, and lands in first setup', async () => {
  const athlete = person();
  const token = await invite(portal.worker, 'invited@example.invalid');
  const page = await (await get(`/accept-invitation?token=${token}`)).text();
  expect(page).toContain('Accept your invitation');
  expect(page).toContain('name="email"');
  const response = await postSignIn(portal.worker, origin, { invitation: token, email: athlete.email, password: athlete.password });
  expect(response.status).toBe(303);
  expect(response.headers.get('location')).toBe('/');
  const cookie = cookieOf(response);
  // The invited address stays the person's address here; the AimHarder email is only the sign-in.
  expect((await sessionOf(cookie))?.user.email).toBe('invited@example.invalid');
  expect(await (await get('/api/portal/aimharder', cookie)).json()).toMatchObject({ status: 'connected', selectedGym: { id: 'north' }, aimharderEmail: athlete.email });
  expect((await get('/', cookie)).headers.get('location')).toBe('/setup/app');
});
