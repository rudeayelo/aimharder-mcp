// Bundled only by tests/portal-browser.test.ts: the synthetic participant
// fixture, the component gallery, the invitation email and the Something went wrong screen at a
// GET path so a browser can show it.
import fixture from './mcp-auth-fixture-worker.js';
import type { HostedEnvironment } from '../src/auth.js';
import { galleryPage } from '../scripts/gallery-page.js';
import { emailPreview } from '../scripts/gallery-email.js';
import { somethingWentWrong } from '../src/ui/shell.js';
export { AccountConnection } from './mcp-auth-fixture-worker.js';

export default {
  fetch(request: Request, env: HostedEnvironment) {
    const path = new URL(request.url).pathname;
    if (path === '/gallery') return galleryPage(request);
    if (path === '/__something-went-wrong') return somethingWentWrong(request, 'settings', 403);
    return emailPreview(request, env) ?? fixture.fetch(request, env);
  },
};
