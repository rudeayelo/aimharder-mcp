// Renders the neutral Kettle (transparent) to a poster the module shows while
// loading and without WebGL. Usage: node scripts/poster.ts [width] [height] [camera]
// With no arguments: the front poster, 512 × 512. With a camera other than
// front, the file is kettle-poster-<camera>.png next to it, such as the portal
// celebration's: node scripts/poster.ts 720 960 celebration
import { dirname, join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { startLabServer, POSTER } from '../lab/server.ts';
import { chromiumPath, CHROMIUM_ARGS } from '../lab/chromium.ts';

const width = Number(process.argv[2] ?? 512);
const height = Number(process.argv[3] ?? width);
const camera = process.argv[4] ?? 'front';
const file = camera === 'front' ? resolve(POSTER) : join(dirname(resolve(POSTER)), `kettle-poster-${camera}.png`);
const lab = await startLabServer({ port: 0 });
const browser = await chromium.launch({ executablePath: chromiumPath(), args: CHROMIUM_ARGS });
try {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`${lab.url}/harness.html?${new URLSearchParams({ surface: 'none', camera, transparent: '1' })}`);
  await page.waitForSelector('html[data-kettle="ready"]', { state: 'attached', timeout: 60_000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: file, omitBackground: true });
  console.log(`Poster written to ${file}`);
} finally {
  await browser.close();
  await lab.close();
}
