# Chord charts: listing, rendering, and editing

**Status: Delivered · Three independent add-ons**

This document explains the add-ons that publish, render, and edit chord charts,
the data format they exchange, and the controls the viewer offers. It also records
what was reused, in concept, from the AC projects (`ac15`, `achorde`, and the
AC12 archive), and what was deliberately left out.

## Why

A chord chart — a *cifra* — is text a musician reads while playing: chord lines
above the lyric line, section titles between brackets, and instrumental
annotations in parentheses. The text is convenient to write and hard to compute
with: a person cannot transpose it, reflow it, or draw the shapes from it
without an engine.

The POC needed a domain that is rich enough to prove three things at once:

1. an HTTP add-on can publish a real catalogue with listing, search, and
   two-stage content delivery;
2. an in-process add-on can render structured data with many controls through a
   declarative interface;
3. independent add-ons can collaborate through the public protocol and manifest URLs
   without importing each other.

## What

There are three add-ons, with one responsibility each:

| Add-on | Format | Responsibility |
| --- | --- | --- |
| `@addons/addon-chord-catalog` | HTTP server, port `5295` | Lists, searches, and delivers chord charts and their shapes |
| `@addons/addon-chord-viewer` | in-process, port `5305` | Reads a chart and renders it with controls |
| `@addons/addon-chord-editor` | in-process, port `5309` | Edits text with Monaco and saves local drafts |

The catalogue owns the published data. The viewer owns rendering. The editor
owns local drafts. The editor requires the viewer service, so the host always
initializes the renderer before the editor even when their saved manifest order
is reversed. Provider priority only selects between multiple implementations
of the same service. The catalogue also supplies artist portraits and song,
album, and first-release metadata for its listing. The add-ons communicate
through HTTP content URLs and declared services, so none imports another
implementation and each can be replaced.

The host stays generic: it queries `search`, renders the viewer's response, and
asks an optional `host.content-editor` service whether the opened result has an
editor. No host code knows what a chord is.

The catalogue rows supply **Artist**, **Song**, **Versions**, **Category**, and
**Album · First released**. The artist field carries its portrait and the song
title links to the chart. The host displays the category and the named album
below the song in both layouts. A cover without an album title still identifies
the album group in the artist's filter, where the option uses an example song title.

The **Categorias** control narrows the catalogue or search results to one or
more imported musical genres. A song qualifies if it matches any selected
category. The selection stays in the URL and changes reset the page to the start.
Selecting a category under a song replaces the current selection with that genre
and uses its name as the catalogue heading.

## How

### The chart text format

The text follows the notation used by the AC archive: a chord line above its
lyric line, section titles between square brackets, chord-only lines, and
parenthesised annotations.

```text
[Intro]
(G / D/F# / Em / C) - 2x

[Verse 1]
G                 D/F#
Rows of lanterns on the pier
Em                    C
Salt and diesel in the air
```

The parser accepts the variations found in the archive:

| Element | Accepted forms |
| --- | --- |
| Section titles | Any short name between brackets, in any language: `[Intro]`, `[Chorus]`, `[Solo]`, `[Outro]` |
| Chords after a section title | `[Intro] A` and `[Solo] A  E  A  D` put the chords on the first row under the title |
| Section boundaries | Blank lines separate blocks even without a title; whitespace-only lines also count. A single blank line between two lyric lines marks a continuation. Blank lines immediately after a title keep that title attached to its content. |
| Chord lines | Any line with more chord tokens than lyric tokens |
| Chord-only lines | `G   D   Em   C`, used for intros and solos |
| Annotations | `(G / D / F#) - 2x`, `( Bm   D   G )` |
| Extensions | `7M`, `maj7`, `Maj7`, `M`, `m7`, `mmaj7`, `m7(b5)`, `dim`, `º`, `aug`, `sus4`, `add9`, `6`, `9` |
| Inversions | `D/F#`, `C/G`, `E7/G#` |
| Slash extensions | `D7/9`, `C6/9` — a number after the slash is an extension, not a bass |
| Repeats | `/` and `%` |
| Decoration | `(Bm  A7)` keeps the parentheses around a group of chords |
| Riff references | `(Riff 1)` on a chord row is a marker. Hiding tablature clears the marker and keeps the chords in their original columns. |

Words that only start like a chord stay lyric words: `Eu`, `De`, `Com`, and
`Amor` are rejected by the grammar because `m` and `M` only count as a quality
when no letter follows them.

Spaces place each chord above the lyric syllable where it is played. The viewer
preserves the complete chart text from structured payloads and pasted input,
including indentation before the first chord and trailing line endings. Trimming
metadata must not trim the chart body.

### The engine is a ported tab renderer

The viewer does not reimplement chord rendering. It ships a **ported copy** of
`@achorde/tab-renderer@0.8.5` (MIT), the same engine the AC viewer uses, inside
`packages/tab-renderer`. `PROVENANCE.md` in that directory
records the origin, the version, what was ported, and what was left out; the
original license travels with the copy.

The pipeline is the one of that engine:

```text
rawText ──parseTab──► ParsedTab ──transposeParsedTab──► ParsedTab
        ──prepareSongFromParsedTab──► PreparedSong (barList)
        ──buildTabNodes──► React nodes ──renderToStaticMarkup──► HTML
```

