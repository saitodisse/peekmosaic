import { tokenizeRawLine } from '../../tab-renderer/core/parser/tokenizeRawLine';
import type { ParsedTab, ParsedTabLine, ParsedTabToken } from '../../tab-renderer/core/types';

/** Keep source columns where possible and make room for the displayed symbols. */
function spaceChordLine(line: ParsedTabLine, lyric: string) {
  let text = '';
  let lyricOffset = 0;
  let previous: ParsedTabToken | undefined;

  for (const token of line.tokens) {
    if (token.kind === 'SpaceToken') continue;

    const anchor = token.startColumn + lyricOffset;
    let startColumn = anchor;
    if (previous) {
      const originalGap = token.startColumn - previous.endColumn;
      const chordPair = token.kind === 'ChordToken' && previous.kind === 'ChordToken';
      const minimumGap = chordPair ? Math.max(2, Math.min(5, originalGap)) : Math.min(1, originalGap);
      startColumn = Math.max(anchor, text.length + minimumGap);

      if (startColumn > anchor) {
        // Stretch only an existing space after the previous symbol's source column.
        const gap = lyric.lastIndexOf(' ', anchor - 1);
        if (gap >= previous.startColumn + lyricOffset && gap < anchor) {
          const added = startColumn - anchor;
          lyric = lyric.slice(0, gap + 1) + ' '.repeat(added) + lyric.slice(gap + 1);
          lyricOffset += added;
        }
      }
    }

    text = text.padEnd(startColumn) + token.text;
    previous = token;
  }

  if (previous) text += line.text.slice(previous.endColumn);
  return { text, lyric };
}

export function formatChartSpacing(tab: ParsedTab): ParsedTab {
  const sections = tab.sections.map((section) => {
    const lines = [...section.lines];
    for (const [index, line] of lines.entries()) {
      if (line.kind !== 'chords') continue;
      const following = lines[index + 1];
      const lyrics = following?.kind === 'lyrics' ? following : undefined;
      const { text, lyric } = spaceChordLine(line, lyrics?.text ?? '');
      lines[index] = { ...line, text, tokens: tokenizeRawLine(text) };
      if (lyrics && lyric !== lyrics.text) {
        lines[index + 1] = { ...lyrics, text: lyric, tokens: tokenizeRawLine(lyric) };
      }
    }
    return { ...section, lines };
  });
  return { ...tab, sections };
}
