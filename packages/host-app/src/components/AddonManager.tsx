import { Fragment, useEffect, useRef, useState } from 'react';
import { getInteractionContractFingerprint, getStateDestination, parseSemVer } from '@addons-poc/protocol';
import type { ReactNode } from 'react';
import type { AddonInstance, AddonManifest } from '@addons-poc/protocol';
import { AddonCard } from './AddonCard';
import { AddonReleaseDate } from './AddonReleaseDate';
import { AddonContractView } from './AddonContractView';
import { FactoryResetControl } from './FactoryResetControl';
import { LOCAL_MANIFEST_SUGGESTIONS, groupManifestSuggestions, isNewerAddonVersion, loadLocalManifestSuggestions, olderManifestUrls, peekMosaicManifestUrl, prioritizePublishedAddonSuggestions } from '../local-manifest-suggestions';
import type { LocalManifestSuggestion } from '../local-manifest-suggestions';
import { orderAddonKeysByDependencies } from '../runtime/dependency-graph';
import { DEFAULT_SEARCH_LIMIT } from '../search';
import type { SearchLanguages, SearchLimitValue } from '../search';

export const ADDON_INSTALL_SECTION_ID = 'addon-install-section';

interface AddonManagerProps {
  addons: AddonInstance[];
  children?: ReactNode;
  onResourcesChanged?: () => void;
  disabledAddonUrls: string[];
  pendingContractUrls: string[];
  searchLimits: Record<string, SearchLimitValue>;
  searchLanguages: SearchLanguages;
  onSearchLimitChange: (manifestUrl: string, value: SearchLimitValue) => void;
  onSearchLanguageChange: (manifestUrl: string, value: string) => void;
  onInspectManifest: (url: string) => Promise<AddonManifest>;
  onInstallFromUrl: (url: string, acceptedFingerprint: string) => Promise<string | undefined>;
  onUpgrade: (oldUrl: string, target: LocalManifestSuggestion) => Promise<string | undefined>;
  onToggle: (manifestUrl: string) => Promise<void>;
  onRemove: (manifestUrl: string) => void;
  onAcceptContract: (manifestUrl: string) => Promise<void>;
  onFactoryReset: () => void | Promise<void>;
  loading: boolean;
}

interface PendingInstallation {
  manifestUrl: string;
  manifest: AddonManifest;
}

