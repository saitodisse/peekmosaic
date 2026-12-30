# Changelog

This file describes, in reverse order, how the project evolved. The quick read shows what changed; the technical details record the affected packages and contracts.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [1.52.0] - 2026-12-29

- Recupera automaticamente letras e cifras ausentes nos leitores do Repertório usando o catálogo local e aplica o resultado sem recarregar a página.

## [1.51.0] - 2026-12-26

- A tabela do encontro permite excluir uma música para todos após confirmação administrativa. A navegação segue o ranking completo, sem músicas desabilitadas localmente.

## [1.51.1] - 2026-12-27

- Preserva as linhas em branco e o texto original no modo de leitura original com letras, inclusive ao ocultar tablaturas.
- Publica Viewer 1.4.9 na release fixa de add-ons 1.30.1.

## [1.50.0] - 2026-12-26

- O QR Code do convite ou ranking pode ser minimizado e restaurado pelo botão QR. O navegador lembra a escolha entre telas e libera a coluna lateral do ranking.

## [1.49.1] - 2026-12-26

- “Encerrar encontro” aparece em vermelho discreto no fim do ranking, com a mesma confirmação.

## [1.49.0] - 2026-12-26

- A opção “Artistas do encontro” filtra o catálogo pelos artistas do ranking completo do encontro em destaque antes de dividir os resultados em páginas.

## [1.48.2] - 2026-12-26

- O ranking do encontro mostra quem votou e oculta quem vetou, sem alterar a pontuação.

## [1.48.1] - 2026-12-26

- As configurações do aplicativo e dos complementos usam fontes 30% menores.

## [1.48.0] - 2026-12-26

- Configurações permite trocar o encontro em destaque para todos. O cabeçalho, o ranking e o QR Code acompanham o destaque global do Repertório conectado, mesmo com um convite antigo salvo.

## [1.47.5] - 2026-12-26

- Na listagem, Page Down avança uma página e Page Up volta uma página.

## [1.47.4] - 2026-12-26

- O catálogo agora mostra 12 itens por padrão e oferece 6, 12, 18, 24, 30, 60 ou 120 itens por página para equilibrar a grade.

## [1.47.3] - 2026-12-26

- Os nomes dos artistas nos cards do catálogo usam uma fonte cerca de 15% maior.

## [1.47.2] - 2026-12-26

- O filtro de gênero nos cards ficou menor e mais discreto, com destaque ao passar o mouse ou navegar pelo teclado.

## [1.47.1] - 2026-12-26

- Os cards do catálogo ficaram mais estreitos, com fotos maiores. A contagem de versões continua disponível na tabela.

## [1.47.0] - 2026-12-25

- O controle do encontro permite encerrar a sessão para todos com confirmação. O QR Code e a indicação de conexão saem da tela quando o encontro termina pelo controle ou pelo painel.

## [1.46.0] - 2026-12-25

- O cabeçalho indica a conexão com o encontro em todas as páginas. O ponto pulsa enquanto o encontro responde e para quando a conexão cai.

## [1.45.0] - 2026-12-25

- O controle do encontro inicia uma nova rodada de escolhas ou a votação da próxima música diretamente no PeekMosaic, com as configurações salvas no Repertório.

## [1.44.10] - 2026-12-25

- O detalhe da cifra do encontro usa o cabeçalho compacto, sem QR Code. O convite continua disponível na listagem.

## [1.44.9] - 2026-12-24

- Na página do encontro, tocar no QR Code do convite amplia o código sem abrir o link.

## [1.44.8] - 2026-12-24

- O QR Code flutuante do convite abre em tela cheia ao tocar e fecha com outro toque ou Esc.

## [1.44.7] - 2026-12-24

- Ao abrir uma música do ranking com o Repertório conectado por token, os convidados que acompanham a leitura seguem a seleção também em produção.

## [1.44.6] - 2026-12-24

- O cabeçalho de leitura ocupa menos altura no celular e no computador para deixar mais linhas da cifra visíveis.

## [1.44.5] - 2026-12-24

- O encontro atualiza votos e reenvia as cifras locais ao mudar o ranking, a rodada ou a votação ao vivo, inclusive durante a leitura. Envios com falha são repetidos automaticamente.

## [1.44.4] - 2026-12-24

- Automatically share missing ranking lyrics and charts with guests, prioritizing the selected song.

## [1.44.3] - 2026-12-24

### Fixed

- Local development creates a dedicated Repertório token when missing. Settings explains where to find it and reports disabled integrations.

## [1.44.2] - 2026-12-24

### Fixed

- Settings validates the token before saving, keeps the previous connection on failure and displays feedback next to the form.

## [1.44.1] - 2026-12-24

### Fixed

- Keep the saved token masked and filled in Settings for the connected Repertório server.

## [1.44.0] - 2026-12-24

### Changed

- Remember the Repertório connection and meeting links across browser sessions until disconnection.

## [1.43.0] - 2026-12-24

### Added

- Launch next-song voting from the connected meeting, show the live results and open the winning chart automatically.

## [1.42.0] - 2026-12-24

### Added

- Open the connected Repertório admin panel in a new tab from the meeting ranking.

## [1.41.0] - 2026-12-24

- Restores personal ZIP and JSON backups in Settings with a preview and confirmation. Keeps existing preferences, skips deletions and imports only newer revisions of existing drafts.

## [1.40.0] - 2026-12-24

