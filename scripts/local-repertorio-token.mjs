import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export function prepareLocalToken(root) {
  if (process.env.PEEKMOSAIC_TOKEN !== undefined) return;
  for (const name of ['.env.development.local', '.env.local', '.env.development', '.env']) {
    const file = new URL(name, root);
    if (existsSync(file) && /^\s*(?:export\s+)?PEEKMOSAIC_TOKEN\s*=/m.test(readFileSync(file, 'utf8'))) return;
  }
  const target = new URL('.env.development.local', root);
  if (existsSync(target)) {
    console.warn('Configure PEEKMOSAIC_TOKEN no .env.development.local existente do Repertório.');
    return;
  }
  writeFileSync(target, `PEEKMOSAIC_TOKEN=${randomBytes(32).toString('hex')}\n`, { flag: 'wx', mode: 0o600 });
  console.log('Token local criado no arquivo .env.development.local do Repertório.');
}