The parse is column-based, exactly like the source: every token carries
`startColumn` and `endColumn`, and a chord is drawn above the lyric line with
`position: relative` plus a negative right margin, not by rewriting the text.
The current parser reports `parserVersion` `2.2.13` and keeps `astVersion` at `2.2.2`.
Lyrics retain single and repeated hyphens between letters, including syllable extensions such as `En---------contrei`.
A line containing only a parenthesized chord group can accompany the lyric
below it. The parentheses are decorations, and the chords keep their columns.
Standalone `|` markers divide chord rows into measures, including instrumental
rows without lyrics.
The chord list comes from chord rows, so a standalone letter in the lyrics
does not produce a chord diagram.
The parser joins lyric lines separated by a single blank line with four spaces.
This also works for several consecutive continuations and for lyrics without
an initial chord. Two or more blank lines preserve a block boundary. The chart's
source text stays intact.
An instrumental chord group in parentheses followed by a chord-and-lyric pair
shares the chord row with that pair. The lyric keeps its offset from the entry
chord. Hidden tablature, including parenthesized part captions, leaves the
instrumental group under the named section.

The port left out the legacy path that depends on `@tonaljs/tonal`
(`prepareSong`, `splitSections`, `pairLines`, the `transposer` folder) because
the rendered pipeline does not use it. A parity test file compares the ported
behaviour against the cases documented by the source project.

### The rendered view

The add-on returns an HTML view built from the React component, and the host
inserts it inside the tab:

```json
{
  "status": "success",
  "body": "Chart title — Artist name\nkey G · playing G …\n\n[Intro]…",
  "view": { "kind": "html", "html": "<pre data-tab-root …>" }
}
```

`body` stays the preformatted text of the chart, so a host that does not render
the view still shows something readable. `items` keeps carrying the control
values. The host does not interpret the markup and does not sanitize it: an
in-process add-on already runs in the host page, so a rendered view adds no new
privilege. This is the only protocol change the viewer needed, and it is
declared in `packages/protocol/src/domain/tab.ts`.

### The controls

The panel beside the chart carries the same configuration as the dial panel of
the AC viewer, with the same names and the same groups. A control is declared as
a `range`, a `toggle`, or a `color`, and the host renders the matching input; the
action marked `live` renders the chart again by itself while a control changes,
which is what makes a dragged slider update the chart.

The host keeps two rules for a live action: it runs at most once every 60 ms, and
it never restarts that pause while a control keeps moving. A queued run reads the
newest values, so the chart follows the drag instead of waiting for the person to
stop. A change that arrives when the controls have been still for one pause runs
straight away, so a single adjustment — an arrow key, a click on a toggle — costs
no wait at all.

Changing one control costs one render of the add-on and one insertion of HTML in
the page:

| Step | What happens |
| --- | --- |
| Control moves | The panel writes the value into the state of the page |
| Now, or after the rest of the pause | The host runs the `live` action with the values on screen |
| Add-on | Renders the chart from the chart it already holds — no HTTP request |
| Page | The response carries the rendered view, so the page inserts it |

Nothing else repeats: the content URL is read once, when the page opens, and the
view is a memoized leaf, so the document receives HTML only when the add-on
publishes a different one. Measured on the demo chart: one adjustment of the font
size reaches the page in 15–21 ms, and dragging it through 60 values renders 28
views in 1,6 s, sends no request at all, and produces no main thread task longer
than 50 ms (before: one view per step of the drag, each after a round trip to the
catalogue, and the chart froze until the drag ended).

The pause is `LIVE_PAUSE_MS` in `packages/host-app/src/tab-view.ts`. It trades
smoothness against load: every run costs one render of the add-on and one
insertion of HTML, measured at about 15 ms for this chart. Raising it to 120 ms
halves the work during a drag; lowering it to 30 ms doubles it, at the risk of
frames dropped while the pointer moves.

| Group | Controls |
| --- | --- |
| Chart | Catalogue URL, chart identifier, pasted text; Load chart, List charts (all marked as source) |
| Current chart (`cifraAtual`) | Font size, Transpose |
| Reading (`leituraGlobal`) | Extended layout, Show chords, Line height |
| Chords (`acordes`) | Chord colour, Chord height, Block margin |
| Lyrics (`letras`) | Lyric colour |
| Sections (`secoes`) | Section gap, Title colour, Title size |
| Page (`page`) | Page colour |
| Presets | Light, Dark, Lyrics light, Lyrics dark |
| Options | Simplify chords, Summary, Data format, Render chart, Restore defaults |

A control that chooses *which* content to read is declared with `source: true`:
the three fields of the **Chart** group, **Load chart**, **List charts**, and
**Data format**, which prints the model of whatever chart is open. A page that
already holds the content — the result page reached from a search — hides those
controls, so its panel shows only what changes how the chart is read: the
**Chart** group disappears there and the **Data format** button with it. The
**Render chart** and **Restore defaults** buttons stay, because they act on the
chart that is already open.

### Where the controls are kept

The panel opens with the values kept in storage, and the store is split in two:

| Record | Key | Controls |
| --- | --- | --- |
| Global | `chords-viewer:settings` | Layout, colours, sections, page, options, and the last used font size |
| One per chart | `chords-viewer:song:<chart id>` | Font size and transposition — the group the AC viewer calls the current chart |

A chart nobody has adjusted opens as written: the transposition starts from
**zero** while the font size falls back to the last size used in another chart. Transposing one
song therefore cannot follow into the next one, and returning to a song brings
back what it had. The viewer reads a chart's record when it first needs the
values and writes it when a control of that chart moves.

The reading header shows the current font size, transposition in semitones, and
played key. The Favorites table shows the song and artist alongside those values.
It reads each chart's settings through the viewer without opening the chart.