- Adds authenticated sync and personal backup downloads in JSON and ZIP from local storage or the server.
- Publishes release 1.30.0 with Catalogue 1.12.0 and Storage 1.1.0 change notifications. Updates catalogue cards and table layout.

## [1.39.1] - 2026-12-23

### Fixed

- Preserve lyrics with repeated hyphens between syllables in both chart layouts. Fixed release 1.29.1 includes Viewer 1.4.8 and Editor 1.1.9 with parser 2.2.13.

## [1.39.0] - 2026-12-14

### Added

- Keep the meeting QR visible on the ranking and in the song header, with a persistent setting to hide it.
- Open a specific Repertório meeting for local testing and synchronize the browser catalogue using local admin sign-in.

### Changed

- Give titles and artists more space in the ranking, with quieter scores and voter names.
- Save the latest voter contributions per meeting in the browser so they remain available between syncs.

## [1.38.0] - 2026-12-13

### Added

- Display a Repertório do Encontro invitation QR in the corner of the app, with a full-screen view and controls to hide and restore it.

## [1.37.0] - 2026-12-12

### Changed

- Make the mobile music catalogue denser while keeping controls touch-friendly, with a six-item page-size option.
- Align arrow-key navigation with card and table layouts, and return focus to the catalogue after category changes.
- Simplify ranking-list rows by keeping repertoire marking in the table view.

## [1.36.0] - 2026-12-12

### Added

- Search by song title directly from an artist's page while keeping the artist selected.
- Update all installed plugins with available upgrades in one action from Settings. Retry failed upgrades individually or as a batch.

### Changed

- Open charts from the catalogue, search, and the meeting ranking using the latest favorite, then the latest valid local edit. Administrative synchronization with Repertório uses the same choice and includes the valid draft text.
- Open the reading sidebar on **Geral**, with **Edit**, a compact **Mais** menu, and the available YouTube and YouTube Music links. Stay on **Versões** when switching versions there.
- Show a short ranking summary in Settings and link to the full ranking.
- Return to reading after saving a local draft and reload the chart so the latest text appears. Add space around the editor controls.
- Publish Viewer 1.4.7 and Editor 1.1.8 in fixed add-on release 1.29.0.

### Fixed

- Preserve standalone `/` beat marks on chord lines in both renderer layouts.

## [1.35.0] - 2026-12-08

- Start a chromatic tuner from the header with one click. Use the microphone to see the detected note, frequency, and tuning deviation.

## [1.34.0] - 2026-12-08

- Add a mobile reading header and sidebar tabs for versions, artist relations, settings, and ranking.
- Synchronize original local chart records with Repertório do Encontro.
- Share the current song and transposition from the local administrator session.
- Start the local Repertório server alongside PeekMosaic.
- Publish fixed add-on release 1.28.0 with artist genres in catalog exports.

## [1.33.0] - 2026-12-07

- Add artist portraits, a table view, and per-meeting song skipping to the ranking.
- Load voter names through the Repertório administrator session.
- Remember the chart sidebar preference across songs.

## [1.32.0] - 2026-12-07

- Open the featured meeting ranking inside PeekMosaic, with songs in the order returned by Repertório do Encontro.
- Open charts from the ranking and move between ranked songs with the Previous and Next links or the arrow keys.

## [1.31.0] - 2026-12-06

- Export artist portraits, song views, and up to 100 characters of clean lyrics from principal charts, with progress feedback.
- Connect the host to an active Repertório do Encontro ranking.
- Publish Catalogue 1.11.0, Viewer 1.4.5, and Editor 1.1.6 in fixed add-on release 1.27.0.

## [1.30.0] - 2026-12-02

### Added

- Import `artist-similarity.v1.json` locally to rank related artists by their similarity scores.

### Changed

- Show up to six rows of similar artists with larger names and compact percentages. Show percentages in the full ranking too.
- Open catalogue settings with the chart and similarity drop areas visible.
- Publish Chord Chart Catalogue 1.10.0, Chord Chart Viewer 1.4.4, and Chord Chart Editor 1.1.5 in fixed add-on release 1.26.0.

## [1.29.0] - 2026-12-01

### Added

- Filter the catalogue by one or more categories in cards and table view. Select a song's category to show that category alone and use its name as the heading. Clear the selection from the catalogue toolbar.
- Select an artist from the reader title or recommendations to open that artist's catalogue and clear the category selection.

### Changed

- Standardize host typography and show a song's category when its cover has no album title.
- Publish Chord Chart Catalogue 1.9.0, Chord Chart Viewer 1.4.3, and Chord Chart Editor 1.1.4 in fixed add-on release 1.25.0.

## [1.28.0] - 2026-11-30

### Added

- Choose a local WAV for the PeekMosaic logo and set when its eyes change position. Edit individual cues, paste a timeline, or load an Audacity label file. Save the audio and timeline in the browser.
- Show up to twelve artists in each recommendation preview, with portraits or album covers, in a wider responsive sidebar.

### Changed

- Keep the startup splash silent and visible for two seconds.
- Open an artist's song list directly from the reader. Show comparison details on hover.
- Publish Chord Chart Catalogue 1.8.0, Chord Chart Viewer 1.4.2, and Chord Chart Editor 1.1.3 in fixed add-on release 1.24.0.

## [1.27.1] - 2026-11-29

### Fixed

- In Settings, highlight only the newest PeekMosaic release when multiple releases publish the same add-on version. Earlier manifests remain available under More versions.

