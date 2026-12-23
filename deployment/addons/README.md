# Publishing a fixed add-on release

A fixed release keeps its own manifest, bundle, catalogue function and Monaco files. The host identifies an installation by its manifest URL. In Settings, **Atualizar para v…** accepts the selected release's contract and replaces the previous installation once the new release loads. The host carries over the enabled state and search preferences. **Atualizar todos os plugins** runs the same upgrade for each installed plugin with an available release and lets the user retry failures. A Vercel project owner can still overwrite or delete a release. Preserve it by leaving its deployment and domain in place.

Settings exposes branded manifest URLs under `https://www.peekmosaic.com/addons/<version>/...`. The host project proxies those paths to each fixed release project. Keep the original `https://addons-poc-release-<version>.vercel.app` origins active because published manifests and older installed add-ons still use them directly. A host rebrand does not overwrite or move a release; add a matching proxy rule when publishing a new version. Old installation URLs are normalized to the branded alias only for the Settings display. The stored manifest URL remains unchanged, preserving installation identity.

The current host shows the newest available version per add-on and keeps older unique versions inside an accordion. Release 1.29.1 bundles Catalogue 1.11.1, Viewer 1.4.8, Editor 1.1.9, and the Tab Renderer debug page. Settings advertises the updated Viewer and Editor; the current Catalogue suggestion remains at 1.28.0. Settings offers Storage from 1.17.0. Earlier releases remain available for existing installs. Local servers remain on localhost. The older 1.15.0 catalogue has a known failure in its plain-text content route. The issue is corrected in 1.16.0.

## Prepare

1. Choose a new stable `MAJOR.MINOR.PATCH` release number and a new Vercel project named `addons-poc-release-MAJOR-MINOR-PATCH`. Check that the project and its `.vercel.app` domain do not already exist. Never select an existing release project.
2. Update the release origin in the viewer manifest and placeholder and editor manifest. Update each add-on's own manifest version when its behavior or contract changes. Do not change the host suggestions until the release has been deployed and verified.
3. Run `pnpm addons:prepare 1.17.3` with the chosen version. The command builds the protocol, bundles the four add-ons and catalogue function, and writes a standalone Vercel directory at `temp/addons-poc-release-1-17-3`. It refuses an existing directory and rejects an origin mismatch. A failed preparation leaves its directory for inspection; move it aside before retrying.

## Publish and verify

1. Create a new Vercel project in the intended team, then deploy the prepared directory to it. For example:

   ```sh
   pnpm exec vercel project add addons-poc-release-1-17-3 --scope <team>
   pnpm exec vercel project inspect addons-poc-release-1-17-3 --scope <team> --json
   pnpm exec vercel deploy --yes --prod --project addons-poc-release-1-17-3 --scope <team> --cwd temp/addons-poc-release-1-17-3 --local-config temp/addons-poc-release-1-17-3/vercel.json
   ```

   Confirm that the assigned public domain matches the origin printed by the preparation command. Create release projects without a Git connection so later pushes to the host repository cannot overwrite a fixed release.
2. Run `pnpm addons:verify 1.17.3`. This checks public HTTP access, CORS, protocol validation, exact bundle URLs, catalogue listing and plain-text content, and the Monaco loader. It does not replace an end-to-end browser test: install all four manifests in the host, open a chart and check the editor and preview.
3. Add the new release version to the branded rewrite rules in the root `vercel.json` and to `PUBLISHED_RELEASE_VERSIONS` in `packages/host-app/src/local-manifest-suggestions.ts`. Point the current published suggestions at that release. Verify the branded manifest and bundle routes before deploying the host. Localhost suggestions must remain local; production should show the branded URLs. Record version changes in the changelog.

The public catalogue starts empty. Imported catalogues and drafts remain in the browser. `pnpm addons:verify` performs read-only network requests; `pnpm addons:prepare` writes only to a new directory under `temp/` and does not publish anything.
