/**
 * Starts host-app, the add-ons, the Tab Renderer debugger, and the adjacent Repertório checkout.
 * Usage: pnpm dev
 * Ports: host-app :5280 · Repertório :5290 · HTTP add-on :5295 · in-process add-ons :5305, :5308, :5309 · debugger :5310
 *
 * When a development server is added, removed, or changes its port,
 * synchronize `PORTS` and the orphan patterns in
 * `scripts/kill-all.mjs`.
 */
import { prepareLocalToken } from './local-repertorio-token.mjs';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OPEN_BROWSER = process.argv.includes('--open');
const useProcessGroups = process.platform !== 'win32';

// WSL has no GUI browser; the browser runs on Windows.
// Detect WSL and open the browser only outside it (Linux with a desktop).
const isWSL = Boolean(
  process.env.WSL_DISTRO_NAME || process.env.WSL_INTEROP || process.env.WSLENV,
);

// All remaining executable demonstration packages. Contract packages and
// shared libraries are excluded because they have no own server.
// Keep this list synchronized with PORTS/patterns in kill-all.mjs.
const ADDON_SERVERS = [
  { packageName: '@addons/addon-chord-catalog', port: 5295 },
  { packageName: '@addons/addon-chord-viewer', port: 5305 },
  { packageName: '@addons/addon-storage-local', port: 5308 },
  { packageName: '@addons/addon-chord-editor', port: 5309 },
];

function startProcess(command, args, cwd) {
  return spawn(command, args, {
    cwd,
    stdio: 'inherit',
    detached: useProcessGroups,
    shell: !useProcessGroups && command === 'pnpm',
  });
}

const children = [
  startProcess(
    'pnpm',
    [
      '--filter',
      '@addons/host-app',
      'dev',
      ...(OPEN_BROWSER && !isWSL ? ['--', '--open'] : []),
    ],
  ),
  ...ADDON_SERVERS.map(({ packageName }) => startProcess(
    'pnpm',
    ['--filter', packageName, 'serve'],
  )),
  startProcess(
    process.execPath,
    [fileURLToPath(new URL('./build-tab-renderer-debug.mjs', import.meta.url))],
  ),
];

const repertorioRoot = new URL('../../repertorio-do-encontro/', import.meta.url);
if (existsSync(new URL('package.json', repertorioRoot))) {
  prepareLocalToken(repertorioRoot);
  children.push(startProcess('pnpm', ['dev'], fileURLToPath(repertorioRoot)));
} else {
  console.log('[dev] Repertório checkout not found alongside PeekMosaic.');
}

if (isWSL) {
  console.log('[dev] WSL detected — open a Windows browser at:');
  console.log('[dev]   http://localhost:5280/  (📄 Text tab)');
}

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.pid) continue;
    try {
      if (useProcessGroups) process.kill(-child.pid, signal);
      else child.kill(signal);
    } catch (error) {
      if (error.code !== 'ESRCH') console.error('[dev] Could not stop a development process:', error);
    }
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const child of children) {
  child.on('error', (error) => console.error('[dev] Could not start a development process:', error));
  child.on('exit', (code) => {
    if (!shuttingDown && code) {
      console.error(`[dev] process exited with code ${code}`);
    }
  });
}