## [1.27.0] - 2026-11-28

### Added

- Show album details in the catalogue and filter an artist's songs by album across all pages.
- Preserve source and artist metadata on import, offer a copy of the stored chart record, and show available music and lesson videos in the reader.
- Add contextual keyboard shortcut help and refine the catalogue, reader, favorites, and add-on settings layouts.

### Fixed

- Preserve at least two spaces between adjacent chord symbols in the current key, including slash chords, while keeping lyric alignment where possible.
- Update loose imports that match an existing source URL and keep their existing content links valid.

### Changed

- Publish Chord Chart Catalogue 1.7.0 and Chord Chart Viewer 1.4.1 in fixed add-on release 1.23.0, and expose the viewer and updated debugger on PeekMosaic.

## [1.26.0] - 2026-11-28

### Added

- Switch the catalogue and search results between cards and a table, and remember the selected layout in the browser.
- Show the centered Peek logo when entering the app. Show it briefly without animation when the system requests reduced motion.

### Changed

- Follow the system light or dark preference using the PeekMosaic palette throughout the app.
- Enlarge interface text and chord-chart reading, keep text at least 14 pixels high, and make navigation, form controls, and keyboard focus easier to see.

## [1.25.0] - 2026-11-28

### Added

- Sort catalogue and search results by the number of imported versions.
- Show the saved key, signed transposition, and font size in the reading header and Favorites table. Open an artist's songs from the table.
- Cycle through song versions with Ctrl+Left and Ctrl+Right.
- Include the original slug, distinct version count, and local favorite flag in both artist spreadsheet exports, alongside song and view totals.
- Start the Tab Renderer debugger with `pnpm dev` and automatically rebuild and reload local add-ons. Preserve debugger inputs during live reload.

### Changed

- Open the debugger with the selected version's original chart text already filled in.
- Save the search page size as a browser-wide preference and reset search filters when selecting the PeekMosaic logo.
- Show only the total number of downloaded charts in the catalogue settings summary.
- Publish Chord Chart Catalogue 1.6.0, Chord Chart Viewer 1.4.0, and Chord Chart Editor 1.1.2 in fixed add-on release 1.22.0.

### Fixed

- Keep lyric lines with hyphenated words such as “Diz-lhe” visible in both chart layouts.

## [1.24.0] - 2026-11-27

### Added

- Replay whole charts or individual bars in a dedicated Tab Renderer debug page, with live preview and intermediate rendering data.
- Copy a chart in the current key and copy or download a JSON diagnosis to replay in the debugger.

### Fixed

- Hide quote-marked beat counts with their tablature.

### Changed

- Publish Chord Chart Viewer 1.3.0 in fixed add-on release 1.21.0.

## [1.23.0] - 2026-11-27

### Added

- Upgrade an installed add-on to its latest available version in one click. Keep its enabled state and search preferences, and retain the previous installation if activation fails.
- Open saved chart links from older published releases through the upgraded add-on.

## [1.22.0] - 2026-11-27

### Added

- Open saved charts from the Favoritas page and return to it from any version.
- Show how many distinct versions each song has in the catalogue and search results.

### Fixed

- Keep the newest collection when several imported scraper pairs share a source URL and report how many duplicates were skipped.

### Changed

- Publish the catalogue, viewer, and editor as fixed add-on release 1.20.0.

## [1.21.0] - 2026-11-24

### Added

- Import loose scraper TXT and metadata pairs from files or folders. Reimport a version independently of the other versions.
- Group imported charts under the principal version and link to alternatives directly from the chart header.

### Changed

- Compact the chart layout, expand the editing area, disable editor line wrapping by default and add key and font controls to the preview.
- Keep edit mode in the URL and publish the updated add-ons as fixed release 1.19.0.

### Fixed

- Filter tablature and its annotations from reading mode. Preserve chord timing, recognize alternate chord notation and join lyric continuations with four spaces.

## [1.20.1] - 2026-11-22

### Fixed

- Rank artists and sidebar categories by their category score, using model coverage and track ratings to break ties. Preserve shared positions when the evidence is identical.
- Migrate saved artist profiles automatically so their track ratings contribute to the rankings.

### Changed

- Publish fixed add-on release 1.18.1 with Chord Chart Catalogue 1.3.1.

## [1.20.0] - 2026-11-22

### Added

- Import multiple chart archives by selection or drag and drop, with per-file results and a completion toast. Keep URL and encrypted-key import in its own settings tab.
- Import optional artist relationships from an archive or a standalone JSON file. Show related artists, measured co-listening, and filterable category rankings ordered by score, with shared positions for ties.
- Show chart views and a popularity bar relative to the most viewed chart in the catalogue.
- Save chart favorites locally and export artist lists from the catalogue.

### Changed

- Publish catalogue, viewer, and editor updates as fixed add-on release 1.18.0.
- Start with an empty catalogue and use imported source metadata for ordering artist results.

### Removed

- Remove bundled sample charts and artwork from the public catalogue.

## [1.19.5] - 2026-11-13

### Removed

- Remove the Wikipedia, Markdown, Favorites, and Add-on Health packages, local manifest suggestions, and development servers.

## [1.19.4] - 2026-11-13

### Added

- Show verified publication dates beside installed and available fixed add-on releases, including older versions and legacy manifest URLs.

## [1.19.3] - 2026-11-13

### Changed

