import { mkdir, writeFile } from 'node:fs/promises';

const directory = new URL('../temp/dev-addon-ready/', import.meta.url);

export async function notifyAddonReady(addonDirectory) {
  await mkdir(directory, { recursive: true });
  await writeFile(new URL(addonDirectory, directory), String(Date.now()));
}
