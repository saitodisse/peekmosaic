import { hideTablature, isTablatureContent } from './hideTablature';
import { tokenizeRawLine } from './parser/tokenizeRawLine';

export function extractLyricsPreview(body: string, limit = 100): string {
  const lines: string[] = [];
  let length = 0;

  for (const raw of hideTablature(body).split('\n')) {
    const content = raw.replace(/\[[^\]]*\]/gu, '').trim();
    if (!content || isTablatureContent(content) || /^(?:#|\/\/|\([^)]*\)$)/u.test(content)) continue;
    const tokens = tokenizeRawLine(content
      .replace(/:?\|+:?/gu, ' ')
      .replace(/(?:^|\s+)(?:[↑↓]+|\(?\d+\s*[x×]\)?)\s*$/giu, ''));
    if (!tokens.some(({ kind, text }) => kind === 'LyricToken' && /\p{L}/u.test(text))) continue;
    const line = tokens
      .filter(({ kind, text }) => kind === 'LyricToken' || kind === 'SpaceToken'
        || (kind === 'ChordToken' && /^[AE]$/u.test(text)))
      .map(({ text }) => text)
      .join('')
      .replace(/\s+/gu, ' ')
      .trim();
    if (!line) continue;
    length += (lines.length ? 1 : 0) + Array.from(line).length;
    lines.push(line);
    if (length >= limit) break;
  }

  return Array.from(lines.join('\n')).slice(0, limit).join('').trimEnd();
}
