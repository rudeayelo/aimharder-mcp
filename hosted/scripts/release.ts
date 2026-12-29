// pnpm release:hosted check | deploy | rollback <version>. Guide: ../docs/hosted-operations.md
// It calls the pinned Wrangler and the smoke script and checks their answers; it reimplements neither.
import { spawnSync } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { unstable_readConfig } from 'wrangler';

/** A reason to stop that the operator can read as it is. */
export class Stop extends Error {}
export type Run = (command: string, args: string[], env?: Record<string, string>, timeout?: number) => { status: number | null; stdout: string; stderr: string };
interface Config {
  configPath?: string | undefined; main?: string | undefined; assets?: { directory?: string | undefined } | undefined;
  compatibility_flags: string[]; vars: Record<string, unknown>; d1_databases: { binding: string; migrations_dir?: string | undefined }[];
}
interface Version { id: string; resources: { bindings: { type: string; name: string; text?: string }[] } }

/** Emails and anything long enough to be a token or an ID. */
export const redact = (text: string) => text.replace(/\S+@\S+/g, '…').replace(/[\w-]{20,}/g, '…');

/** The private Wrangler config, in the shape of wrangler.test.example.jsonc. */
export function privateConfig() {
  const path = process.env.HOSTED_CONFIG;
  if (!path || !isAbsolute(path) || !process.env.CLOUDFLARE_API_TOKEN) throw new Stop('Set HOSTED_CONFIG to the absolute path of the private Wrangler config, and CLOUDFLARE_API_TOKEN.');
  return unstable_readConfig({ config: path });
}

