import { hideTablature, isTablatureContent } from './hideTablature';
import { tokenizeRawLine } from './parser/tokenizeRawLine';

export function extractLyricsPreview(body: string, limit = 100): string {
  const lines: string[] = [];
  let length = 0;
  let stanzaBreak = false;

  for (const raw of hideTablature(body).split('\n')) {
    if (!raw.trim()) {
      stanzaBreak = lines.length > 0;
      continue;
    }
    if (isTablatureContent(raw) || /^\s*(?:#|\/\/)/u.test(raw)) continue;
    const tokens = tokenizeRawLine(raw.replace(/\[[^\]]*\]/gu, ''));
    if (!tokens.some(({ kind, text }) => kind === 'LyricToken' && /\p{L}/u.test(text))) continue;
    const line = tokens
      .filter(({ kind, text }) => kind === 'LyricToken' || kind === 'SpaceToken'
        || (kind === 'ChordToken' && /^[A-G]$/u.test(text)))
      .map(({ text }) => text)
      .join('')
      .replace(/(?:\|+|\s+[↑↓]+|\s+\(?\d+\s*[x×]\)?\s*$)/giu, ' ')
      .replace(/\s+/gu, ' ')
      .trim();
    if (!line) continue;
    length += (lines.length ? 1 : 0) + (stanzaBreak ? 1 : 0) + Array.from(line).length;
    if (stanzaBreak) lines.push('');
    lines.push(line);
    stanzaBreak = false;
    if (length >= limit) break;
  }

  return Array.from(lines.join('\n')).slice(0, limit).join('').trimEnd();
}