- Publish fixed add-on release 1.17.3 and suggest the updated catalogue, viewer, and editor through branded PeekMosaic URLs, preserving older releases.

### Fixed

- Speed up artist result pages with persistent search and display metadata, avoiding repeated reads of complete chart blocks.
- Open imported charts through a persistent ID-to-block index instead of scanning the whole local library.
- Migrate existing libraries automatically and update both indexes atomically when importing, replacing, deleting, or clearing sources.

## [1.19.2] - 2026-11-03

### Fixed

- Route requests from branded add-on manifest URLs to their local resource providers when the executable bundle uses a different origin, restoring access to imported charts.

## [1.19.1] - 2026-11-03

### Fixed

- Restore the offline application worker when add-ons are installed after a factory reset, and wait for activation before caching them.

## [1.19.0] - 2026-11-03

### Changed

- Keep only chart metadata used by the app when importing scraper files; omit the complete `.source.json` object and chord list, and migrate existing browser libraries to the compact format while retaining genre and selected view statistics.
- Keep only artist, title, and genre in the in-memory search index, and read chart data from IndexedDB only for matching pages and opened results.
- Publish updated chord catalogue, viewer, and editor add-ons as fixed release 1.17.2.
- Move published add-ons ahead of local-only development examples in localhost suggestions.

### Fixed

- Make factory reset clear all same-origin local and session storage, IndexedDB databases, service workers, and offline caches.

## [1.18.2] - 2026-11-02

### Added

- Publish fixed add-on release 1.17.1 and use its branded manifest routes as the latest production suggestions.

### Fixed

- Remove timestamps and adjacent tab-only metadata when tablature is hidden, while preserving song lyrics and section headings.
- Let rendered tablature fill the available section width without nested gutters.

## [1.18.1] - 2026-11-02

### Changed

- Rename the repository, local project directory, and Vercel host project to PeekMosaic while preserving published protocol and add-on identities.
- Update the GitHub links and production host reference to the new repository and Vercel project names.
- Connect www.peekmosaic.com as the production host; peekmosaic.com redirects to it. Keep existing versioned add-on release addresses unchanged for compatibility.
- Expose branded manifest URLs under www.peekmosaic.com while proxying to each unchanged versioned release project.

## [1.18.0] - 2026-11-02

### Added

- Introduce the PeekMosaic name, high-resolution logos, app icons and matching violet, cyan and amber theme across the host, installed application and project documentation.
- Group available add-on manifests by add-on, identify installed and latest available versions, and reveal older versions on demand.
- Present an enlarged, karaoke-inspired chart view on wide screens.

### Changed

- Streamline the chart header and keep font size and transposition controls inside Settings.
- Show the current chart title and key in the fixed header.
- Cache the PeekMosaic logo for offline use and serve it directly in production.

## [1.17.0] - 2026-11-02

### Added

- Keep font size, transposition and the declared played key visible in the fixed header while reading or editing a chart, with motion-aware value changes.
- Expose imported artist genre and collected view and list statistics in structured chart content, including metadata retained by previous imports.

### Changed

- Publish a new fixed add-on release and use its manifests in the production suggestions.

## [1.16.2] - 2026-11-02

### Changed

- Show add-on settings and search controls together with the expanded contract.
- Show each suggested add-on's version from its manifest.

### Fixed

- Hide tablature with slide notation and instrument captions when tablature is disabled.
- Recognize leading zero-width markers and line endings in chord charts and the local editor while preserving the published source.

## [1.16.1] - 2026-11-02

### Fixed

- Accept a TAR root directory entry (`./`) while retaining path safety checks.
- Document archive limits and importing independent parts as separate snapshots.

## [1.16.0] - 2026-10-31

### Added

- Import local ZIP and TAR.ZST archives into the chord catalogue without uploading them to a server.
- Add-on release preparation and public verification commands, with a documented release workflow.

### Changed

- Detect encrypted and unencrypted archives by their contents, regardless of URL extension.

- Suggest the fixed 1.16.0 add-on release in production.

### Fixed

- Published catalogue functions return plain-text content using the supported response API.

## [1.15.0] - 2026-10-31

### Changed

- Suggest local manifests on localhost and release-specific manifests in production.
- Publish the chord add-ons as a preserved release with its own catalogue and editor assets.

## [1.14.1] - 2026-10-31

### Fixed

- Published chord viewer defaults to the public catalogue instead of localhost.
- The editor contract identifies the public catalogue endpoint.

## [1.14.0] - 2026-10-31

### Added

- Published chord catalogue, viewer, editor and local storage manifests are suggested in settings.

## [1.13.0] - 2026-10-31

### Added

- The chord viewer can hide tablature while preserving lyrics and chord charts.

## [1.12.1] - 2026-10-28

### Fixed

- Blank lines separate chord-chart sections even without bracketed titles, while blank lines immediately after a title keep it attached to its content.
- Loading charts from structured catalogue payloads or pasted text preserves the indentation of the first chord and the original whitespace.
- The local tab renderer preserves standalone and consecutive lyric lines, including text annotations, instead of dropping lines without chords.

## [1.12.0] - 2026-10-28

### Added

- The chart detail page navigates to the previous or next result with the left and right arrow keys, following the active search list and artist filter.
- The chart detail page copies the complete original text source to the clipboard.

## [1.11.0] - 2026-10-21

### Added