The table is the group **Current chart** of the panel: the fields listed there
are the ones stored per chart (`SONG_FIELDS` in
`packages/addon-chord-viewer/src/settings.ts`). Adding a control to that group
makes it per chart on its own.

The panel itself always reads the add-on, which is what knows which controls
belong to the chart on screen: the add-on reports the controls in use with every
response and notifies the host whenever the chart or the controls change. A
record restored from storage only fills the controls the add-on has not reported
yet, so a late or empty record cannot leave the panel out of step with the chart
beside it.

By default, the chart uses the PeekMosaic palette and follows the device's
light or dark appearance. Pick a colour or apply a preset to set specific
colours. Restore defaults to follow the system again.

The four presets are the literal values of the AC viewer, so a chart can be
compared between the two projects. A preset returns the values it rewrote, and
the host moves every control it changed — which is how a preset reaches the
sliders the person sees.

### The catalogue payload

The catalogue and search routes accept repeated `category` query parameters,
such as `?category=MPB&category=Samba`. They match category labels without regard
to case or accents before calculating the total and next cursor. The response
includes `categories`, the available labels for the current view or search
before the category selection, so the host can offer all choices on any page.

`content.json` publishes the chart with the vocabulary of the AC archive: a
musical work, a playable version, the chart record, the sections, and the shapes.

```json
{
  "id": "chart-id",
  "title": "Chart title",
  "musicalWork": { "title": "Chart title", "artistName": "Artist name", "composers": ["Ana Reis"] },
  "playableVersion": { "id": "chart-id-original", "key": "G", "capo": 0, "tempo": 96, "time": "4/4" },
  "notation": { "format": "chord-over-lyrics", "sectionMarkers": "square-brackets" },
  "chordChart": {
    "id": "chart-id-chart",
    "playableVersionId": "chart-id-original",
    "rawFormat": "chord-over-lyrics",
    "rawText": "[Intro]\n(G / D/F# / Em / C) - 2x\n...",
    "rawTextChecksum": "0f71a404…",
    "sourceKey": "G",
    "parserVersion": "1.0.0",
    "verifiedStatus": "community"
  },
  "sections": [{ "title": "Intro", "line": 0 }],
  "chords": [{ "symbol": "G", "frets": "320003", "fingers": "210003", "position": 1 }],
  "content": { "text": "…", "lineCount": 51, "contentType": "text/plain" },
  "source": { "provider": "addon-chord-catalog", "license": "MIT" },
  "observability": { "requestId": "…", "durationMs": 0 }
}
```

The shape of `content`, `source`, and `observability` follows the Wikipedia
add-on, so both add-ons are read the same way by the host and by the viewer.

### Local editing and cross-add-on conversation

The editor resolves `content.json` through the optional `host.resource-client`
service first, so imported charts are read from this device. If that service
declines the URL, it uses HTTP. Imported charts need no copy on the catalogue
server.

The editor reads a chart's `content.json`, presents its original text in
Monaco, and asks the viewer's `addons.chords.viewer.render` service to produce
the live preview. The preview header offers transposition in semitones and
font size. These controls apply to the preview for the current editing session.
Add `edit=1` to the chart page's query string before `#/article/…` to open it
directly in edit mode. Returning to reading clears this parameter.
Monaco assets come from the editor's own server, not the host. If Monaco is
unavailable, the text area still allows an edit.

The **Save local draft** action writes through `state-store`. The saved record
contains the full source URL, edited text, last save time, and checksum of the
published text.
When opened from a chart page, a successful save returns to reading. The viewer
refreshes the source and reads the latest saved draft before displaying the
chart again. A failed save keeps the editor open and shows the error. The
viewer reads the draft through `addons.chords.drafts.get` and applies it
only while that checksum matches; when the source changes, the editor warns
about the old base and the viewer keeps the published chart. **Discard draft**
removes the local record. The separate administrative synchronization action
can share a valid draft with Repertório. The HTTP catalogue stays intact.

The host only knows the optional `host.content-editor` convention: it asks
`supports({ url, type, name })`, displays **Edit** if accepted, and mounts
the markup returned by `render`. The service boundary, rather than direct
package imports, lets the three add-ons work together without knowing one
another's implementation. See [ADR 0002](adr/0002-independent-chord-editor.md)
for the trade-offs.

### What was reused, and what was left out

The chord demonstration was designed after reading the AC projects. The viewer
contains a documented, MIT-licensed port of the renderer, but no package imports
an AC project. The editor follows the concept of a Monaco editing surface
without copying an AC editor implementation.

