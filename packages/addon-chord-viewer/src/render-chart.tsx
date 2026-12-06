/**
 * Renders a chart with the ported tab renderer.
 *
 * The HTML and the clipboard report use the same parsed and prepared song.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { PreparedTab } from './tab-renderer/react/Tab';
import { parseTab, prepareSongFromParsedTab, summarizeParsedTab, transposeChordSymbol, transposeParsedTab } from '../../tab-renderer/core';
import type { ParsedTab } from '../../tab-renderer/core/types';
import { inferKey } from './chart-transform';
import { formatChartSpacing } from './format-chart-spacing';
import { normalizeSettings, type ViewerSettings } from './settings';

export interface RenderRequest {
  text: string;
  settings?: Partial<ViewerSettings>;
  /** Key declared by the catalogue, when the chart has metadata. */
  key?: string;
  /** Enables clipboard exports and supplies the text before chord simplification. */
  clipboardSource?: string;
}

export interface ChartRenderDiagnostics {
  source: string;
  settings: ViewerSettings;
  keys: { original: string | null; current: string | null; inferred: boolean };
  parserInput: string;
  summary: ReturnType<typeof summarizeParsedTab>;
  parsed: Pick<ParsedTab, 'astVersion' | 'diagnostics' | 'sections'>;
  transposed: Pick<ParsedTab, 'chordsFound' | 'sections'>;
  paired: ReturnType<typeof prepareSongFromParsedTab>['pairedSections'];
  prepared: ReturnType<typeof prepareSongFromParsedTab>['sections'];
}

export interface ChartClipboard {
  currentText(): string;
  diagnostics(): ChartRenderDiagnostics;
}

export interface RenderedChart {
  html: string;
  /** Chords exactly as the person will play them. */
  playedChords: string[];
  sections: number;
  lines: number;
  chordTokens: number;
  diagnostics: number;
  key?: string;
  keyInferred: boolean;
  /** Key the person plays after the transposition. */
  shapeKey?: string;
  parserVersion: string;
  clipboard?: ChartClipboard;
}

function chartColor(value: string, light: string, dark: string): string {
  return value === 'system' ? `light-dark(${light}, ${dark})` : value;
}

/** Parses and renders one chart, returning the HTML and its summary. */
export function renderChart(request: RenderRequest): RenderedChart {
  const text = String(request?.text ?? '');
  const settings = normalizeSettings(request?.settings ?? {});
  const parsed = parseTab(text, { hideTablature: settings.hideTablature });
  const summary = summarizeParsedTab(parsed);

  const declaredKey = request?.key ?? inferKey(summary.chordsFound);
  const shapeKey = declaredKey ? transposeChordSymbol(declaredKey, settings.transposeNumber) : undefined;

  const transposed = transposeParsedTab(parsed, settings.transposeNumber);
  const formatted = formatChartSpacing(transposed);
  const chordsOnly = settings.displayMode === 'chords';
  // Pass only chord rows in this mode so the renderer keeps their whitespace.
  const displayTab = chordsOnly ? {
    ...formatted,
    sections: formatted.sections.map((section) => ({
      ...section,
      lines: section.lines.filter((line) => line.kind !== 'lyrics'),
    })),
  } : settings.displayMode === 'lyrics' ? parsed : formatted;
  const prepared = prepareSongFromParsedTab(displayTab, { viewMode: settings.viewMode });
  const displayMode = chordsOnly ? 'both' : settings.displayMode;
  const style = {
    ...settings,
    displayMode,
    chordColor: chartColor(settings.chordColor, '#1e615a', '#e9c46a'),
    lyricColor: chartColor(settings.lyricColor, '#264653', '#fff9ed'),
    sectionTitleColor: chartColor(settings.sectionTitleColor, '#843922', '#f4a261'),
    backgroundColor: chartColor(settings.backgroundColor, '#fffbf5', '#1d353f'),
  };
  const html = renderToStaticMarkup(<PreparedTab song={prepared} style={style} />);
  const playedChords = summary.chordsFound.map((symbol) => transposeChordSymbol(symbol, settings.transposeNumber));
  const source = request?.clipboardSource;
  const clipboard: ChartClipboard | undefined = source === undefined ? undefined : {
    currentText: () => formatted.sections.map((section) =>
      section.lines.map((line) => line.text).join('\n')).join('\n\n'),
    diagnostics: () => ({
      source,
      settings,
      keys: { original: declaredKey ?? null, current: shapeKey ?? null, inferred: request?.key === undefined && declaredKey !== undefined },
      parserInput: text,
      summary,
      parsed: { astVersion: parsed.astVersion, diagnostics: parsed.diagnostics, sections: parsed.sections },
      transposed: { chordsFound: transposed.chordsFound, sections: transposed.sections },
      paired: prepared.pairedSections,
      prepared: prepared.sections,
    }),
  };

  return {
    html,
    playedChords,
    sections: summary.sections,
    lines: summary.lines,
    chordTokens: summary.chordTokens,
    diagnostics: summary.diagnostics,
    ...(declaredKey ? { key: declaredKey } : {}),
    keyInferred: request?.key === undefined && declaredKey !== undefined,
    ...(shapeKey ? { shapeKey } : {}),
    parserVersion: summary.parserVersion,
    ...(clipboard ? { clipboard } : {}),
  };
}

/** Summary of the parsed chart, used by the "Data format" action. */
export function inspectChart(text: string): unknown {
  return summarizeParsedTab(parseTab(String(text ?? '')));
}
