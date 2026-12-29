// The release command against a stand-in for git, Wrangler and the smoke script: the services it cannot reach here.
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { release, type Run } from '../scripts/release.ts';

const before = '11111111-1111-4111-8111-111111111111', after = '22222222-2222-4222-8222-222222222222', commit = 'c'.repeat(40);
const config = {
  configPath: '/private/wrangler.jsonc', main: resolve('dist/worker.js'), assets: { directory: resolve('dist-assets/worker') },
  vars: { BASE_URL: 'https://aimdeeper.com', RECOVERY_AUTHORITY_ID: 'authority', LOGNORTH_ENABLED: 'true' },
  compatibility_flags: ['nodejs_compat', 'global_fetch_strictly_public'],
  d1_databases: [{ binding: 'AUTH_DB', migrations_dir: resolve('migrations') }, { binding: 'RECOVERY_DB' }],
};
// Time passes only when the command waits or a smoke run takes its time.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(() => { vi.useRealTimers(); });
const pass = (seconds: number) => { vi.setSystemTime(Date.now() + seconds * 1000); };
const files = (await readdir('migrations')).sort();

/** The hosted service as these commands see it. `did` keeps what changed it. */
function service(options: { dirty?: boolean; main?: string; ledger?: string[] | null; smokeFailures?: number; smokeSeconds?: number; config?: Partial<typeof config> } = {}) {
  const did: string[] = [], said: string[] = [];
  let ledger = options.ledger === undefined ? files.slice(0, -1) : options.ledger, live = before, smokeFailures = options.smokeFailures ?? 0;
  const text = (name: string, value: string) => ({ type: 'plain_text', name, text: value });
  const bindings: Record<string, object[]> = {
    [before]: [text('BASE_URL', 'https://aimdeeper.com'), text('LOGNORTH_ENABLED', 'false'), { type: 'secret_text', name: 'RETIRED_KEY' }],
    [after]: [text('BASE_URL', 'https://aimdeeper.com'), text('LOGNORTH_ENABLED', 'true'), text('LOGNORTH_RELEASE', commit)],
  };
  const answer = (command: string, args: string[]): string | null => {
    const line = args.join(' ');
    if (command === 'git') return line.startsWith('status') ? options.dirty ? ' M hosted/src/worker.ts\n' : '' : line.startsWith('ls-remote') ? `${options.main ?? commit}\trefs/heads/main\n` : `${commit}\n`;
    if (line === 'build.mjs' || args.includes('--dry-run')) return '';
    if (line.startsWith('scripts/smoke')) { did.push('smoke'); return smokeFailures-- > 0 ? null : ''; }
    if (line.startsWith('deployments status')) return JSON.stringify({ versions: [{ version_id: live, percentage: 100 }] });
    if (line.startsWith('versions view')) return JSON.stringify({ id: args[2], resources: { bindings: bindings[args[2]!] } });
    if (line.startsWith('d1 execute')) return JSON.stringify([{ success: true, results: line.includes('recovery_head') ? line.includes("authorityId='another'") ? [] : [{ gate: 'open' }]
      : line.includes('sqlite_master') ? ledger ? [{ name: 'd1_migrations' }] : [] : ledger!.map(name => ({ name })) }]);
    if (line.startsWith('d1 migrations apply')) { did.push('migrate'); ledger = files; return ''; }
    if (line.startsWith('deploy ')) { did.push('deploy'); live = after; return ''; }
    if (line.startsWith('rollback')) { did.push('rollback'); live = args[1]!; return ''; }
    throw new Error(`Unexpected command: ${command} ${line}`);
  };
  const run: Run = (command, args, _env, timeout = Infinity) => { if (args[0]?.startsWith('scripts/smoke')) pass(Math.min(options.smokeSeconds ?? 1, timeout / 1000)); const stdout = answer(command, args); return { status: stdout === null ? 1 : 0, stdout: stdout ?? '', stderr: '' }; };
  return { did, output: () => said.join('\n'), live: () => live, command: (...args: string[]) => release(args, { config: { ...config, ...options.config }, run, say: line => said.push(line), pause: async seconds => pass(seconds) }) };
}

test('a release applies the pending migration, deploys the commit, waits for the smoke checks and says how to go back', async () => {
  const hosted = service({ smokeFailures: 2 });
  await hosted.command('check');
  expect(hosted.did).toEqual([]);
  expect(hosted.output()).toContain(files.at(-1));

  await hosted.command('deploy');
  expect(hosted.did).toEqual(['migrate', 'deploy', 'smoke', 'smoke', 'smoke']);
  expect(hosted.output()).toContain('Bindings removed: secret_text RETIRED_KEY');
  expect(hosted.output().split('\n').at(-1)).toBe(`pnpm release:hosted rollback ${before}`);

  await hosted.command('rollback', before);
  expect(hosted.live()).toBe(before);
  expect(hosted.did.slice(-2)).toEqual(['rollback', 'smoke']);
});

test('a release that keeps failing its smoke checks reports it and still says how to go back', async () => {
  const hosted = service({ smokeFailures: Infinity, smokeSeconds: 45 });
  const start = Date.now();
  await expect(hosted.command('deploy')).rejects.toThrow('smoke checks');
  // Thirty seconds for the version to spread and two minutes of checks, however slow each one is.
  expect(Date.now() - start).toBeLessThanOrEqual(150_000);
  expect(hosted.output()).toContain(`rollback ${before}`);
});

test.each([
  ['a dirty tree', { dirty: true }, 'uncommitted changes'],
  ['a commit that is not origin/main', { main: 'd'.repeat(40) }, 'origin/main'],
  ['a config of another recovery authority', { config: { vars: { ...config.vars, RECOVERY_AUTHORITY_ID: 'another' } } }, 'RECOVERY_AUTHORITY_ID'],
  ['a config without a compatibility flag', { config: { compatibility_flags: ['nodejs_compat'] } }, 'global_fetch_strictly_public'],
  ['a database without a migration ledger', { ledger: null }, 'migration ledger'],
])('%s is refused before anything changes', async (_case, options, reason) => {
  const hosted = service(options);
  await expect(hosted.command('deploy')).rejects.toThrow(reason);
  expect(hosted.did).toEqual([]);
});
