import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export async function buildAddonBrowser(directory) {
  if (!/^addon-[a-z-]+$/.test(directory ?? '')) throw new Error('Expected an add-on directory.');
  const root = new URL(`../packages/${directory}/`, import.meta.url);
  await build({
    entryPoints: [fileURLToPath(new URL('src/browser.js', root))],
    outfile: fileURLToPath(new URL('dist/bundle.js', root)),
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildAddonBrowser(process.argv[2]);
}