- Artist search results can be filtered from the list, alphabetized across provider pages, and navigated with configurable page sizes and keyboard controls.
- Chord results include YouTube and YouTube Music search links, and the viewer keeps the last font size as the default for charts without a saved preference.
- Catalogue browsing reuses its in-memory library snapshot and search results, with cache invalidation after source updates or deletion.

### Changed

- The chart viewer opens with a compact control panel and allows advanced settings to expand on demand.
- Returning from a chart with Escape restores focus to that chart in the results list.

## [1.10.1] - 2026-10-19

### Fixed

- Imported charts now open in the editor through the browser-owned resource service, even when the catalogue server has no copy of the chart.
- The editor keeps its rendering session on the registered custom element, so reloading its bundle no longer leaves an empty editor element.
- The host fallback displays structured chart text and its source label when no chart renderer is active.

## [1.10.0] - 2026-10-19

### Added

- The chord catalogue imports scraper exports as ZIP or TAR.ZST archives and
  supports end-to-end encrypted TAR.ZST archives that are decrypted locally
  with a passphrase-protected certificate.
- Catalogue settings accept local certificate files and short-lived credentials
  without persisting them in host tab state; sensitive values are cleared after
  the action that uses them.
- Archive imports validate and bound extraction, preserve scraper metadata, and
  store large source snapshots in bounded IndexedDB records while retaining
  the previous snapshot when an import fails.

## [1.9.0] - 2026-09-30

### Added

- The Chord Chart Catalogue imports multi-artist Source Catalogs from a URL list in Settings. Manual updates verify file checksums and save each complete source snapshot in the browser, keeping the previous snapshot when an update fails.
- The production host build provides an offline application shell and caches installed add-on bundles, so downloaded charts can be searched and read without the source, catalogue, or viewer servers.
- Downloaded sources have a separate deletion action; removing a URL from Settings only stops future updates.

### Changed

- The host renders declared Settings controls and resolves local content resources through generic add-on services, without importing catalogue or viewer packages.
- The chord viewer reads chart content from the browser library when it is available.

## [1.8.0] - 2026-09-26

### Added

- An independent chord editor add-on with Monaco, a live preview from the viewer's declared service, and browser-local drafts. The editor serves Monaco from its own origin and provides a plain-text fallback.
- An optional, domain-neutral `host.content-editor` convention for editing a result. The host shows an Edit action only when a provider accepts the content URL.
- A `addons.chords.drafts` service that lets the viewer display a saved draft while its source checksum matches the published chart; a changed source is not silently overwritten.

### Changed

- Development mode and the local manifest suggestions include the editor on port `5309`. The catalogue remains read-only, and the public protocol package is unchanged.
- Catalogue rows can declare provider-defined display columns. The chord catalogue uses them for artist portraits, song titles, and albums with first-release years; other add-ons retain the generic table.

### Fixed

- The host restores add-ons and rechecks dependent providers in dependency order. Result pages wait until restoration finishes before checking which add-ons can render or edit them, so the Edit action is not lost during startup transitions.

## [1.7.0] - 2026-09-22

### Added

- A control may declare `source: true` when it chooses *which* content to read.
  A result page that already holds the content hides those controls and keeps
  only the ones that change how it is read: the host filters by the declaration
  (`readingSections` in `packages/host-app/src/tab-view.ts`), so it stays free of
  domain rules. The chord viewer marks the **Chart** group and **Data format**.
- With an empty search field the host lists what the active add-ons publish
  instead of showing nothing: the first catalogue each add-on declares, with the
  per-add-on page size, cursor paging, **Previous page** and **Next page**, and
  the `page` parameter in the URL. The table names the mode **Catalogue** and
  every row opens the same dedicated content page as a search result.
- The chord viewer keeps the controls of the group **Current chart** — font size
  and transposition — per chart, under `chords-viewer:song:<id>`, while every
  other control stays global in `chords-viewer:settings`. A chart nobody has
  adjusted opens with the transposition at **zero** and the global font size, so
  transposing one song never follows into the next one, and returning to a song
  brings back what it had.
- The viewer notifies the host when the chart or the controls change
  (`subscribe`), which is how the panel of a page that opened a chart by URL
  shows the controls of that chart. The generic tab record is no longer used by
  this add-on: its values would have been shared by every chart.

### Fixed

- The global search field can be cleared again. The effect that hydrates the
  saved search reacted to the address bar, so clearing the field read the stored
  term back — into the field and into the URL — and the previous search returned.
  It now reads the query the page opened with, once, when the add-ons are ready.
- A single control change reaches the add-on with no wait. The live action now
  runs straight away when the controls have been still for one pause (60 ms,
  `LIVE_PAUSE_MS`), and only a change inside the pause is queued for the rest of
  it: an arrow key or a click applies in 15–21 ms against the 145 ms of the fixed
  pause it replaced. A drag still coalesces, now at 60 ms instead of 120 ms.
- Changing a control of a rendered result no longer waits for the drag to end.
  The live action used to restart its pause on every change, so a dragged slider
  froze the chart until the person stopped, and each change read the content URL
  again from the catalogue and rendered the chart twice. Now the action runs at
  most once per 120 ms with the newest values, the page paints the view that came
  with the response, and the content view provider reads a content URL once and
  hands the chart it read to its own add-on. Measured on the demo chart: a drag
  across 60 values renders 12 views with no HTTP request, against one view after
  the drag and one request per change before.
