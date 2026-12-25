// Bundled only by the access journey tests: the synthetic participant and AI
// app of fixture-worker.ts, with the participant made administrator so the
// test can issue real invitations. Never part of the deployed Worker.
import { seedRecovery } from './recovery-fixture.js';
import feasibilityFixture from './fixture-worker.js';
import type { HostedEnvironment } from '../src/auth.js';

export default {
  async fetch(request: Request, env: HostedEnvironment, ctx?: ExecutionContext) {
    if (new URL(request.url).pathname === '/__fixture') {
      await seedRecovery(env);
      const result = await feasibilityFixture.fetch(request, env, ctx);
      await env.AUTH_DB.prepare("UPDATE portal_participant SET role='admin' WHERE userId='portal-fixture'").run();
      return result;
    }
    return feasibilityFixture.fetch(request, env, ctx);
  },
};
