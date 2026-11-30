import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react(), {
    name: 'local-addon-reload',
    apply: 'serve',
    configureServer(server) {
      const directory = fileURLToPath(new URL('../../temp/dev-addon-ready', import.meta.url));
      mkdirSync(directory, { recursive: true });
      const reload = (file: string) => {
        if (dirname(file) === directory) server.ws.send({ type: 'full-reload', path: '*' });
      };
      server.watcher.add(directory).on('add', reload).on('change', reload);
    },
  }, {
    name: 'offline-application',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((name) => !name.endsWith('.map'));
      const brandAssets = [
        '/peekmosaic-icon.svg',
        '/peekmosaic-app-icon-1024.png',
        '/logos/main.png',
        '/logos/peek-olhos-light.svg',
        '/logos/peek-olhos-dark.svg',
        '/logos/peek-olhos-esquerda.svg',
        '/logos/peek-olhos-esquerda-dark.svg',
        '/logos/peek-olhos-fechados.svg',
        '/logos/peek-olhos-fechados-dark.svg',
      ];
      const assets = ['/index.html', '/manifest.webmanifest', ...brandAssets, ...files.map((name) => `/${name}`)];
      const hash = createHash('sha256').update(Object.values(bundle).map((entry) => entry.type === 'chunk' ? entry.code : String(entry.source)).join(''));
      for (const name of brandAssets) hash.update(readFileSync(new URL(`./public${name}`, import.meta.url)));
      const version = hash.digest('hex').slice(0, 12);
      const worker = readFileSync(new URL('./offline-worker.js', import.meta.url), 'utf8').replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify([...new Set(assets)]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker });
    },
  }],
  server: {
    port: 5280,
    // Listen on every interface (0.0.0.0) for WSL2 compatibility:
    // Windows localhost forwarding only passes through IPv4.
    host: '0.0.0.0',
  },
});