export function AddonManager({ addons, children, onResourcesChanged, disabledAddonUrls, pendingContractUrls, searchLimits, searchLanguages, onSearchLimitChange, onSearchLanguageChange, onInspectManifest, onInstallFromUrl, onUpgrade, onToggle, onRemove, onAcceptContract, onFactoryReset, loading }: AddonManagerProps) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pendingInstallation, setPendingInstallation] = useState<PendingInstallation | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [suggestions, setSuggestions] = useState(LOCAL_MANIFEST_SUGGESTIONS);
  const [upgrade, setUpgrade] = useState<{ url: string; state: 'running' | 'success' | 'error'; message?: string }>();
  const [batch, setBatch] = useState<{ running: boolean; updated: number; errors: string[] }>();
  const pendingReviewRef = useRef<HTMLDivElement>(null);
  const busy = loading || inspecting || batch?.running || upgrade?.state === 'running';
  const installedManifestUrls = new Set(addons.map((addon) => peekMosaicManifestUrl(addon.manifestUrl)));
  const availableSuggestions = prioritizePublishedAddonSuggestions([...suggestions.map((suggestion) => {
    const manifestUrl = peekMosaicManifestUrl(suggestion.manifestUrl);
    const installed = addons.find((addon) => peekMosaicManifestUrl(addon.manifestUrl) === manifestUrl);
    return installed && !suggestion.id
      ? { ...suggestion, manifestUrl, id: installed.manifest.id, title: installed.manifest.name, description: installed.manifest.description, version: installed.manifest.version }
      : { ...suggestion, manifestUrl };
  }), ...addons
    .filter((addon) => !suggestions.some((suggestion) => peekMosaicManifestUrl(suggestion.manifestUrl) === peekMosaicManifestUrl(addon.manifestUrl)))
    .map((addon) => ({ manifestUrl: peekMosaicManifestUrl(addon.manifestUrl), id: addon.manifest.id, title: addon.manifest.name, description: addon.manifest.description, version: addon.manifest.version }))]);
  const olderUrls = olderManifestUrls(availableSuggestions);
  const suggestionGroups = groupManifestSuggestions(availableSuggestions);
  const upgradeSources = new Map<string, AddonInstance>();
  const batchTargets = new Map<string, LocalManifestSuggestion>();
  for (const group of suggestionGroups) {
    for (const suggestion of group) {
      const previous = findUpgradeSource(suggestion);
      if (!previous) continue;
      upgradeSources.set(suggestion.manifestUrl, previous);
      if (!batchTargets.has(previous.manifestUrl)) batchTargets.set(previous.manifestUrl, suggestion);
    }
  }

  function findUpgradeSource(suggestion: LocalManifestSuggestion) {
    const version = suggestion.version;
    const installedOlder = !olderUrls.has(suggestion.manifestUrl) && !installedManifestUrls.has(suggestion.manifestUrl) && version && suggestion.contractFingerprint
      ? addons.filter((addon) => addon.manifest.id === suggestion.id && isNewerAddonVersion(version, addon.manifest.version))
      : [];
    const enabledOlder = installedOlder.filter((addon) => !disabledAddonUrls.includes(addon.manifestUrl));
    return (enabledOlder.length ? enabledOlder : installedOlder).reduce<AddonInstance | undefined>(
      (latest, candidate) => !latest || isNewerAddonVersion(candidate.manifest.version, latest.manifest.version) ? candidate : latest,
      undefined,
    );
  }

  const pendingIsLocalSuggestion = pendingInstallation ? availableSuggestions.some((suggestion) => suggestion.manifestUrl === pendingInstallation.manifestUrl) : false;
  const activeProviderIds = new Set(addons
    .filter((addon) => addon.status === 'ready' && !disabledAddonUrls.includes(addon.manifestUrl))
    .filter((addon) => addon.manifest.contract.services.some((service) => service.role === 'provides' && service.id === 'state-store'))
    .map((addon) => addon.manifest.id));

  useEffect(() => {
    let mounted = true;
    void loadLocalManifestSuggestions().then((loadedSuggestions) => {
      if (mounted) setSuggestions(loadedSuggestions);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (pendingInstallation) pendingReviewRef.current?.focus();
  }, [pendingInstallation]);

  const inspectAndReview = async (manifestUrl: string) => {
    setUrl(manifestUrl);
    setInspecting(true);
    try {
      const manifest = await onInspectManifest(manifestUrl);
      setPendingInstallation({ manifestUrl, manifest });
      setError(null);
    } catch (inspectionError) {
      setError((inspectionError as Error).message || 'Could not read the manifest');
    } finally {
      setInspecting(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void inspectAndReview(url);
  };

  const copySuggestion = (manifestUrl: string) => {
    setUrl(manifestUrl);
    setError(null);
    document.getElementById('addon-manifest-url')?.focus();
  };

  const acceptPendingInstallation = async () => {
    if (!pendingInstallation) return;
    const installError = await onInstallFromUrl(
      pendingInstallation.manifestUrl,
      getInteractionContractFingerprint(pendingInstallation.manifest.contract),
    );
    setError(installError ?? null);
    if (!installError) {
      setUrl('');
      setPendingInstallation(null);
    }
  };

  const renderPendingReview = () => {
    if (!pendingInstallation) return null;
    return (
      <section aria-label="Review before installation" style={{ margin: '0 0 12px', padding: 18, border: '1px solid var(--pm-border-strong)', borderRadius: 10, background: 'var(--pm-surface)' }}>
        <h2 style={{ margin: '0 0 6px', color: 'var(--pm-text)', fontSize: 'calc(max(14px, 2.25rem) * var(--pm-settings-scale, 1))', lineHeight: 1.15 }}>{pendingInstallation.manifest.name}</h2>
        <p style={{ margin: '0 0 16px', color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.3125rem) * var(--pm-settings-scale, 1))', lineHeight: 1.5 }}>{pendingInstallation.manifest.description}</p>
        <div ref={pendingReviewRef} tabIndex={-1} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '0 0 18px' }}>
          <button type="button" onClick={() => void acceptPendingInstallation()} disabled={busy} style={{ padding: '10px 14px', border: 'none', borderRadius: 8, background: 'var(--pm-primary)', color: 'var(--pm-primary-text)', cursor: busy ? 'wait' : 'pointer', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))', fontWeight: 700 }}>Install and accept contract</button>
          <button type="button" onClick={() => setPendingInstallation(null)} disabled={busy} style={{ padding: '10px 14px', border: '1px solid var(--pm-border)', borderRadius: 8, background: 'var(--pm-subtle)', color: 'var(--pm-muted)', cursor: busy ? 'wait' : 'pointer', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))' }}>Cancel</button>
        </div>
        <h3 style={{ margin: '0 0 6px', color: 'var(--pm-text)', fontSize: 'calc(max(14px, 1.40625rem) * var(--pm-settings-scale, 1))' }}>Review the contract before installing</h3>
        <p style={{ margin: '0 0 16px', color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))', lineHeight: 1.5 }}>Installation is activated only after this acceptance. If the manifest changes before confirmation, the host will request a new review.</p>
        <AddonContractView
          manifest={pendingInstallation.manifest}
          manifestUrl={pendingInstallation.manifestUrl}
          stateDestination={getStateDestination(pendingInstallation.manifest.contract, activeProviderIds)}
        />
      </section>
    );
  };

  async function upgradeTo(previous: AddonInstance, target: LocalManifestSuggestion) {
    setUpgrade({ url: target.manifestUrl, state: 'running' });
    try {
      const message = await onUpgrade(previous.manifestUrl, target);
      setUpgrade({ url: target.manifestUrl, state: message ? 'error' : 'success', message });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Não foi possível atualizar o add-on.';
      setUpgrade({ url: target.manifestUrl, state: 'error', message });
    }
  }

  async function upgradeAll() {
    setBatch({ running: true, updated: 0, errors: [] });
    const inputs = addons.filter((addon) => addon.status !== 'error')
      .map((addon) => ({ key: addon.manifestUrl, manifest: addon.manifest }));
    const orderedUrls = orderAddonKeysByDependencies([...batchTargets.keys()], inputs);
    const errors: string[] = [];
    let updated = 0;
    for (const oldUrl of orderedUrls) {
      const target = batchTargets.get(oldUrl)!;
      try {
        const error = await onUpgrade(oldUrl, target);
        if (error) errors.push(`${target.title} — ${error}`);
        else updated += 1;
      } catch (reason) {
        errors.push(`${target.title} — ${reason instanceof Error ? reason.message : 'Não foi possível atualizar.'}`);
      }
    }
    setBatch({ running: false, updated, errors });
  }

  const renderSuggestion = (suggestion: LocalManifestSuggestion) => {
  const isOpen = pendingInstallation?.manifestUrl === suggestion.manifestUrl;
  const isInstalled = installedManifestUrls.has(suggestion.manifestUrl);
  const installedUrl = addons.find((addon) => peekMosaicManifestUrl(addon.manifestUrl) === suggestion.manifestUrl)?.manifestUrl ?? suggestion.manifestUrl;
  const isDisabled = disabledAddonUrls.includes(installedUrl);
  const isLatest = Boolean(suggestion.id && suggestion.version && parseSemVer(suggestion.version) && !olderUrls.has(suggestion.manifestUrl));
  const version = suggestion.version;
  const upgradeFrom = upgradeSources.get(suggestion.manifestUrl);
  const upgradeState = upgrade?.url === suggestion.manifestUrl ? upgrade : undefined;
  const actionLabel = upgradeState?.state === 'running' ? 'Atualizando…'
    : isOpen ? 'Close' : isInstalled ? 'Installed' : upgradeFrom ? `Atualizar para v${version}` : 'Install';
  return (
    <Fragment key={suggestion.manifestUrl}>
      <div className="host-addon-suggestion"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          padding: '10px 12px',
          border: '1px solid var(--pm-border)',
          borderRadius: 8,
          background: 'var(--pm-subtle)',
        }}
      >
        <div style={{ flex: '1 1 360px', minWidth: 0 }}>
          <strong style={{ display: 'block', color: 'var(--pm-text)', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))', marginBottom: 3 }}>{suggestion.title}{suggestion.version ? ` · v${suggestion.version}` : ''} <AddonReleaseDate manifestUrl={suggestion.manifestUrl} /></strong>
          <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 5 }}>
            {isLatest && <span style={{ color: 'var(--pm-link)', fontSize: 'calc(max(14px, 1.03125rem) * var(--pm-settings-scale, 1))', fontWeight: 600 }}>Latest available</span>}
            {isInstalled && <span style={{ color: 'var(--pm-success)', fontSize: 'calc(max(14px, 1.03125rem) * var(--pm-settings-scale, 1))', fontWeight: 600 }}>Installed{isDisabled ? ' · disabled' : ''}</span>}
          </span>
          <span style={{ display: 'block', color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))', lineHeight: 1.4, marginBottom: 4 }}>{suggestion.description}</span>
          <code style={{ display: 'block', color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.03125rem) * var(--pm-settings-scale, 1))', overflowWrap: 'anywhere' }}>{suggestion.manifestUrl}</code>
          {upgradeFrom && <small>
            Ao atualizar, você aceita o contrato da versão indicada.{' '}
            <a href={suggestion.manifestUrl} target="_blank" rel="noreferrer">Ver manifesto</a>
          </small>}
          {upgradeState?.state === 'success' && <p role="status">Atualizado para v{version}.</p>}
          {upgradeState?.state === 'error' && <p role="alert">{upgradeState.message}</p>}
        </div>
        <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
          <button
            type="button"
            onClick={() => copySuggestion(suggestion.manifestUrl)}
            disabled={busy}
            aria-label={`Copy ${suggestion.manifestUrl} to the URL field`}
            style={{ padding: '7px 10px', border: '1px solid var(--pm-border)', borderRadius: 6, background: 'var(--pm-subtle)', color: 'var(--pm-muted)', cursor: busy ? 'wait' : 'pointer', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))' }}
          >
            Copy
          </button>
          <button
            type="button"
            onClick={() => {
              if (isOpen) {
                setPendingInstallation(null);
                return;
              }
              if (upgradeFrom) void upgradeTo(upgradeFrom, suggestion);
              else void inspectAndReview(suggestion.manifestUrl);
            }}
            disabled={busy || isInstalled}
            aria-label={upgradeFrom ? `${actionLabel} de ${suggestion.title}` : `${isOpen ? 'Close' : 'Install'} ${suggestion.manifestUrl}`}
            style={{ padding: '7px 10px', border: 'none', borderRadius: 6, background: isInstalled ? 'var(--pm-success-tint)' : isOpen ? 'var(--pm-danger-tint)' : 'var(--pm-primary)', color: isInstalled ? 'var(--pm-success)' : isOpen ? 'var(--pm-danger)' : 'var(--pm-primary-text)', cursor: busy ? 'wait' : isInstalled ? 'default' : 'pointer', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))', fontWeight: 600, opacity: busy || isInstalled ? 0.6 : 1 }}
          >
            {actionLabel}
          </button>
        </div>
      </div>
      {isOpen && renderPendingReview()}
    </Fragment>
  );
  };

  return (
    <>
      {(batchTargets.size > 0 || batch) && (
        <div className="host-addon-batch-update">
          {(batchTargets.size > 0 || batch?.running) && <>
            <button type="button" disabled={busy} onClick={() => void upgradeAll()}>
              {batch?.running ? 'Atualizando plugins…' : 'Atualizar todos os plugins'}
            </button>
            <p>Ao atualizar, você aceita os contratos das novas versões.</p>
          </>}
          {batch && !batch.running && <>
            {batch.updated > 0 && <p role="status">Plugins atualizados: {batch.updated}.</p>}
            {batch.errors.length > 0 && <ul role="alert">
              {batch.errors.map((message, index) => <li key={index}>{message}</li>)}
            </ul>}
          </>}
        </div>
      )}
      {children}
    <div className="host-addon-manager">
      <section id={ADDON_INSTALL_SECTION_ID} style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 'calc(max(14px, 1.3125rem) * var(--pm-settings-scale, 1))', fontWeight: 600, marginBottom: 8, color: 'var(--pm-muted)' }}>
          Add add-on by URL
        </h2>
        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label htmlFor="addon-manifest-url" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
            Add-on manifest URL
          </label>
          <input
            id="addon-manifest-url"
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com/manifest.json"
            required
            disabled={busy}
            style={{
              flex: '1 1 360px',
              minWidth: 0,
              padding: '10px 12px',
              border: '1px solid var(--pm-border)',
              borderRadius: 8,
              background: 'var(--pm-subtle)',
              color: 'var(--pm-text)',
              fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))',
            }}
          />
          <button
            type="submit"
            disabled={busy}
            style={{
              padding: '10px 16px',
              border: 'none',
              borderRadius: 8,
              background: 'var(--pm-primary)',
              color: 'var(--pm-primary-text)',
              cursor: busy ? 'wait' : 'pointer',
              fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))',
              fontWeight: 600,
              opacity: busy ? 0.6 : 1,
            }}
          >
            {busy ? 'Reading...' : 'View contract'}
          </button>
        </form>
        {error && <p role="alert" style={{ color: 'var(--pm-danger)', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))', margin: '8px 0 0' }}>{error}</p>}
      </section>

      {pendingInstallation && !pendingIsLocalSuggestion && renderPendingReview()}

      <section style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 'calc(max(14px, 1.3125rem) * var(--pm-settings-scale, 1))', fontWeight: 600, marginBottom: 8, color: 'var(--pm-muted)' }}>
          Installed add-ons
        </h2>
        <p style={{ color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))', lineHeight: 1.5, margin: '0 0 12px' }}>
          Add-ons that declare search let you adjust how many results appear on each page of the main list.
        </p>
        {addons.length === 0 ? (
          <p style={{ color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))', margin: 0 }}>No add-ons installed.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {addons.map((addon) => (
              <AddonCard
                key={addon.manifestUrl}
                addon={addon}
                busy={busy}
                onResourcesChanged={onResourcesChanged}
                enabled={!disabledAddonUrls.includes(addon.manifestUrl)}
                onToggle={onToggle}
                onRemove={onRemove}
                stateDestination={getStateDestination(addon.manifest.contract, activeProviderIds)}
                searchLimit={searchLimits[addon.manifestUrl] ?? DEFAULT_SEARCH_LIMIT}
                searchLanguage={searchLanguages[addon.manifestUrl]}
                onSearchLimitChange={onSearchLimitChange}
                onSearchLanguageChange={onSearchLanguageChange}
                reviewRequired={pendingContractUrls.includes(addon.manifestUrl)}
                onAcceptContract={(manifestUrl) => void onAcceptContract(manifestUrl)}
              />
            ))}
          </div>
        )}
      </section>

      <section aria-label="Available manifests" style={{ marginBottom: 32 }}>
        <h2 style={{ fontSize: 'calc(max(14px, 1.3125rem) * var(--pm-settings-scale, 1))', fontWeight: 600, marginBottom: 8, color: 'var(--pm-muted)' }}>
          Available manifests
        </h2>
        <p style={{ color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))', lineHeight: 1.5, margin: '0 0 12px' }}>
          Titles and summaries come from each `manifest.json`, without importing or executing the add-on.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {suggestionGroups.map((group) => {
            const visible = group.filter((suggestion) => !olderUrls.has(suggestion.manifestUrl) || installedManifestUrls.has(suggestion.manifestUrl));
            const older = group.filter((suggestion) => olderUrls.has(suggestion.manifestUrl) && !installedManifestUrls.has(suggestion.manifestUrl));
            const heading = visible.find((suggestion) => !olderUrls.has(suggestion.manifestUrl)) ?? visible[0] ?? group[0];
            return (
              <section key={heading.id ?? heading.manifestUrl} aria-label={heading.title} style={{ borderTop: '1px solid var(--pm-border)', paddingTop: 12 }}>
                <h3 style={{ margin: '0 0 8px', color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))', fontWeight: 600 }}>{heading.title}</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {visible.map(renderSuggestion)}
                  {older.length > 0 && (
                    <details>
                      <summary style={{ color: 'var(--pm-muted)', cursor: 'pointer', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))', padding: '6px 0' }}>More versions ({older.length})</summary>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 4 }}>
                        {older.map(renderSuggestion)}
                      </div>
                    </details>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </section>

      <FactoryResetControl disabled={busy} onReset={onFactoryReset} />

    </div>
    </>
  );
}
