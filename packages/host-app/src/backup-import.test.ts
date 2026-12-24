import { expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { parseBackup } from './backup-import';

const record = { key: 'peekmosaic:meeting-qr', value: 'off' };
const encode = (records: typeof record[]) => strToU8(JSON.stringify({ version: 1, source: 'servidor', records }));

it('reads downloaded JSON and ZIP without losing preferences', () => {
  const json = encode([record]);
  for (const bytes of [json, zipSync({ 'backup.json': json })]) {
    expect(parseBackup(bytes).get(record.key)).toBe('off');
  }
});

it('rejects ambiguous archives, repeated entries and keys outside the backup', () => {
  const json = encode([record]);
  expect(() => parseBackup(zipSync({ 'a.json': json, 'b.json': json }))).toThrow();
  expect(() => parseBackup(encode([record, record]))).toThrow();
  expect(() => parseBackup(encode([{ ...record, key: 'peekmosaic:repertorio-origin:v1' }]))).toThrow();
});
