import { startLocalPortal } from './local-portal.ts';

const port = Number(process.env.PREVIEW_PORT ?? 8787);
const { url } = await startLocalPortal({ entry: 'src/worker.ts', outfile: 'dist/worker.js', port, baseURL: process.env.PREVIEW_BASE_URL });
console.info(`Anonymous portal preview listening on ${url}`);