- The rendered view is inserted through a memoized leaf (`RenderedHtmlView`), so
  a page that re-renders while a control moves no longer drops the chart subtree
  and parses it again on every step.
- The tab state reaches storage after a 400 ms pause instead of on every step of
  a drag, and a write still waiting is flushed when the page goes away.
- The controls of a page open with the values saved in storage. A record read
  after the add-on had already answered used to replace the values on screen, and
  an unmount flushed an empty state over the saved one — which is what left the
  panel of a result page showing the minimum of every slider until a control was
  touched. Storage now only fills the controls the add-on has not reported yet.
- A result page paints a response view only after the provider of the add-on
  accepted the content URL. Without that guard, the add-on restoring its own
  controls on an article page could paint the chart it had open, replacing an
  article the person opened.

### Removed

- The live demo modal and the gear button that opened it in the header. Add-on
  configuration lives only in **Settings**, which is also where an installed
  add-on opens on the detail route `#/addons/<encoded-manifest>`. The modal and
  the sidebar it hosted (`LiveDemoModal`, `AddonSidebar`) are gone, and the home
  page keeps only the search listing.

### Changed

- The header navigation calls the home route **Start**, and the back link of an
  add-on page reads **← Back to start**.
- The chord viewer no longer offers a **Scroll speed** control. It was kept for
  parity with the AC viewer, which stores it without driving any scrolling, so it
  only took a row of the panel.
- The chord viewer no longer offers a capo control, in the panel or in the
  response items. A capo declared by the chart is still reported as a property of
  the chart; the sounding key is not computed from a control the person cannot
  set.
- **Render chart** moved from the **Chart** group to **Options**, next to the
  presets and the restore button, so the source group holds only controls that
  choose the content.

## [1.6.0] - 2026-09-19

### Added

- `@addons/addon-chord-catalog`, an HTTP add-on that lists and searches chord
  charts and delivers them on demand, on port `5295`.
- `@addons/addon-chord-viewer`, an in-process add-on that renders a chord chart
  with controls, on port `5305`.
- A ported copy of `@achorde/tab-renderer@0.8.5` (MIT) inside the viewer add-on,
  with its license and a provenance file, so chord rendering uses the same engine
  as the AC viewer without depending on that project.
- A rendered view in the tab response: `view: { kind: "html", html }` is declared
  in `packages/protocol/src/domain/tab.ts`, validated at runtime, and inserted by
  the host. The text body remains the fallback.
- The four literal presets of the AC viewer, plus controls for font size, line
  height, chord height, block margin, section gap, and section title size.
- Key detection for charts without metadata, and symbol simplification applied
  to the chart text before parsing.
- The rendered chart on a result page is no longer clipped to `70vh` with a
  scroll of its own: it grows to its full height and the document is the only
  scroller, so the wheel moves the page wherever the pointer is and the control
  panel has no scroll to trap it.
- A rendered result now shows the control panel of the add-on behind it, beside
  the chart, and a change made there renders the result again — the shape of the
  AC viewer's version page. The add-on tab and the result page share one
  controller, and the viewer shares one state between its tab and its content
  view, so both always render what the panel says.
- A rendered result uses the whole window, while a prose article keeps its
  readable width. The rendered chart also gained padding around the panel and
  inside it.
- The declarative tab gained three additions: a field may declare its kind
  (`range`, `toggle`, `color`), an action may be `live` and run again while its
  controls change, and a response may return `values` to move the controls it
  rewrote.
- The chord viewer now exposes the whole dial panel of the AC viewer as sliders,
  toggles, and colour pickers, in the same groups as that panel (its current
  chart, reading, chord, lyric, section, and page folders), and the chart
  re-renders while a control moves. The preset and reset buttons move the controls to match.
- The controls of an add-on now live in a panel that stays visible while the
  response scrolls. `contract.ui` fields and actions accept an optional `group`,
  used as the heading of the section that holds them; the viewer declares six.
- A rendered result page: the host asks the service declared by convention as
  `host.content-view` for a view of a search result, so clicking a chord chart
  opens the rendered chart instead of the article layout. Providers that decline
  the URL keep the previous behaviour, which is why Wikipedia results are
  unchanged.
- A structured chart payload with the vocabulary of the AC archive: musical
  work, playable version, chart record with a checksum, sections, and shapes.
- [`docs/CHORD-CHART.md`](docs/CHORD-CHART.md), with the data format, the control
  table, and what was reused from the AC projects.
- Decision 22, recording that the chord-chart add-ons depend on nothing from
  `ac15`, `achorde`, or the AC12 archive, and that the viewer carries a ported
  engine instead of a dependency.

### Changed

- The viewer add-on renders with the ported tab renderer instead of a local
  engine; its bundle now includes React and is around 900 KB unminified.
- In-process add-ons may ship TSX: the bundler used by the `serve` scripts now
  builds with the automatic JSX runtime.
- The tab response body and the plain-text content fallback of the host are
  rendered in a monospace font, because both are preformatted text whose columns
  must line up.
- `pnpm dev`, `pnpm kill-all`, `pnpm dev:addons`, the local manifest shortcuts,
  and the health add-on all include the two new ports.
- The demonstration now has two HTTP add-ons and five in-process add-ons.

## [1.5.1] - 2026-09-14

### Changed

- The repository documentation, host interface, add-on manifests, diagnostics,
  scripts, and tests are now written in English.
