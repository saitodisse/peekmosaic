# PeekMosaic

Imagine an application that gains new capabilities without being rebuilt every time. A developer publishes an extension, provides its address, and the application starts using it. If that extension fails, another one can take over.

The GitHub repository and product are now named **PeekMosaic**; the repository was originally called `addons-app-poc`. Published protocol and add-on package identities remain stable for compatibility. The production host is [www.peekmosaic.com](https://www.peekmosaic.com); [peekmosaic.com](https://peekmosaic.com) redirects to it. Settings uses branded routes such as `www.peekmosaic.com/addons/1.17.2/chord-catalog/manifest.json`; each route proxies to its fixed, versioned release project. The original `addons-poc-release-<version>.vercel.app` addresses stay active for older installs and manifests. This is a proof of concept, or **POC**: a small, runnable, testable laboratory created to find out whether an architecture works before taking it to a real product.

PeekMosaic follows the device's light or dark appearance using charcoal blue, verdigris, tuscan sun, sandy brown, and burnt peach. The host uses `peekmosaic-logo-horizontal.svg` in its header, `peekmosaic-icon.svg` for the browser icon, and `peekmosaic-app-icon-1024.png` for installed app icons. The vertical SVG and 4096-pixel PNG remain available for larger brand placements.

## The problem we want to solve

Plugins often depend on the main codebase or a central store. In the first case, adding a capability requires changing and rebuilding the application. In the second, an extension author depends on an intermediary's approval and infrastructure.

This project explores a third path: independent add-ons described by a manifest and identified by that manifest's address. The main application, called the **host**, knows the system contracts but does not need to know the details of each implementation.

This idea was inspired by Stremio's add-on protocol. The inspiration lies in the technical boundaries—manifest, HTTP resources, and URL-based discovery—not in the type of content distributed.

## What you can see working

The project demonstrates two add-on formats that coexist under the same protocol:

1. **In-process add-on:** a JavaScript module loaded by the host from the URL declared in the manifest. During initialization, it registers the services allowed by its contract.
2. **HTTP add-on:** an independent server. Example clients query catalogs, searches, and texts through HTTP routes. The host installs its manifest and combines `search` resource responses into a global table without knowing each extension's implementation.

The runtime and tests also demonstrate **priority** and **fallback**. When two add-ons provide the same service, the internal registry orders the implementations and the fallback operation tries the next one when the previous one fails. Fallback helpers are internal to the runtime; the public add-on API remains `host.services.use(contract)`.

In **Settings**, a person can enter a manifest URL, review the protocol contract, and only then install the add-on. The choice, disabled extensions, and contract acceptance survive a page reload. Each active extension gets its own route in the sidebar.

## Quick architecture overview

```text
                        contracts and rules
                    ┌──────────────────────┐
                    │ @addons-poc/protocol │
                    │ contract v1, schema,│
                    │ validation and SDK  │
                    └──────────┬───────────┘
                               │
             ┌─────────────────┴─────────────────┐
             │                                   │
    ┌────────▼────────┐                 ┌────────▼────────┐
    │    Host App     │                 │     Add-ons     │
    │ React, manager  │                 │ in-process or   │
    │ and demos       │                 │ HTTP servers    │
    └─────────────────┘                 └─────────────────┘
```

`@addons-poc/protocol` is the public compatibility boundary. The host runtime (loader, registry, states, and adapters) lives in `packages/host-app/src/runtime`; add-ons do not depend on the host or on one another. HTTP add-ons use `@addons/addon-server`, a Node.js server with no external runtime dependencies.

## How to run

You need Node.js and `pnpm`. From the project root, run:

```bash
pnpm install
pnpm dev
```

The command starts the host at `http://localhost:5280`, one HTTP server, and three in-process add-ons. Each one publishes its own manifest and bundle; the host does not serve them.

| Port | Add-on | Content source |
|---:|---|---|
| `5295` | Chord chart catalogue | Chord chart import and search |

The in-process add-ons use ports `5305`, `5308`, and `5309`. For example, `http://localhost:5305/manifest.json` publishes the chord viewer, and `http://localhost:5309/manifest.json` publishes the chord editor. Each in-process add-on can be run separately with `pnpm --filter @addons/<name> serve`.

`pnpm dev` also starts the Tab Renderer debugger at `http://localhost:5310/tab-renderer-debug/`.
If the sibling checkout `../repertorio-do-encontro` exists, it starts its development server on
`http://localhost:5290` in parallel. Install that checkout's dependencies and configure its database
as described in its README before running both services.
The host uses Vite's automatic updates. Saving an add-on source file rebuilds and restarts its
local server, then reloads the host tab so it loads the new bundle. The debugger rebuilds and
reloads its own tab when its source files change.

In WSL2, open `http://localhost:5280` manually in the Windows browser. The server already listens on `0.0.0.0`, and the script avoids trying to open a browser inside Linux.

To stop the processes started by development mode:

```bash
pnpm kill-all
```

### Other useful commands

| Command | What it does |
|---|---|
| `pnpm dev:host` | Starts only the host |
| `pnpm dev:addons` | Starts only the chord add-on servers |
| `pnpm dev:tab-renderer` | Starts only the Tab Renderer debugger |
| `pnpm --filter @addons/addon-chord-viewer serve` | Bundles and serves only the chord viewer on `5305` |
| `pnpm test` | Runs tests for all packages |
| `pnpm build:host` | Creates the host production build |

### Protocol published to npm

The public package lives in `packages/protocol` and is available as
`@addons-poc/protocol@1.0.0`. All workspace consumers use this published
version; the lockfile records the registry package, not a local link. To confirm
the artifact and test a consumer:

```bash
npm view @addons-poc/protocol@1.0.0 version dist.tarball
npm install @addons-poc/protocol@1.0.0
```

Before publishing a future version, confirm the account and ownership of the
`@addons-poc` scope before using `npm publish --access public`; there is no
automatic fallback to another name.

## How to explore the host

The host starts without embedded add-ons. In **Settings**, enter a manifest URL:

- review the protocol contract before installing;
- accept the contract to activate the extension;
- open the route created in the sidebar;
- disable, remove, or reload the page to check that the choice persists.

The same screen suggests local `manifest.json` URLs on localhost and fixed published release URLs on other hosts. See the [add-on release guide](deployment/addons/README.md) to prepare and verify a new release. Titles and
descriptions are read generically from each manifest without loading its bundle:
**Copy** fills in the URL field, and **Install** fills in the field and starts
contract review.

The host has a fixed search field at the top. Press **Enter** to query all
active HTTP add-ons that declare `search`; press **Esc** to clear the field and
table. With the field empty the same table lists what the active add-ons publish
instead: the first catalogue each add-on declares, page by page, through the same
**Previous page** and **Next page** buttons and the same `page` URL parameter.
Only add-ons that declare a `catalog` resource contribute to that listing. The home page keeps only the search listing; every extension is
configured in **Settings**, which also opens the page of each installed add-on
in the form `#/addons/<encoded-manifest>`. Each normalized row shows type, ID,
name, and description; clicking a name loads the content URL on a dedicated
page, with an emoji or image when the manifest or response provides one. In
Settings, each search add-on can set its result limit
between 1 and 500. The host offers **Previous page** and **Next page** when the
add-on returns a continuation cursor; changing pages replaces the table with
that page's items. The `q` term and `page` number stay in the URL through
`nuqs`, allowing searches to be shared and restored. With an active
`state-store` provider, the query, page, rows, and cursors are persisted.

The HTTP server started by `pnpm dev` remains available as an independent example at `http://localhost:5295/manifest.json`; the host neither knows it in advance nor includes it in its build.

### Edit a chart locally

Install the local storage, chord catalogue, chord viewer, and chord editor manifests in **Settings** (`5308`, `5295`, `5305`, and `5309`). Open a chart from the catalogue and choose **Edit**. The editor loads Monaco and shows a live preview rendered by the viewer. **Save local draft** stores the revision in this browser and returns to reading with the updated chart. **Discard draft** returns to the published chart. The published catalogue stays intact. The add-ons collaborate through declared protocol services.

Use the search field on an artist page to find a title in that artist's songs. Opening a song from the catalogue, search, or ranking prioritizes its most recent favorite, then its most recent valid local edit. The same choice applies when an administrator synchronizes chart files to Repertório do Encontro. See [Chord charts](docs/CHORD-CHART.md) for version selection, editing and reading controls.

### Synchronize charts with the local Repertório

The local setup lets you test the same ranking and chart sharing flow as production. Keep a dedicated browser profile so the catalogue stored in IndexedDB stays available when you reopen the browser. A temporary automation session can check pages, but use a visible browser with a persistent profile for imports and GitHub sign-in.

1. Start both projects with their development commands. Open PeekMosaic at `http://localhost:5280` and Repertório at `http://localhost:5290`. Use the same hostname each time so the browser can find its stored catalogue.
   With both checkouts side by side, PeekMosaic `pnpm dev` creates a random `PEEKMOSAIC_TOKEN` in Repertório’s ignored `.env.development.local` when no token or target file exists. Copy only the value into Settings → Token da instância and connect. Existing settings are preserved. For a blank token or an existing target file without a token, set a separate development token manually and restart Repertório.
2. In PeekMosaic **Configurações**, install **Chord Chart Catalogue** and **Chord Chart Viewer** from the local manifest suggestions. In the catalogue settings, choose the files from the scraper's `zip/` folder under **Local archives**. Select all parts of the chosen export. The files are processed in the browser. Wait for the report and verify a known title by searching the catalogue after a reload.
3. If an archive reports invalid metadata, inspect the named `.source.json` and its matching `.txt`. Repair invalid pairs at the source when possible. For local testing, repackage the valid pairs in a separate copy of the failed archive, preserving their relative paths, and import that copy. Keep the original export intact.
4. Open `http://localhost:5290/admin` and select **Abrir convite no PeekMosaic** for the desired meeting. Choose **Conectar como administrador e sincronizar cifras** in PeekMosaic. Use **Entrar no modo local e sincronizar** when the Repertório dev server has `LOCAL_ADMIN=true`. If GitHub is required, finish sign-in in the visible browser and return to the sync window.
5. Compare the number of synchronized charts with the number of songs in the ranking. Open the song details in Repertório to verify the lyrics and use **Mostrar acordes** to check the full chart. If a song is still unavailable, check that its title and artist match a chart in this profile, then synchronize again. Repeat the sync after importing more charts or changing the ranking.

On WSL with WSLg, a visible Chromium can be opened with `chromium --user-data-dir="$HOME/.local/share/peekmosaic-repertorio-test/desktop" http://localhost:5280/ http://localhost:5290/`. Substitute the installed Chromium executable if needed. The song URL parameter `seguir=0` lets you inspect a particular song while the presenter changes songs in PeekMosaic. It still shows the latest saved chart when the page is reloaded.

When installed plugins have upgrades, **Atualizar todos os plugins** appears at the top of **Configurações**.

## Project packages

| Package | Responsibility |
|---|---|
| [`@addons-poc/protocol`](packages/protocol/README.md) | Contract v1, JSON Schema, SemVer, service descriptors, validators, and authoring SDK |
| [`@addons/host-app`](packages/host-app/README.md) | Generic React application that installs and presents add-ons by URL |
| [`@addons/addon-server`](packages/addon-server/README.md) | HTTP server for text add-ons |
| [`@addons/addon-storage-local`](packages/addon-storage-local/README.md) | Optional official `state-store` service using `localStorage` |
| [`@addons/addon-chord-catalog`](packages/addon-chord-catalog/README.md) | HTTP chord-chart catalogue with listing, search, and chart delivery |
| [`@addons/addon-chord-viewer`](packages/addon-chord-viewer/README.md) | In-process chord-chart renderer with controls |
| [`@addons/addon-chord-editor`](packages/addon-chord-editor/README.md) | Monaco chart editor and local drafts |

## Where to continue reading

All documentation follows the same progression: it starts with the simplest explanation and goes deeper only afterward.

1. [`docs/PLANNING.md`](docs/PLANNING.md) tells how the problem and solution evolved.
2. [`docs/PRD.md`](docs/PRD.md) defines what the POC must prove.
3. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) explains the components, flows, and current limitations.
4. [`docs/DECISIONS.md`](docs/DECISIONS.md) records decisions and their consequences.
5. [`docs/MANIFEST-SPEC.md`](docs/MANIFEST-SPEC.md) specifies the two manifest formats.
6. [`docs/PHASES.md`](docs/PHASES.md) shows what has been delivered and what is still planned.
7. [`docs/GLOSSARY.md`](docs/GLOSSARY.md) defines the terms used in the project.
8. [`docs/PACKAGES.md`](docs/PACKAGES.md) gathers each package's README and command.
9. [`docs/CHORD-CHART.md`](docs/CHORD-CHART.md) explains the chord-chart data
   format, its controls, and what was reused from the AC projects.
