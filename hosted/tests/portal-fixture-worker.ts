import entry from '../src/worker.js';
import type { HostedEnvironment } from '../src/auth.js';
export { AccountConnection } from '../src/account-connection.js';
export default {
  async fetch(request: Request, env: HostedEnvironment) {
    if (new URL(request.url).pathname === '/__fixture') {
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('synthetic-owner-invitation'))), byte => byte.toString(16).padStart(2, '0')).join('');
      await env.AUTH_DB.prepare('INSERT INTO portal_invitation (id,email,tokenDigest,expiresAt,role,createdAt) VALUES (?,?,?,?,?,?)')
        .bind('owner-bootstrap', 'owner@example.invalid', digest, Date.now() + 86_400_000, 'admin', Date.now()).run();
      return new Response(null);
    }
    // Test-only barrier: when the router first reads this form's body (after
    // its role check), ask the test at https://barrier.invalid/ and wait for
    // its answer, so the test can commit a change in between.
    if (request.headers.has('x-test-body-barrier')) {
      const body = await request.arrayBuffer();
      const held = new ReadableStream<Uint8Array>({
        async pull(controller) {
          await (await fetch('https://barrier.invalid/')).arrayBuffer();
          controller.enqueue(new Uint8Array(body));
          controller.close();
        },
      }, { highWaterMark: 0 });
      const headers = new Headers(request.headers);
      headers.delete('x-test-body-barrier');
      headers.delete('content-length');
      return entry.fetch(new Request(request.url, { method: request.method, headers, body: held, duplex: 'half' } as RequestInit), env);
    }
    return entry.fetch(request, env);
  },
};