- Examples, fixtures, and public-facing messages use consistent English
  terminology while preserving the protocol and supported language options.
- Dependency blocking in the host derives its reason from declared services, so
  it remains compatible with the published protocol package.

## [1.5.0] - 2026-09-13

### Changed

- The global search field now enables native autocomplete and browser history.

## [1.4.0] - 2026-09-12

### Added

- The Wikipedia integration now exposes `content.json` with structured content,
  page metadata, media, URLs, counts, source, duration, request ID, and response
  headers.
- The host records all information exchanged between the host, add-on, and
  Wikipedia API in the browser console and server debug output.
- Wikipedia results now open on a dedicated page with a centered image, title,
  description, summary, and link to the original article.
- Responses for missing articles now return a specific `404` instead of turning
  a missing article into a `500` error.

### Changed

- The Wikipedia descriptor documents the structured endpoints and available
  metadata while keeping `content.txt` compatible with existing consumers.
- The main article view was reduced to essential content; full details remain
  available in JSON and through the debug flow.

## [1.3.1] - 2026-09-10

### Fixed

- Wikipedia search now identifies the client, retries transient `429` and `5xx`
  failures, deduplicates simultaneous calls, and caches each page for 60 seconds,
  avoiding `500` failures after reloading the list.

## [1.3.0] - 2026-09-10

### Added

- Global search now uses `q` and `page` in the URL, allowing the term and current
  page to be restored and shared.
- The table offers **Previous page**, the current page, and **Next page** at
  both the beginning and end of the list.
- Cursor pagination was added to the protocol, HTTP server, host client, and
  Wikipedia search.
- The host opens a result's text content in a modal and shows Wikipedia content
  directly in the description when available.

### Changed

- Navigation replaces the entire result page without accumulating the previous
  page, and preserves visited pages for returning without a new request.
- Wikipedia limits each page to the maximum allowed by the extracts API and the
  total search to 500 records.
- List descriptions are truncated to 140 characters, and their column occupies
  at most half the window width.
- The configurable search limit accepts an empty field and uses 10 by default.

## [1.2.0] - 2026-09-10

### Added

- The live demo now opens and closes through a gear icon in a responsive modal.
- Active extensions now have dedicated dynamic detail and configuration routes.
- Factory reset removes the host's persisted installations, configuration, and
  state after explicit confirmation.

### Changed

- The home page now shows only the main listing; extension details are not
  repeated there.
- The local demonstration was reduced to the maintained add-ons: Markdown,
  Favorites, Health, Local Storage, and Wikipedia.

### Removed

- The Hello, Hello PT, Counter, Aggregator, Session Storage, Debug, Library,
  Web Quotes, and Poems add-ons were removed from the demonstration.

## [1.1.2] - 2026-09-09

### Changed

- The home page now uses all available width and presents the live demo in a
  responsive right sidebar.
- The result table removes the URL column and makes each item's name the link to
  its content.

## [1.1.1] - 2026-09-09

### Changed

- The extension sidebar now shows the search result limit for Library, Quotes,
  Poems, and Wikipedia.
- The sidebar control shares the same persisted configuration as Settings and
  continues applying the limit to the main table.

## [1.1.0] - 2026-09-08

### Added

- A fixed search field at the top of the host, with Enter to search and Esc to
  clear.
- A central result table on every route, including when no add-ons are
  installed.
- Normalization of Web Quotes, Poems, and Wikipedia responses into rows with
  type, ID, URL, name, description, and optional emoji or image.

### Changed

- Active HTTP add-ons that declare `search` are now queried in parallel, with
  isolated failures shown in the table.
- Each search add-on gained a configurable result limit persisted with the
  installation.
- The last query and its rows are persisted by the active `state-store` under
  `host:search:results:v1`.

### Documentation

- Architecture, PRD, phases, decisions, glossary, and READMEs were updated to
  record global search and the remaining work for generic catalog, reading, and
  complete HTTP response validation.

## [1.0.7] - 2026-09-08

### Changed

- The Local Storage and Session Storage tabs now list states automatically when
  opened.
- The JSON panel now appears only for those two providers, and Session Storage
  also allows opening each state's full value.

## [1.0.6] - 2026-09-08

### Fixed

- Counter stopped rereading the old value on every action when the host-mediated
  `state-store` created a new bridge. The `+1` button now preserves successive
  increments after a page reload.
- The add-on gained a regression test simulating host mediation and a dedicated
  test instruction in its README.

## [1.0.5] - 2026-09-08

### Changed

- The add-on is now called **Add-on Health** in the interface and metadata.
- Each result now shows the name obtained from the manifest next to the queried
  address, with a local fallback name when the server does not respond.

## [1.0.4] - 2026-09-08

### Fixed

- Health no longer queries only the four text HTTP servers; it now checks the 14
  demonstration servers, including in-process add-ons.
- The `contract.http` declaration, tab description, and Health tests now use the
  same complete manifest list.

## [1.0.3] - 2026-09-08

### Changed

- The demonstration sidebar now shows named **Activate** and **Deactivate**
  actions for each add-on, making Quotes and Poems activation visible and
  actionable.
- Add-ons whose contract changed now show **Review and activate** and take the
  person to Settings instead of accepting a click that would have no effect.
- Review of a local installation appears directly below the selected add-on,
  receives focus when opened, and switches between **Install** and **Close**.

## [1.0.2] - 2026-09-08

### Documentation

