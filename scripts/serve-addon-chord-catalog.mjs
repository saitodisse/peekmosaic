import { buildAddonBrowser } from './build-addon-browser.mjs';
import { notifyAddonReady } from './dev-addon-ready.mjs';

await buildAddonBrowser('addon-chord-catalog');
await import('../packages/addon-chord-catalog/src/server.mjs');
await notifyAddonReady('addon-chord-catalog');
