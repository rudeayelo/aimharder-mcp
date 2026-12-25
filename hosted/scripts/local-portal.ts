import { readFile, readdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { recoverySchema } from '../src/recovery-authority.ts';
import { buildWorker } from '../build.mjs';

/** A port the system reports free right now. */
export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer().once('error', reject).listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

/**
 * Builds a Worker entry with its Static Assets and serves it anonymously on
 * loopback: disposable D1, a fresh random secret, no identity, no mail sender
 * and a deny-all external network boundary.
 */
export async function startLocalPortal(options: { entry: string; outfile: string; port: number; baseURL?: string | undefined }) {
  const { assetsDirectory } = await buildWorker(options.entry, options.outfile);
  const baseURL = options.baseURL ?? `http://localhost:${options.port}`;
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: options.outfile, host: '127.0.0.1', port: options.port,
    assets: { directory: assetsDirectory, routerConfig: { has_user_worker: true } },
    compatibilityDate: '2026-10-12', compatibilityFlags: ['nodejs_compat'],
    d1Databases: ['AUTH_DB', 'RECOVERY_DB'],
    bindings: { RECOVERY_AUTHORITY_ID: 'anonymous-preview', AUTH_SECRET: randomBytes(32).toString('base64url'), BASE_URL: baseURL },
    // Preview is anonymous and cannot contact mail, identity or AimHarder providers.
    outboundService: () => new Response(null, { status: 503 }),
  }));
  await worker.ready;
  const recovery = await worker.getD1Database('RECOVERY_DB');
  for (const sql of recoverySchema) await recovery.exec(sql);
  await recovery.prepare("INSERT INTO recovery_head(authorityId,epoch,gate,checkpoint) VALUES ('anonymous-preview',0,'open','anonymous-initial')").run();
  const database = await worker.getD1Database('AUTH_DB');
  for (const file of (await readdir('migrations')).filter(name => /^\d+.*\.sql$/.test(name)).sort())
    await database.exec((await readFile(`migrations/${file}`, 'utf8')).replaceAll('\n', ' '));
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => { void worker.dispose().finally(() => process.exit(0)); });
  return { worker, url: `http://127.0.0.1:${options.port}` };
}