| Reused concept | Where it comes from | How it appears here |
| --- | --- | --- |
| Chord-over-lyrics text with `[sections]` and `(...)` annotations | AC12 `tabs.body` in the archive export | The catalogue data set and the parser |
| Chord grammar, including `7M`, `º`, `m7(b5)`, and slash extensions | `@achorde` chord symbol parser, used by `ac15` | `engine/chord-symbol.ts` |
| Guard against lyric words that start like a chord (`m(?![a-z])`) | Same parser | Same file, with tests |
| Semitone table for root and bass, quality left untouched | `transposeChordSymbol` in `@achorde/tab-renderer` | `transposeChordSymbol`, plus a spelling mode |
| Line pairing by token counting, decoration in parentheses | `parseTab` and `tokenizeContentWord` in `tab-renderer` | `tokenizeLine`, `classifyLine`, `anchorChords` |
| Aligning a chord line with the line below it | `alignLines` in `tab-renderer` | The ported `alignLines` runs unchanged |
| Bars/cells as the render unit | `generateBarList` in `tab-renderer` | The ported `generateBarList` runs unchanged |
| Column-based overlay of a chord above its lyric | `chordSpanStyle` in `tab-renderer` | The ported React components render the chart |
| Four presets with literal colours and sizes | `viewer-dialkit-presets.ts` in `ac15` | `VIEWER_PRESETS` in `src/settings.ts` |
| Key detection from the chords | `ac15/chord-engine` | `inferKey`, from the first chord |
| Ported engine instead of a rewrite | `@achorde/tab-renderer@0.8.5` | `packages/tab-renderer/**` with its license and provenance |
| Viewer settings and their ranges | `ac15/contracts/viewer.ts` (`UserSettings`, `PlayableVersionSettings`) | `ViewerSettings` with the same names |
| Chord shapes as `frets`, `fingers`, `position` | AC12 `chords` records | `data/voicings.js`, published inside `content.json` |
| Chart record with checksum and parser versions | `ac15/domain` (`ChordChart`) | `chordChart` inside `content.json` |
| Two-stage delivery: metadata first, content on demand | `ac15` viewer load, and decision 14 of this POC | `text` resource plus `content.txt`/`content.json` |

Deliberate differences, all of them recorded because they change behaviour:

| Decision here | Reason |
| --- | --- |
| Charts come from user-configured sources | The archive is licensed content and belongs to another project; see [decision 22](DECISIONS.md#22-the-chord-chart-add-ons-are-independent-of-the-ac-projects) |
| The engine is copied instead of depended on | The two projects must stay independent; the copy carries its license and provenance |
| The rendered view travels in the response | The host renders text responses only, so the protocol declares an explicit `view` field |
| The add-on returns HTML instead of mounting React itself | The host keeps owning the page and the layout, and the response stays serializable |
| No scroll speed, no ASCII diagrams, no grid layout | The view is HTML now, so the window and the text tricks are unnecessary; chord diagrams would need a canvas library that is out of scope |

### Limits

* The catalogue starts empty. Imported charts are kept by source in the device library.
* Only the `chord-over-lyrics` family is parsed. Tablature lines are treated as
  lyric text and never as chords.
* A section title sharing its line with lyrics produces a warning and the
  lyrics on that line are ignored.
* Chord diagrams are not drawn in the rendered view: they would need a canvas or
  SVG library, which is out of scope here. The catalogue still publishes the
  shapes, and the summary lists them.
* The rendered view is HTML produced by the add-on; a host that does not support
  the `view` field shows the text body instead.
* `personal` classification marks the pasted text, because a person may paste
  anything; the catalogue data is `public`.

## How to try it

```bash
pnpm dev
```

Then, in the host at `http://localhost:5280`:

1. In **Settings**, install `http://localhost:5295/manifest.json` (catalogue) and
   `http://localhost:5305/manifest.json` (viewer).
2. Type `lantern` in the search field: the catalogue answers with rows.
3. Click any result name: the dedicated page shows the rendered chart. Open the
   panel beside the chart to change how it is read. The controls that choose the
   content live in the viewer tab: keep the catalogue URL, press **List charts**,
   copy an identifier into **Chart**, and press **Load chart**.
4. Use the controls: transpose, output, layout, font, line height, chord height,
   section spacing, and the four presets of the AC viewer.
5. Press **Data format** to see the model another add-on would consume.

Only the catalogue is needed to see the listing and the search. Only the viewer
is needed to render a chart, and it accepts a pasted chart text as well.

## Source Catalog imports

**Status: Delivered**

### Why

Configurable sources let a person build a library of charts and read them when
the sources are unavailable.

### What

Settings offers a textarea with one Source Catalog root or archive URL per line. Each
source can contain multiple artists and their charts. A manual **Update
catalogue** action downloads and verifies the source files, then saves its charts
in a persistent library on this device. Search and reading work offline,
including charts that have not been opened individually before going offline.
The POC assumes that all songs are licensed and does not make licensing a gate.

### How

The importer reads `source-manifest.json`, verifies each declared NDJSON file
against its SHA-256 checksum, then connects artists, musical works, playable
versions, and chart text. Each source snapshot is replaced only after a complete
successful import. An error preserves that source's last successful snapshot.
Duplicate source URLs are ignored; different source records remain separate
chart variants. Removing a URL stops future updates and keeps its downloaded
charts. **Delete downloaded source** removes one source explicitly; clearing site
data in the browser also removes the library.

### Importing local scraper downloads

In **Settings → Local archives**, drop scraper files or folders into the import
area, or use **Choose a folder**. The importer walks subfolders and matches each
`.txt` chart with the `.source.json` of the same name in the same folder. Keep
both files together so the importer can validate the chart and identify its song.

For scraper pairs in a folder or archive, the importer keeps one chart per
source URL. When several valid pairs share a URL, it keeps the latest by
`collectedAt` and reports how many duplicates it skipped. Versions with
different source URLs are imported separately.

The search lists the song under its principal version. The song page links to
the other versions, including those already in the library. Importing a loose
version again updates the existing loose records that share its exact source URL,
including records saved under an earlier local identifier. Their content URLs
remain usable and the other versions are preserved. The
catalogue prefers directly imported copies over matching archive copies, which
remain available through their existing links.

ZIP and TAR.ZST archives are supported, including the entire `downloads/` folder.
In **Settings → Local archives**, select multiple files or drop them in the
file area. Import starts immediately and processes one file at a time. The
report names each file and a failed part does not prevent the others from being
imported. The files stay on this device and are read only for that action. The imported
snapshot is identified by a URL containing its SHA-256; the same file replaces
its previous snapshot, while a changed file creates a separate snapshot. Copy
that identifier from the list into **Downloaded source to delete** to remove it.
The local area accepts unencrypted archives. Use **Import from address** for
encrypted links with a certificate and passphrase. The archive format is
detected from its bytes. Size and extraction limits apply per archive.

For an archive exceeding these limits, create several independent TAR.ZST files
and select the parts together. Each part must be a complete archive with each
chart's TXT and matching metadata together.
Each part is a separate snapshot. The importer accepts the `./` root directory
entry produced when archiving the current directory.

The scraper already exports text and metadata together. Importing that export
directly avoids requiring a separate catalogue generator. In **Chord Chart
Catalog → Settings → Source catalogue URLs (one per line)**, enter the HTTP(S)
URL of a `.zip`, `.tar.zst` or `.tzst` file, then press **Update catalogue**. Archive URLs keep their exact
path and query parameters, including signed download URLs. A direct
`source-manifest.json` URL also resolves to its catalogue root.
For an endpoint without a recognized archive extension, a missing catalogue manifest triggers
a check of the endpoint's response bytes. A 403 or another manifest failure
never triggers this fallback.

The archive can contain one Source Catalog (with its manifest, checksums and NDJSON)
or scraper pairs in any wrapper folder:

```text
downloads/
  jorge-vercillo/
    que-nem-mare.txt
    que-nem-mare.source.json
  maria-rita/
    exemplo.txt
    exemplo.source.json
```

Each chart needs a `.txt` and matching `.source.json`; the metadata must include
`title`, `artist.name`, `artist.slug`, `sourceUrl` and `collectedAt`. When present,
`file.sha256`, `file.bytes` and `file.name` are checked before import. Text,
including spaces and line endings, is preserved. The converter keeps the chart
text and only fields used by the app: title, artist, source URL, key, capo,
instrument, tuning, version, composers, genre, selected view and list counts,
collection dates, the artist's source ID and profile URL, and the source page's
canonical URL, image URL, language, title, extraction selector and structured
version flag. These fields are saved with each chart in IndexedDB. It does not
save the complete `.source.json`, chord definitions or other
unused fields in IndexedDB. Imported charts do not receive demo chord shapes.
`source.url` is the original song URL, and `source.catalogueUrl` is the archive
used to import it. The other source page fields are also returned under
`source`; the artist ID and profile URL are returned as
`musicalWork.artistId` and `musicalWork.artistSourceUrl`. Reimport the
original files or archive to recover metadata discarded by earlier imports.
Archive imports use the same IndexedDB library and offline search/reading as
Source Catalog imports.

The structured response also exposes the artist's genre as `musicalWork.genre`
and the source's view and list counts as `playableVersion.statistics`, when
available. These values describe the collection date. The popular catalogue uses
the imported all-time view count.

When scraper metadata includes a valid YouTube ID or watch link for the song
or lesson, the catalogue saves the ID and canonical watch URL for that chart
version and publishes the link in `externalLinks`. The host loads the embedded
player only when requested. Previously stored IDs still work.

In the catalogue's **Settings**, **Copy artists (A–Z)** and **Copy artists by
total views** copy the entire local catalogue as tab-separated text. Each row
includes the artist, total songs, total views, the original slug when available,
the number of distinct imported versions, and a `true` or `false` favorite flag.
The flag is true when any version by that artist is a local favorite. Multiple
versions or imports of the same title for an artist count as one song and use
its highest recorded view count. Songs without source view counts contribute
zero. Paste the result into a spreadsheet to use the six columns.

For analysis in another tool, use **Settings → Library → Download artists,
songs and similarity (JSON)**. The versioned file contains artists from the
local catalogue and the imported similarity matrix. Each artist has an `id`,
`name`, optional source `slug` (null when unavailable), and a list of distinct
`songTitles`. The `related` list contains up to ten scored neighbors sorted
from highest to lowest, with `rank`, `similarity` (0–100), and an `artistId`
that references another entry in `artists`. Artists with no local titles or
scores have empty lists for those fields. Both the artist and each related
entry have an `imageUrl` with the public portrait URL from the catalogue or
similarity metadata when available. The value is `null` when a portrait is
unavailable, and the download report shows how many artists have portrait URLs.
Titles without an artist are listed in `uncreditedSongTitles`. The
`songDetails` and `uncreditedSongDetails` maps are keyed by the exported title.
Each entry can include `allTimeViews` (the highest recorded count across local
versions) and `lyricsPreview` (up to the first 100 characters of lyrics in the
local chart, with line breaks and without chord or section annotations).
Missing views and previews are omitted.

Use **Sort by** in the main catalogue, search results, or an artist list to rank charts
by all-time views, list appearances, or the number of distinct imported versions,
highest first. Charts missing the selected count follow charts with a known count.
The add-on applies the order before
pagination and stores one shared preference in browser localStorage. The default
uses recency for the main catalogue, relevance for a search, and song title for
an artist list. The search index
is rebuilt from existing local charts, so stored statistics are available without
reimporting the archive.

The archive's URL identifies the snapshot. Updating the same URL replaces that
snapshot; changing a signed URL creates a separate source. Prefer a stable URL
for repeated updates. Chart identity within an archive uses the original song URL,
so renaming wrapper folders does not create new chart IDs. Duplicate song URLs,
metadata without its matching TXT, malformed metadata or mismatched hashes
reject the whole snapshot and keep the previous version. `songs.json` and
unrelated non-chart files are ignored. TXT files without metadata (such as an
auxiliary `musicas.txt` list) are skipped with a warning in the import report.

### Song versions

A música aparece uma vez na busca e no catálogo. Ao abrir uma música pela
listagem, pela busca ou pelo ranking, o PeekMosaic escolhe a versão favoritada
mais recentemente. Se nenhuma versão for favorita, escolhe a de edição local
mais recente que ainda corresponde ao texto publicado. Sem essas preferências,
abre a versão indicada pelo catálogo. A aba Versões permite abrir qualquer
versão importada e marca a que está aberta.

A sincronização administrativa com o Repertório usa a mesma preferência. O
arquivo enviado inclui o rascunho válido da versão escolhida, se houver. Sem
uma preferência local, a sincronização usa a cifra principal.

O catálogo grava a relação no IndexedDB do navegador. Em importações do
scraper, a URL-base do Cifra Club identifica a música, mesmo se as versões
vierem de arquivos diferentes. A URL de cada versão preserva seu endereço
próprio e cópias da mesma versão compartilham uma entrada na navegação.
O índice é preenchido também para cifras do Cifra Club já importadas.
Em novos arquivos Source Catalog, o identificador da obra associa as cifras
e as versões chamadas Principal ou Original têm prioridade.

Quando o arquivo traz somente alternativas, uma versão disponível representa
a música na busca até a principal ser importada. Os links oferecem as cifras
importadas de pares `.source.json` e `.txt` ou de registros Source Catalog.

### Importing artist similarity

Open **Settings → Artist similarity** in the chord catalogue and select
`artist-similarity.v1.json`. The import is local to the browser. A valid file
replaces the previous similarity data. If the import fails, the previous data
stays available.

Open an artist from the search results to see the highest similarity scores
alongside their charts. **Ranking** opens the full list. The search field
filters it by artist name and preserves the positions. Artists with the same
score share a position.

The UTF-8 file has `schemaVersion: 1`, `kind: "artist-similarity"`, and
`catalogue: "artist-portal-scraper"`. It lists each artist by `slug` and
`name` and includes one entry for each unordered pair of slugs (`a` and
`b`). A pair with `status: "scored"` has a numeric `similarity` from 0 to
100 and counts for both artists. A pair with `status: "insufficient"` has
`similarity: null` and is omitted from the ranking. The file limit is 128 MiB.

### Artist profiles in chart archives

A ZIP or TAR.ZST archive may include one `artist-relations.v1.json` file.
These profiles support the **Relações do artista** panel on individual
chart pages. A malformed profile file produces a warning while valid charts
still import. Archives without the file leave existing profiles in place.

The UTF-8 file uses `schemaVersion: 1` and `catalogue: "artist-portal-scraper"`.
Use the exact scraper artist `slug` rather than the folder label displayed on
screen. List an unordered pair once. The importer builds an entry for each
direction for use on either artist's chart page.

```json
{
  "schemaVersion": 1,
  "catalogue": "artist-portal-scraper",
  "artists": [
    { "slug": "artist-a", "name": "Artist A", "style": "Rock" },
    { "slug": "artist-b", "name": "Artist B", "style": "Pop" }
  ],
  "pairs": [
    { "a": "artist-a", "b": "artist-b", "discovery": { "jev": "ab", "microsoft": "both" } }
  ]
}
```

`discovery` supports `both`, `ab`, `ba`, `neither` and `unknown`.
`ab` means artist B is a discovery for the audience of artist A. Optional
artist and song ratings use the same `jev` and `microsoft` keys, each mapping
context keys such as `festa`, `karaoke`, `intimista`, `escrachado`,
`cantar_junto` and `casamento` to scores from 0 to 3. Omit a score when the
evidence is insufficient. Each optional `songs` item has `title` and can
include `url` and `ratings`.

A pair may include `evidence` objects with a `kind`, an HTTP(S) `url` and
optional `detail`. The supported kinds are `gravacao_estudio`, `convite`,
`apresentacao`, `mesmo_evento`, `mesma_banda`, `composicao`,
`producao_arranjo`, `influencia` and `alias_historico`.

An audience sample declares `source`, `from` and `through` (inclusive
YYYY-MM-DD dates), `totalListeners`, `minArtistListeners` and
`minSharedListeners`. Supply each artist's `listeners` and each pair's
`sharedListeners` for the same sample. The chart page computes co-listening
rates only when the minimums are met.

The catalogue stores one IndexedDB record per artist. The structured chart
includes an optional `artistRelationsUrl`. The host reads that resource
through the browser catalogue when the reader opens **Relações do artista**.
The JSON file limit is 32 MiB and the existing archive limits still apply.

### End-to-end encrypted archive links

The catalogue also accepts `.tar.zst.enc` URLs. The portal distributes only
ciphertext; its short-lived token authorizes downloading those bytes, while a
local certificate is required to read them. The token may be kept in the URL
fragment and is sent by the catalogue in an `Authorization` header. In the
catalogue's **Import from address** section, select the local `.cvcert` file and enter its
passphrase before pressing **Update catalogue**.

The archive is encrypted before upload with a random AES-256-GCM data key,
wrapped to the certificate's RSA public key with RSA-OAEP-SHA256. The browser
unlocks the local private key and decrypts the archive in memory. It does not
send either the private key or passphrase to the portal. The host excludes both
fields from tab persistence and clears them after the update. A failed password,
authentication tag, or import leaves the previous local snapshot intact.

The certificate is protected by a passphrase using PBKDF2-HMAC-SHA256 and
AES-256-GCM. Keep a backup of the certificate and passphrase separately. Losing
either prevents reading the current archive; replacing the certificate means
encrypting and uploading the archive again. All trusted devices share the same
certificate in this first version. Because the add-on is trusted executable
code and the host does not sandbox it, only use the certificate with the
reviewed production catalogue application.

ZIPs are decompressed in the browser with `fflate`; TAR.ZST uses streaming
Zstandard decoding with `fzstd` and incremental TAR reading. Both are bundled
into this add-on; no external decompression service or installed browser tool is needed.
There is no code dependency on the scraper. Encrypted archive support uses only
generic host controls and the protocol's runtime tab-field hints. Supported ZIP methods are Store and Deflate. TAR supports regular files, folders,
GNU long filenames and POSIX extended headers; links and special files are rejected.
The archive type is detected from its bytes. Limits are 128 MiB per
download, 512 MiB expanded, 32 MiB per entry and 100,000 entries. The importer
rejects unsafe or duplicate paths, redirects, unsupported responses and incomplete
archives. The file server must allow CORS (cross-origin browser requests).
Windows/WSL filesystem paths cannot be pasted into this HTTP(S) field.

For example, from the scraper directory, create the archive without changing
the original files:

```bash
tar -I 'zstd -T0 -3' -cf downloads.tar.zst downloads/
```

Serve `downloads.tar.zst` from an HTTP(S) server that permits the host's origin,
then paste its URL, for example `http://localhost:8080/downloads.tar.zst`.

The real archive can be verified against GNU tar over local HTTP with:

```bash
node scripts/verify-scraper-archive.mjs ../artist-portal-scraper/downloads.tar.zst
```

This explicit integration check requires local `tar` and `zstd`. It compares every
imported chart's text, SHA-256, statistics and page URLs with the original files in a
temporary extraction directory, then deletes that temporary directory.

Source snapshots use small IndexedDB records within one transaction, avoiding
Chromium's per-record size limit for complete multi-artist archives. Existing
snapshots are preserved during the storage upgrade.

The catalogue add-on stores source snapshots in IndexedDB and answers the same
generic catalogue, search, and content URLs from the browser. The host renders
its declared **Settings** control group and routes declared resource URLs to
local providers without importing an add-on. The production host build includes
a service worker that caches the application shell and installed add-on bundles.
Source hosts must permit cross-origin browser requests. See
[the browser-owned library decision](adr/0003-browser-owned-source-catalog-library.md).

For offline use, serve a production build from the same stable HTTP(S) origin:

```bash
pnpm build:host
pnpm --filter @addons/host-app exec vite preview --host 0.0.0.0
```

Install the catalogue and viewer while online, configure a source URL, then press
**Update catalogue** before going offline. The development server does not
register the production service worker. For the local Artist Portal, copy its
Source Catalog root URL, currently `http://localhost:5287/source-catalog/`, into
the catalogue settings; a deployed portal can use another base path.

### Cache de navegação do catálogo

Nas listagens de catálogo, o navegador reutiliza uma fotografia em memória dos
dados persistidos. Para evitar reler todas as letras a cada página de resultados,
a busca offline usa um cache persistente separado no IndexedDB. Ele guarda ID,
título, artista e gênero para buscar, além dos campos necessários para montar a
linha: artista e imagem, álbum e ano, tom, capotraste e andamento. Letras, acordes
e metadados brutos não entram nesse cache.

O cache é criado automaticamente para bibliotecas antigas na primeira abertura.
Novas importações, substituições, exclusões e limpeza atualizam os registros de
busca na mesma transação das cifras. Assim, uma falha preserva também o cache
anterior. Atualizar ou excluir uma fonte invalida os resultados em memória.
As páginas de busca são montadas diretamente com os metadados. Para abrir uma
música, um índice persistente liga o ID da cifra ao bloco que contém seu texto.
A leitura busca apenas os blocos necessários, sem percorrer o acervo inteiro.
O índice é criado automaticamente para acervos existentes e atualizado na mesma
transação de importação, substituição, exclusão ou limpeza das fontes. Os textos
continuam no armazenamento original, sem duplicação no índice.

O host prepara até duas páginas seguintes após exibir a página atual. Um cache
limitado a doze páginas de exibição compartilha também as promessas em andamento,
evita repetir a mesma preparação e é invalidado ao atualizar os recursos ou mudar
a configuração dos provedores. Falhas no pré-carregamento não interrompem a página
aberta. Esses caches duram apenas enquanto o módulo ou a configuração atual estão
ativos; o IndexedDB continua sendo a fonte persistente do catálogo.

A preparação do índice lê os blocos reduzidos do cache persistente com cursores,
sem carregar os blocos de letras. O índice e os resultados calculados são
reutilizados em memória durante a sessão. O servidor HTTP mantém a busca mais
ampla, que também pode corresponder a compositores, tons, acordes, tags e palavras
da letra.

Medição local anterior em Chromium, em 19/10/2026, com 17.274 cifras reais
importadas e 25 itens por página: as transições entre páginas levaram de 23 a
33 ms, e a primeira leitura da biblioteca completa cerca de 1,2 segundo. Essa
medição antecede o índice reduzido descrito acima e não mede o uso de memória
da implementação atual.

Na listagem, fora de campos de edição, `←` e `→` mudam uma página;
`Home` abre a primeira e `End` localiza a última, carregando as páginas de
provedores que ainda não foram consultadas. `Page Up` e `Page Down` voltam ou
avançam uma página por vez. Saltos respeitam os limites da listagem. As teclas mantêm
seu comportamento nativo enquanto o foco está em um campo de edição.


The rendered result header also displays external links supplied by the catalogue.
Chord charts supply YouTube and YouTube Music searches using the artist name and
song title. The host accepts HTTP(S) links with labels and opens them in a new tab.

Após navegar com `←`, `→`, `Home`, `End`, `Page Up` ou `Page Down`, a primeira
música da página de destino recebe o foco assim que seus dados aparecem.

Na leitura de uma cifra, o painel abre recolhido a cada música: somente fonte e
transposição aparecem em uma faixa compacta, e a cifra usa toda a largura.
O cabeçalho mostra o tamanho da fonte em pixels e o tom em que a cifra está
sendo tocada, já com a transposição restaurada.
O botão discreto `Settings` expande as demais configurações no painel lateral;
recolhê-lo devolve a largura à cifra sem alterar os valores dos controles.
Em telas estreitas, o painel expandido continua empilhado conforme o layout
responsivo existente.

A opção `Hide tablature`, no grupo `Reading` do painel do visualizador, começa
ativada e é salva como preferência global pelo `state-store`. Ela esconde as
linhas de cordas com nome (`E|---`, `B|---`) ou sem nome (`|---`) e seus
complementos imediatamente acima, como títulos `[Tab - ...]`, indicações
`Parte 1 de 3`, legendas `1ª guitarra` e `riff 1`, acordes isolados e marcas
de técnica como `H.N.`. Títulos musicais como `[Solo]`, acordes
acompanhados de letra e o texto original armazenado permanecem preservados.
Linhas de tempo como `2:52`, identificações de instrumento como
`(Primeiro Violão)` e `( Violão 1 )` e indicações de tablatura antes ou depois do bloco também
são ocultadas. Linhas com slides como `4s5` também desaparecem quando fazem
parte de uma tablatura.
Contagens como `1 . . . 2 . . .` ou `1 ‘ ‘ ‘ 2 ‘ ‘ ‘` e setas de batida são
ocultadas entre os diagramas e junto às extremidades do bloco.
Desligar a opção volta a mostrar esse conteúdo. O filtro pertence ao
`tab-renderer` e é aplicado antes da análise de acordes, nos dois layouts.

Algumas fontes inserem o marcador invisível de largura zero `U+200B` no início
de cada linha. Para reconhecer os acordes e evitar marcações no Monaco, o
visualizador e o editor removem esses marcadores ao preparar o texto e aceitam
quebras de linha LF, CRLF e CR. Os espaços de alinhamento são preservados. O
texto publicado e seu checksum permanecem originais; um rascunho só é gravado
quando a pessoa escolhe salvá-lo.

Na tela da cifra, `Ctrl+←` abre a versão anterior e `Ctrl+→` abre a próxima
versão da mesma música. O atalho percorre as versões na ordem mostrada no
cabeçalho e dá a volta nas duas extremidades.

Com os acordes visíveis, o renderizador mantém as barras `/` isoladas na
linha de acordes nos layouts original e estendido. Elas marcam o tempo.

A cifra é ajustada como texto antes de entrar no renderizador. Esse mesmo
texto é usado na cópia no tom atual. A preparação reserva pelo menos dois
espaços entre acordes vizinhos e usa a largura do símbolo inteiro no tom atual.
Em `A/D` → `Bb/Eb`, a fundamental e o baixo crescem um caractere cada. O
visualizador preserva as colunas originais quando há folga e mantém até cinco
espaços da separação original quando precisa deslocar um acorde. Para manter
o acorde sobre a mesma sílaba, ele amplia um espaço existente na letra
sempre que possível. Se o trecho entre os acordes estiver dentro de uma
palavra, o visualizador preserva a palavra e abre espaço na linha de acordes.

No menu **More** da cifra, **Copiar cifra no tom atual** copia letra e acordes
em texto simples com a transposição aplicada. **Copiar diagnóstico (JSON)** copia
o texto original completo, a saída em texto e HTML, as configurações usadas,
os tons de origem e de destino, os diagnósticos do parser e as etapas de
análise, transposição e preparação para comparar o resultado com a fonte.

**Abrir depuração** abre uma nova aba com o texto original da versão exibida.
O texto passa pelo fragmento da URL, que o navegador não envia ao servidor.
Para reproduzir a renderização com as configurações da leitura, use
**Baixar diagnóstico (.json)** e importe o arquivo na
[página de depuração](https://www.peekmosaic.com/tab-renderer-debug).
A página também aceita o JSON colado. É possível trocar entre a cifra
original e a entrada capturada, editar uma cifra completa ou informar apenas
as linhas de acordes e letra de um compasso. A prévia e as etapas são
recalculadas no navegador. O HTML capturado aparece como código para
comparação.

O comando `pnpm dev` inicia o depurador em paralelo em
`http://localhost:5310/tab-renderer-debug/`. Para iniciar só o depurador, rode
`pnpm dev:tab-renderer` na raiz. O servidor recompila os arquivos e atualiza a
aba do depurador ao salvar, mantendo a cifra e os ajustes em uso.
