// The operator's anonymous smoke script (scripts/smoke-test-environment.ts)
// against the real local Worker, in both mail stages, so its expectations
// cannot drift from what the portal answers.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Miniflare } from 'miniflare';
import { freePort, startLocalPortal } from '../scripts/local-portal.ts';

let worker: Miniflare;
let origin = '';
beforeAll(async () => {
  const port = await freePort();
  ({ worker } = await startLocalPortal({ entry: 'src/worker.ts', outfile: 'dist/smoke-test-worker.js', port }));
  origin = `http://localhost:${port}`;
}, 60_000);
afterAll(async () => { await worker?.dispose(); });

const smoke = (mailStage: string) => promisify(execFile)(process.execPath, ['scripts/smoke-test-environment.ts'],
  { env: { PATH: process.env.PATH, HOSTED_SMOKE_BASE_URL: `${origin}/`, HOSTED_SMOKE_MAIL_STAGE: mailStage } });

test.each(['disabled', 'configured'])('the smoke script passes against the local portal with mail %s', async mailStage => {
  const { stdout } = await smoke(mailStage);
  const report = JSON.parse(stdout) as { target: string; checks: { check: string; result: string }[] };
  expect(report.target).toBe('local-loopback');
  const passed = report.checks.filter(check => check.result === 'passed').map(check => check.check);
  expect(passed).toEqual(expect.arrayContaining(['GET /', 'GET /sign-in', 'POST /mcp', 'POST /portal/recovery']));
  expect(passed.some(check => check.startsWith('GET /assets/'))).toBe(true);
  // A fresh preview has no registered clients: the authorization check is skipped, not passed.
  expect(report.checks.filter(check => check.result === 'skipped').map(check => check.check))
    .toEqual(['GET /api/auth/oauth2/authorize (chatgpt)', 'GET /api/auth/oauth2/authorize (hermes)']);
  // The configured stage never sends the delivery-capable enrollment or recovery requests.
  expect(passed.includes('POST /api/auth/sign-up/email')).toBe(mailStage === 'disabled');
}, 60_000);