- The current POC state was recorded with 136 passing tests, a passing production
  build, and explicit limits for local verification.
- Planning was corrected to recognize version compatibility and basic cleanup
  after initialization failure as implemented.
- Remaining work for unloading add-ons when deactivating or removing them,
  recovery from cleanup callback failures, and a generic HTTP resource interface
  was detailed.
- Requirements and the order of upcoming work were aligned: lifecycle, HTTP
  experience, priority editing, manifest caching and updates, followed by
  isolation.

## [1.0.1] - 2026-08-24

### Changed

- All workspace consumers, including the host, HTTP server, and add-ons, now
  declare `@addons-poc/protocol@1.0.0` as an npm dependency.
- The lockfile records the published package integrity without local links to
  `packages/protocol`.
- Workspace installation now explicitly allows the newly published version
  during pnpm's package-age verification window.

### Publication

- Public publication of `@addons-poc/protocol@1.0.0` and installation in a clean
  consumer were confirmed.

## [1.0.0] - 2026-08-24

### Added

- `@addons-poc/protocol@1.0.0`, publicly published to npm under the MIT license.
- Contract v1 with JSON Schema, SemVer range, capabilities, namespaced
  descriptors, method schemas, UI, state, HTTP, and logs.
- `host.services.use(contract)`, the optional official `state-store`, and
  blocking for incompatibilities, required dependencies, and cycles.
- Loader, registry, status, and adapter runtime moved to the host.
- ADR 0001 and protocol packaging validation.
- The Settings screen now lists the 14 local manifests with titles, descriptions,
  and actions to copy or start installation.

### Changed

- All add-ons and the host directly depend on `@addons-poc/protocol`.
- All manifests use only `contract`; the legacy parser was removed.
- Example services use namespaced identifiers.
- The loader accepts relative paths only in the bundle's internal manifest, using
  the public manifest URL as the canonical `entrypoint`.
- `pnpm dev` and `pnpm kill-all` cover all executable projects and their ports,
  with synchronization comments between the scripts.

### Documentation

- Each package gained its own README with responsibility, contract,
  dependencies, ports, commands, and limits.
- `docs/PACKAGES.md` became the operational index, and the central guides now
  point to it.

## [0.4.1] - 2026-08-23

### Documentation

- Documentation now describes the delivered URL-based installation path,
  contract review, and persistence of choices after reloading the page.
- Remaining limits were corrected to highlight the absence of caching, updates,
  transactional unloading, version negotiation, and code isolation.
- Requirements and phases now record dedicated routes, new review of changed
  contracts, and host mediation of declared interactions.

## [0.4.0] - 2026-08-23

### Added

- Each manifest now declares a complete interaction contract: services, fields,
  actions, inputs, outputs, state, HTTP, and logs.
- Installations now show a readable explanation and the full manifest JSON in a
  terminal-style expansion below the add-on.
- The host includes local-state, session, and debugging add-ons to demonstrate
  where each value is stored and which effective provider serves it.
- The `json-highlighter` viewer was integrated into the host without highlighting
  paths or opening a modal.

### Changed

- The host validates the contract before activating an add-on, restricts
  services and action inputs to what was declared, and requires new acceptance
  when the remote contract changes at the same URL.
- The four HTTP servers now transparently declare incoming resources, returned
  data, and external calls.
- The specification, architecture, decisions, glossary, and domain context
  were updated to record protocol `contract` 1.0.0 and its observable limits.

## [0.3.0] - 2026-08-20

### Documentation

- The technical and introductory versions were consolidated into one progressive
  documentation set.
- Each subject now starts with the problem and overview before presenting
  contracts, flows, and limitations.
- Decisions previously gathered in the former planning document now form
  `docs/DECISIONS.md`.
- Outdated references were aligned with current code behavior.

### Added

- A hash-based routing foundation with no external dependency for future
  host-owned URL navigation.
- A Docker configuration to run the OpenViking service locally.

### Changed

- The temporary `temp/` directory is now ignored by Git.

## [0.2.0] - 2025-08-19

This version expanded the demonstration: in-process add-ons began composing
services, and a fourth remote server brought Wikipedia content.

The names `textFormatter`, `searchProvider`, `healthCheck`, and **Extras** below
describe that version's historical implementation. In v1, services are
namespaced (`addons.markdown.text-formatter`, `addons.aggregator.search-provider`,
and `addons.health.health-check`), and each domain remains in its own package.

### Added

- `@addons/addon-markdown`, then identified as `textFormatter`, for Markdown and
  HTML.
- `@addons/addon-aggregator`, then identified as `searchProvider`, with
  failure-tolerant parallel search.
- `@addons/addon-favorites`, with the `addons.favorites` service and optional
  `state-store` persistence.
- `@addons/addon-health`, then identified as `healthCheck`, for availability and
  latency.
- `@addons/addon-text-wikipedia`, on port `5294`, with searches and summaries
  obtained from Wikipedia APIs.
- Formatting, favorites, and bookmark-storage helpers kept in their own
  add-ons.
- Infrastructure services registered by the host with `addonId: "host"`.
- The **Extras** area in the host, with formatting, aggregated search, favorites,
  and server-health demonstrations.

### Changed

- `pnpm dev` now also starts the Wikipedia server.
- The host `tsconfig.json` now uses `noEmit`, avoiding generated JavaScript next
  to TypeScript files.
- Documentation now includes composition between add-ons and services provided
  by the host.
