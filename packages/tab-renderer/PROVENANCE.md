# PROVENANCE

This directory is a **ported subset** of the `@achorde/tab-renderer` package, copied from the `achorde` project so it can be used independently inside PeekMosaic.

## Origin

- Source repository: <https://github.com/saitodisse/achorde>
- Package: `@achorde/tab-renderer`
- Version: `0.8.5`
- License: MIT (see `LICENSE` in this directory — the original, unmodified license file)

## Port date

2026-09-21

## Adaptations

Besides the import rewrites, the debug log labels that the source project writes
in Portuguese were translated in `core/observe.ts` and in `core/parseTab.ts`,
because this repository keeps every file in English. No behaviour changes: those
strings only appear in debug logs.

Local behaviour change: `core/parseTab.ts` also ends a section at a blank or
whitespace-only line after content. The next block has no title unless it starts
with a bracketed header. Blank lines immediately after a header do not detach it
from its content. This preserves stanza boundaries in charts without titles.
When a single blank line separates two lyric lines, `core/parseTab.ts` joins
them with four spaces. Two or more blank lines still separate blocks.
Chord-only lines enclosed in parentheses pair with the following lyric and
keep the chord columns.
Standalone barlines on chord rows are rendered as decorations.
Parenthesized instrumental chord groups share the next chord row when it has
lyrics, whose original offset from the entry chord is preserved. The
tablature filter recognizes part captions with parenthesized variation names.
It also hides beat counts and strumming arrows next to tablature diagrams.
Numbered instrument captions such as `( Violão 1 )` belong to the diagram.
An explicit tab title bounds the filter so a preceding chord progression stays visible.
Slashes inside parenthesized chord extensions stay part of the extension.
Chord-only content on a section title's line becomes the first chord row.
Numbered riff references on chord rows become decorations and can be hidden
with the tablature without shifting neighboring chords.
Hyphens between letters do not by themselves make a lyric word look like an
invalid chord.

Local fix: `core/renderer/generateBarList.ts` preserves lyric-only lines even
when the aligned line has neither chord markers nor a legacy chord list.
Previously those lines became empty spacing entries and their text disappeared.

## What was ported

The port keeps the same relative structure under this directory, with three adaptations:

1. Every import of `@achorde/musical-domain` was rewritten to a relative path into
   `domain/...` (also ported from `packages/musical-domain/src/`).
2. `core/index.ts` only re-exports what was actually ported; the exports for files that
   were deliberately left out were removed.
3. Every file begins with a provenance comment line:
   `// Ported from @achorde/tab-renderer@0.8.5 (MIT). See PROVENANCE.md.`

### `core/`

- `types.ts`
- `parseTab.ts`
- `transposeChordSymbol.ts`
- `transposeParsedTab.ts`
- `collectDiagrammableChords.ts`
- `observe.ts`
- `preparedTypes.ts`
- `prepareSongFromParsedTab.ts`
- `index.ts`
- `parser/parseChordSymbol.ts`
- `parser/tokenizeContentWord.ts`
- `parser/tokenizeRawLine.ts`
- `parser/types.ts`
- `parser/extractor/extractChordLineMarkers.ts`
- `parser/extractor/parseChord.ts`
- `parser/pairer/lineAligner.ts`
- `renderer/generateBarList.ts`
- `transposer/chordToText.ts`

### `react/`

- `Tab.tsx`, `TabRoot.tsx`, `TabSection.tsx`, `TabLine.tsx`, `TabChord.tsx`,
  `TabLyric.tsx`, `TabDecoration.tsx`, `index.ts`, `types.ts`
- `styled/buildTabNodes.tsx`, `styled/chordSpanStyle.ts`,
  `styled/TabStyledContainer.tsx`, `styled/TabStyledSection.tsx`,
  `styled/defaultTabStyle.ts`

### `domain/` (vendored from `packages/musical-domain/src/`)

- `tab-ast.ts`
- `chord-symbol.ts`
- `diagnostics.ts`

These three files import one another with `.js`-relative paths; the explicit `.js`
extensions were dropped in the port so the relative imports resolve in this
TypeScript tree.

## Deliberately left out

The following files were **not** ported, because they depend on `@tonaljs/tonal`,
are legacy, or are tests/fixtures. Keeping them out avoids introducing new runtime
dependencies.

- `core/prepareSong.ts`
- `core/parser/splitSections.ts`
- `core/parser/pairer/pairLines.ts`
- `core/parser/pairer/chordLineDetector.ts`
- `core/parser/pairer/removeThings.ts`
- `core/parser/pairer/index.ts`
- `core/parser/extractor/extractChords.ts`
- `core/parser/extractor/index.ts`
- `core/transposer/transposeUp.ts`
- `core/transposer/transposeDown.ts`
- `core/transposer/transposeSection.ts`
- `core/transposer/replaceChordText.ts`
- all `*.test.*`, `__tests__/`, `*.stories.*`, `test/` directories, and `stub`/fixtures

Because `react/Tab.tsx`, `react/types.ts` and the `react/styled/*` files reach into
`core` via sibling-relative imports, they only reference the ported core surface; no
unported file is reachable.

## Synchronization obligation

This directory is a **manual, frozen copy**. There is no tooling that re-syncs it from
`github.com/saitodisse/achorde`. If the upstream `@achorde/tab-renderer` changes, the
changes must be re-applied here by hand — following the same rule: do not edit files
outside this `tab-renderer/` directory, and make sure any new ported file keeps the
provenance comment and the no-`@tonaljs`/no-`node:*` constraint.

Local extension: `hideTablature` defaults to true in the style and parser options.
The core filter removes string diagrams with or without string labels, including
`s` slides. It also removes adjacent tab-specific captions, time markers, chords
and technique marks, preserving musical section headers and source text.
Passing `{ hideTablature: false }` to `parseTab` restores unfiltered parsing.
Before parsing, leading U+200B markers are removed and line endings normalized;
the parsed result retains the original body.