10. [`docs/DESIGN.md`](docs/DESIGN.md) specifies the visual identity, screens, and interaction patterns.

## Public contract v1

Every manifest has a single `contract` section with protocol version, SemVer
range, capabilities, service descriptors, declarative UI, state, HTTP, and
logs. The publishable schema is in `@addons-poc/protocol/schema`. Services that
are not official use namespaced names such as `addons.hello.greeter`.

`host.services.use({ id, version, methods })` returns a typed, mediated proxy.
Declared input and output are checked at the point of use. The host chooses
providers by priority and makes fallback explicit. A missing required service
blocks installation until a compatible provider appears; required cycles are
also blocked.

## Current limits

This POC proves the protocol, but it is not yet a production-ready platform. Each add-on must publish its own manifest and bundle or HTTP server. Complete unload when disabling or removing add-ons, generic catalog and reading for HTTP resources, complete response validation, priority editing, manifest caching and updates, sandboxing, and network proxying are still missing.

Version `1.2.0` keeps the previous version's global search and per-add-on limits, uses the full width available on the home page, opens the live demo in a gear-triggered modal, and turns each result name into a content link. Active extensions use dedicated detail routes in the form `#/addons/<encoded-manifest>`. The [state inspection verification from 2026-09-08](docs/PHASES.md#state-inspection-verification-on-2026-09-08) records initial loading, opening Local and Session details, and hiding the panel in other tabs. The [global search verification](docs/PHASES.md#global-search-verification-on-2026-09-08) records the table, per-add-on limits, and persistence. The recommended next step is to complete unload, including failures in cleanup callbacks, and then finish generic HTTP catalog and reading support.