export const run: Run = (command, args, env = {}, timeout) => {
  const { status, stdout, stderr } = spawnSync(command, args, { env: { ...process.env, WRANGLER_SEND_METRICS: 'false', ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024, timeout });
  return { status, stdout, stderr };
};

export function wrangler(execute: Run, configPath: string, ...args: string[]): string {
  const { status, stdout, stderr } = execute('node_modules/.bin/wrangler', [...args, '--config', configPath]);
  if (status !== 0) throw new Stop(`Wrangler could not finish «${args.slice(0, 2).join(' ')}»:\n${redact(`${stdout}\n${stderr}`).trim().slice(-1500)}`);
  return stdout;
}

/** Migrations this checkout has and the database's ledger does not; null when the database has no ledger. */
export async function pendingMigrations(query: (sql: string) => Promise<Record<string, unknown>[]>): Promise<string[] | null> {
  if (!(await query("SELECT name FROM sqlite_master WHERE type='table' AND name='d1_migrations'")).length) return null;
  const applied = new Set((await query('SELECT name FROM d1_migrations')).map(row => row.name));
  return (await readdir('migrations')).filter(name => name.endsWith('.sql') && !applied.has(name)).sort();
}

export async function release([command, version, ...rest]: string[], { config, run, say, pause }: { config: Config; run: Run; say: (line: string) => void; pause: (seconds: number) => Promise<void> }) {
  if (rest.length || !(command === 'rollback' ? /^[0-9a-f-]{36}$/.test(version ?? '') : (command === 'check' || command === 'deploy') && !version))
    throw new Stop('Use: pnpm release:hosted check | deploy | rollback <version>');
  const configPath = config.configPath!;
  const git = (...args: string[]) => {
    const { status, stdout } = run('git', args);
    if (status !== 0) throw new Stop(`git ${args[0]} failed.`);
    return stdout.trim();
  };
  const cloudflare = (...args: string[]) => wrangler(run, configPath, ...args);
  const query = async (binding: string, sql: string) => (JSON.parse(cloudflare('d1', 'execute', binding, '--remote', '--json', '--command', sql)) as { results: Record<string, unknown>[] }[])[0]!.results;
  const live = () => {
    const { versions } = JSON.parse(cloudflare('deployments', 'status', '--json')) as { versions: { version_id: string; percentage: number }[] };
    if (versions.length !== 1) throw new Stop('The traffic is split between versions. Finish that deployment first.');
    return JSON.parse(cloudflare('versions', 'view', versions[0]!.version_id, '--json')) as Version;
  };
  const text = ({ resources }: Version) => new Map(resources.bindings.filter(binding => binding.type === 'plain_text').map(binding => [binding.name, binding.text]));
  /** A new version takes a moment to reach every location, and until then the earlier one can answer. */
  const smoke = async () => {
    say('Waiting 30 seconds for that version to reach every location.');
    await pause(30);
    const deadline = Date.now() + 120_000;
    for (let attempt = 1; ; attempt++) {
      const { status, stderr } = run(process.execPath, ['scripts/smoke-test-environment.ts'], { HOSTED_SMOKE_BASE_URL: String(config.vars.BASE_URL) }, deadline - Date.now());
      if (status === 0) return say('The smoke checks passed.');
      if (Date.now() + 10_000 >= deadline) throw new Stop(`The smoke checks still fail after two minutes: ${/smoke check failed: (.*)/.exec(stderr)?.[1] ?? 'no reason given'}`);
      if (attempt === 1) say('The smoke checks do not pass yet. Trying again for up to two minutes.');
      await pause(10);
    }
  };

  if (command === 'rollback') {
    say(`Going back to version ${version}.`);
    cloudflare('rollback', version!, '--yes', '--message', 'pnpm release:hosted rollback');
    if (live().id !== version) throw new Stop('Cloudflare does not show that version as the live one. Look at the deployments before trying again.');
    say('It is live. The database was not changed.');
    return smoke();
  }

  const problems: string[] = [];
  const commit = git('rev-parse', 'HEAD');
  if (git('status', '--porcelain')) problems.push('The checkout has uncommitted changes.');
  if (git('ls-remote', 'origin', 'refs/heads/main').split('\t')[0] !== commit) problems.push('The checkout is not at origin/main.');
  const from = (path: string | undefined) => path && resolve(configPath, '..', path);
  if (from(config.main) !== resolve('dist/worker.js') || from(config.assets?.directory) !== resolve('dist-assets/worker') ||
      from(config.d1_databases.find(database => database.binding === 'AUTH_DB')?.migrations_dir) !== resolve('migrations'))
    problems.push('The config takes main, assets.directory or migrations_dir from another place than this checkout.');
  for (const flag of ['nodejs_compat', 'global_fetch_strictly_public']) if (!config.compatibility_flags.includes(flag)) problems.push(`The config does not have the compatibility flag ${flag}.`);
  const [head] = await query('RECOVERY_DB', `SELECT gate FROM recovery_head WHERE authorityId='${String(config.vars.RECOVERY_AUTHORITY_ID).replaceAll("'", "''")}'`);
  if (!head) problems.push('RECOVERY_DB does not have the RECOVERY_AUTHORITY_ID of the config.');
  else if (head.gate !== 'open') problems.push('The recovery gate is not open: a restore has to finish first.');
  const pending = await pendingMigrations(sql => query('AUTH_DB', sql));
  if (!pending) problems.push('The database has no migration ledger. Follow «Adopt the migration ledger» in docs/hosted-operations.md, once.');
  const previous = live(), settings = text(previous);
  const changed = [...new Set([...settings.keys(), ...Object.keys(config.vars)])].filter(name => name !== 'LOGNORTH_RELEASE' && settings.get(name) !== config.vars[name]);
  if (run(process.execPath, ['build.mjs']).status !== 0) throw new Stop('The build failed. Run pnpm build to see why.');
  const deploy = ['deploy', '--strict', '--upload-source-maps=false', '--autoconfig=false', '--var', `LOGNORTH_RELEASE:${commit}`];
  cloudflare(...deploy, '--dry-run');
  say(`Commit to release: ${commit}`);
  say(`Live version: ${previous.id} (commit ${settings.get('LOGNORTH_RELEASE') ?? 'unknown'})`);
  say(`Migrations to apply: ${pending?.join(', ') || (pending ? 'none' : 'unknown')}`);
  say(`Settings the config changes: ${changed.join(', ') || 'none'}`);
  if (problems.length) throw new Stop(`Not ready to release:\n- ${problems.join('\n- ')}`);
  if (command === 'check') return say('Ready to release. Nothing was changed.');

  if (pending!.length) {
    cloudflare('d1', 'migrations', 'apply', 'AUTH_DB', '--remote');
    if ((await pendingMigrations(sql => query('AUTH_DB', sql)))?.length !== 0) throw new Stop('Some migration is still not applied. Nothing was deployed.');
    say('Migrations applied.');
  }
  try {
    cloudflare(...deploy);
    const current = live();
    if (current.id === previous.id || text(current).get('LOGNORTH_RELEASE') !== commit) throw new Stop('Cloudflare does not show the new version as the live one.');
    say(`Live version: ${current.id}`);
    const names = ({ resources }: Version) => resources.bindings.map(binding => `${binding.type} ${binding.name}`);
    const was = names(previous), now = names(current);
    say(`Bindings added: ${now.filter(name => !was.includes(name)).join(', ') || 'none'}`);
    say(`Bindings removed: ${was.filter(name => !now.includes(name)).join(', ') || 'none'}`);
    await smoke();
  } finally {
    say('To go back to the previous version:');
    say(`pnpm release:hosted rollback ${previous.id}`);
  }
}

if (process.argv[1]?.endsWith('/release.ts')) try {
  await release(process.argv.slice(2), { config: privateConfig(), run, say: line => console.info(line), pause: seconds => new Promise(done => setTimeout(done, seconds * 1000)) });
} catch (error) {
  console.error(error instanceof Stop ? error.message : `The command stopped: ${redact(String(error))}`);
  process.exitCode = 1;
}
