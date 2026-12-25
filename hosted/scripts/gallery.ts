// `pnpm gallery`: the component gallery and the anonymous portal, on a free
// loopback port unless PREVIEW_PORT is set. Development only.
import { freePort, startLocalPortal } from './local-portal.ts';

const port = Number(process.env.PREVIEW_PORT ?? await freePort());
const { url } = await startLocalPortal({ entry: 'scripts/gallery-worker.ts', outfile: 'dist/gallery/worker.js', port });
console.info(`Component gallery on ${url}/gallery`);