Plugins are trusted and may call global APIs. The manifest records external I/O
for review, but v1 does not provide sandboxing, a network proxy, mediated
`onUnload`, or direct `fetch` blocking. These limits are intentional and are
explained in the documentation.

## License

MIT.

## Backup pessoal no Repertório do Encontro

Em Configurações, informe o endereço HTTPS de uma instância de confiança e o token fornecido pelo responsável. Use **Conectar e sincronizar**. O endereço e o token ficam no localStorage deste navegador até desconectar. Ao renovar o token no servidor, conecte novamente. Use apenas extensões e add-ons confiáveis no mesmo navegador.

Todos os dispositivos ligados à mesma instância compartilham uma coleção. A sincronização ocorre ao conectar, após mudanças, ao voltar à aba ou à rede e a cada 30 segundos enquanto a aba está visível. Confira o estado do backup antes de fechar a aba ou limpar o navegador. Reabra a página para recarregar preferências que já estavam em uso.

Entram as edições com texto e checksum originais do rascunho, favoritos por URL de versão, tom e preferências por cifra, configurações do leitor, layout, ordenação, paginação, preferências do encontro, marcações de músicas desconhecidas e o áudio do logo com sua sequência de olhos. O catálogo original deve estar disponível no outro dispositivo. Ficam de fora os catálogos importados, dados derivados, caches, instalações de add-ons, endereços de importação que podem conter segredos, certificados, credenciais e dados temporários de sessão.

Cada registro conserva a alteração mais recente. Empates e preferências antigas sem data favorecem o servidor. Exclusões sincronizadas também têm data. Mantenha os relógios dos dispositivos ajustados. A cópia representa o estado atual e não mantém histórico de revisões.

Em **Baixar backup**, escolha este dispositivo ou o servidor autenticado. O ZIP contém o mesmo JSON com registros por chave e partes de áudio em Base64. A cópia local funciona sem conexão. Guarde o arquivo em local seguro, pois ele não tem senha.

Em **Restaurar backup**, selecione o ZIP original ou o JSON (até 256 MB descompactado), confira a quantidade de registros e confirme. A restauração adiciona dados ausentes, mantém preferências existentes e só substitui uma cifra editada por uma revisão mais recente. Exclusões do arquivo são ignoradas. Se estiver conectado, a sincronização automática continua ativa.
