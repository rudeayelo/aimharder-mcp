// Development entry for `pnpm gallery`: the component gallery at /gallery, the
// three emails at /gallery/email/<kind>/<en|es>[.txt], and the anonymous portal
// everywhere else. Never deployed.
import worker from '../src/worker.js';
import type { HostedEnvironment } from '../src/auth.js';
import { emailPreview } from './gallery-email.js';
import { galleryPage } from './gallery-page.js';

export default {
  fetch(request: Request, env: HostedEnvironment, ctx: ExecutionContext) {
    if (new URL(request.url).pathname === '/gallery') return galleryPage(request);
    return emailPreview(request, env) ?? worker.fetch(request, env, ctx);
  },
};
