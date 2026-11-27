import { build } from 'esbuild';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { injectManifest } from 'workbox-build';

const root = process.cwd();
const outputDirectory = path.join(root, 'dist', 'tandem', 'browser');
const bundlePath = path.join(outputDirectory, 'sw.bundle.js');

await build({
  entryPoints: [path.join(root, 'src', 'sw.js')],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  outfile: bundlePath,
  minify: true,
  legalComments: 'none',
});

const { count, size, warnings } = await injectManifest({
  globDirectory: outputDirectory,
  globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest,woff2}'],
  globIgnores: ['**/sw.js', '**/sw.bundle.js'],
  swSrc: bundlePath,
  swDest: path.join(outputDirectory, 'sw.js'),
  maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
});

if (warnings.length) {
  console.warn(warnings.join('\n'));
}

await rm(bundlePath, { force: true });
console.log(`Service worker listo: ${count} recursos (${Math.round(size / 1024)} KiB).`);
