import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const hash = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 12);
const hashed = (path, bytes) => `${path.slice(0, -extname(path).length)}.${hash(bytes)}${extname(path)}`;
const published = /\.(woff2|txt|svg|png|js)$/;
const kettleAssets = '../design/assets/kettle';
const kettleFiles = ['kettle-body-32k.sog', 'kettle-poster-celebration.webp',
  'kettle-poster-hero-wide.webp', 'kettle-poster-hero-narrow.webp', 'kettle-network-wide.webp', 'kettle-network-narrow.webp'];

/** Long-lived caching is safe because every published name carries its content hash. */
const headers = `/assets/*
  Cache-Control: public, max-age=31536000, immutable
  X-Content-Type-Options: nosniff
`;

/**
 * Writes the Static Assets directory for a Worker bundle: every file under
 * assets/ with a content hash in its name, the Kettle (its body, its pictures
 * and the scripts that bundle its module), the landing's script, the portal
 * stylesheet (tokens from Figma and brand.ts, then src/ui/portal.css), the
 * landing's (src/ui/landing.css) and the `_headers` rules.
 * `plugins` are the Worker build's plugins, so a substituted brand module
 * (tests/brand.test.ts) also changes the stylesheet. Returns the manifest that
 * maps each logical name (`portal.css`, `fonts/…`) to its public path.
 */
export async function buildAssets(directory, plugins = []) {
  await rm(directory, { recursive: true, force: true });
  const manifest = {};
  const write = async (name, bytes) => {
    const target = hashed(name, bytes);
    await mkdir(dirname(join(directory, 'assets', target)), { recursive: true });
    await writeFile(join(directory, 'assets', target), bytes);
    manifest[name] = `/assets/${target}`;
  };
  for (const file of (await readdir('assets', { recursive: true })).filter(file => published.test(file)).sort())
    await write(file, await readFile(join('assets', file)));
  // The Kettle's body and pictures from the design assets, and the two scripts that bundle its
  // module with three.js (resolved from this package): the celebration (D15) and the landing's hero.
  for (const file of kettleFiles) await write(`kettle/${file}`, await readFile(join(kettleAssets, file)));
  // three.js is MIT: its notice is published next to the bundle, and the bundle's first line points to it.
  const three = JSON.parse(await readFile(resolve('node_modules/three/package.json'), 'utf8'));
  await write('licenses/three.txt', await readFile(resolve('node_modules/three/LICENSE')));
  const script = async (name, options = {}) => {
    const { outputFiles } = await build({ entryPoints: [`browser/${name}`], bundle: true, minify: true, format: 'iife', target: 'es2022', platform: 'browser',
      nodePaths: [resolve('node_modules')], legalComments: 'none', write: false, logLevel: 'silent', ...options });
    await write(name, outputFiles[0].contents);
  };
  const banner = { js: `/*! Includes three.js ${three.version} (${three.license} License): ${manifest['licenses/three.txt']} */` };
  await script('celebration.js', { banner });
  // The landing's script imports the hero's Kettle by its address, once the page is usable: a module of its own.
  await script('landing-kettle.js', { banner, format: 'esm' });
  await script('landing.js');
  // Bundle the stylesheet module the same way as the Worker, then run it here.
  const module = join(directory, '..', `${directory.split('/').at(-1)}-stylesheet.mjs`);
  await build({ entryPoints: ['src/ui/stylesheet.ts'], outfile: module, bundle: true, format: 'esm', platform: 'node', plugins, logLevel: 'silent' });
  const { stylesheet, landingStylesheet } = await import(`${pathToFileURL(module).href}?${Date.now()}`);
  await rm(module, { force: true });
  await write('portal.css', Buffer.from(stylesheet(await readFile('src/ui/portal.css', 'utf8'), manifest)));
  await write('landing.css', Buffer.from(landingStylesheet(await readFile('src/ui/landing.css', 'utf8'))));
  await writeFile(join(directory, '_headers'), headers);
  return manifest;
}

/**
 * The Static Assets directory that belongs to a Worker bundle: dist/worker.js →
 * dist-assets/worker. It stays outside dist/ because Wrangler uploads the files
 * next to a `no_bundle` entry as Worker modules (a font license .txt would become one).
 */
export const assetsDirectoryFor = outfile => (outfile.startsWith('dist/') ? outfile.replace(/^dist\//, 'dist-assets/') : `${outfile}-assets/`).replace(/\.m?js$/, '');

export async function buildWorker(entry = 'src/worker.ts', outfile = 'dist/worker.js', options = {}) {
  const assetsDirectory = assetsDirectoryFor(outfile);
  const manifest = await buildAssets(assetsDirectory, options.plugins);
  const result = await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    conditions: ['workerd', 'worker', 'browser'],
    mainFields: ['module', 'main'],
    target: 'es2023',
    external: ['node:*', 'cloudflare:*'],
    metafile: true,
    ...options,
    define: { ...options.define, PORTAL_ASSETS: JSON.stringify(manifest) },
  });
  return { ...result, assetsDirectory, manifest };
}
if (process.argv[1]?.endsWith('/build.mjs')) await buildWorker();
