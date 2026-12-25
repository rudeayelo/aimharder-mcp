// Development entry for `pnpm gallery`: the component gallery at /gallery and
// the anonymous portal everywhere else. Never deployed.
import worker from '../src/worker.js';
import type { HostedEnvironment } from '../src/auth.js';
import { galleryPage } from './gallery-page.js';

export default {
  fetch(request: Request, env: HostedEnvironment, ctx: ExecutionContext) {
    return new URL(request.url).pathname === '/gallery' ? galleryPage(request) : worker.fetch(request, env, ctx);
  },
};
