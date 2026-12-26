import { useId, useState } from 'react';
import type { AddonInstance } from '@addons-poc/protocol';
import { AddonContractView } from './AddonContractView';
import { addonRoute, href } from '../router';
import { getSearchLanguages, parseSearchLimitInput } from '../search';
import type { SearchLimitValue } from '../search';
import { AddonSettingsPanel } from './AddonSettingsPanel';
import { AddonReleaseDate } from './AddonReleaseDate';

interface AddonCardProps {
  addon: AddonInstance;
  busy?: boolean;
  onResourcesChanged?: () => void;
  enabled: boolean;
  onToggle: (manifestUrl: string) => void;
  onRemove: (manifestUrl: string) => void;
  stateDestination: string;
  searchLimit: SearchLimitValue;
  searchLanguage?: string;
  onSearchLimitChange: (manifestUrl: string, value: SearchLimitValue) => void;
  onSearchLanguageChange: (manifestUrl: string, value: string) => void;
  reviewRequired?: boolean;
  onAcceptContract?: (manifestUrl: string) => void;
}

export function AddonCard({ addon, busy = false, onResourcesChanged, enabled, onToggle, onRemove, stateDestination, searchLimit, searchLanguage, onSearchLimitChange, onSearchLanguageChange, reviewRequired = false, onAcceptContract }: AddonCardProps) {
  const settingsGroups = addon.ui?.settingsGroups ?? ['Settings'];
  const settingsFields = addon.ui?.fields?.filter((field) => field.group !== undefined && settingsGroups.includes(field.group));
  const hasSettings = Boolean(settingsFields?.length);
  const disclosureId = useId();
  const showAddonSettings = enabled && !reviewRequired && addon.status === 'ready' && hasSettings;
  const hasDropzones = settingsFields?.some((field) => field.type === 'file' && field.fileAction);
  const [expandedOverride, setExpandedOverride] = useState<boolean>();
  const expanded = expandedOverride ?? (showAddonSettings && Boolean(hasDropzones));
  const toggleAvailable = !busy && !reviewRequired && addon.status !== 'error';
  const searchTypes = [...new Set((addon.manifest.contract.resources ?? []).filter((resource) => resource.name === 'search').flatMap((resource) => resource.types))];
  const searchLanguages = getSearchLanguages(addon);
  const selectedSearchLanguage = searchLanguages.includes(searchLanguage ?? '') ? searchLanguage! : searchLanguages[0];
  const searchLimitInputId = `search-limit-${encodeURIComponent(addon.manifestUrl)}`;
  const searchLanguageInputId = `search-language-${encodeURIComponent(addon.manifestUrl)}`;
  return (
    <div className="host-addon-card">
      <div className="host-addon-card-header">
        <h3 className="host-addon-card-heading">
          <button
            type="button"
            className="host-addon-card-disclosure"
            aria-expanded={expanded}
            aria-controls={disclosureId}
            aria-labelledby={`${disclosureId}-name ${disclosureId}-action`}
            onClick={() => setExpandedOverride(!expanded)}
          >
            <span className="host-addon-card-identity">
              <strong id={`${disclosureId}-name`}>{addon.manifest.name}</strong>
              <span className="host-addon-card-release">
                <span>v{addon.manifest.version}</span>
                <AddonReleaseDate manifestUrl={addon.manifestUrl} />
              </span>
            </span>
            <span className="host-addon-card-disclosure-label" id={`${disclosureId}-action`}>
              {expanded ? 'Collapse' : 'Open'} {showAddonSettings || searchTypes.length > 0 || searchLanguages.length > 1 ? 'settings' : 'details'}
              <span className="host-addon-card-chevron" aria-hidden="true" />
            </span>
          </button>
        </h3>
        <p className="host-addon-card-description">{addon.manifest.description}</p>
        <div className="host-addon-card-actions">
          {!reviewRequired && enabled && addon.status === 'ready' && (
            <a href={href(addonRoute(addon.manifestUrl))} aria-label={`Open the page of ${addon.manifest.name}`}>
              Open page
            </a>
          )}
          {reviewRequired && onAcceptContract && (
            <button type="button" className="is-review" disabled={busy} onClick={() => onAcceptContract(addon.manifestUrl)}>
              Review and enable
            </button>
          )}
          <button type="button" onClick={() => onToggle(addon.manifestUrl)} disabled={!toggleAvailable}>
            {reviewRequired ? 'Awaiting review' : enabled ? 'Disable' : 'Enable'}
          </button>
          <button type="button" className="is-remove" disabled={busy} onClick={() => onRemove(addon.manifestUrl)}>
            Remove
          </button>
        </div>
      </div>
      <div id={disclosureId} hidden={!expanded}>
      {searchTypes.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--pm-border)' }}>
          <label htmlFor={searchLimitInputId} style={{ color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))' }}>
            Results per page ({searchTypes.join(', ')})
          </label>
          <input
            id={searchLimitInputId}
            type="number"
            min={1}
            max={500}
            step={1}
            value={searchLimit}
            onFocus={(event) => event.currentTarget.select()}
            onClick={(event) => event.currentTarget.select()}
            onChange={(event) => onSearchLimitChange(addon.manifestUrl, parseSearchLimitInput(event.target.value))}
            aria-label={`Maximum search results for ${addon.manifest.name}`}
            style={{ width: 72, padding: '6px 8px', border: '1px solid var(--pm-border)', borderRadius: 6, background: 'var(--pm-field)', color: 'var(--pm-text)', font: 'inherit', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))' }}
          />
          <span style={{ color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.03125rem) * var(--pm-settings-scale, 1))' }}>Empty uses the default of 10.</span>
        </div>
      )}
      {searchLanguages.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--pm-border)' }}>
          <label htmlFor={searchLanguageInputId} style={{ color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))' }}>Search language</label>
          <select
            id={searchLanguageInputId}
            value={selectedSearchLanguage}
            onChange={(event) => onSearchLanguageChange(addon.manifestUrl, event.target.value)}
            disabled={addon.status !== 'ready'}
            aria-label={`Search language for ${addon.manifest.name}`}
            style={{ minWidth: 132, padding: '6px 8px', border: '1px solid var(--pm-border)', borderRadius: 6, background: 'var(--pm-surface)', color: 'var(--pm-text)', font: 'inherit', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))' }}
          >
            {searchLanguages.map((language) => (
              <option key={language} value={language}>{language === 'pt' ? 'Portuguese (pt)' : language === 'en' ? 'English (en)' : language}</option>
            ))}
          </select>
        </div>
      )}
      {showAddonSettings && <AddonSettingsPanel addon={addon} onResourcesChanged={onResourcesChanged} />}
      {expanded && (
        <details className="host-addon-contract-disclosure">
          <summary>Contract and manifest</summary>
          <AddonContractView manifest={addon.manifest} manifestUrl={addon.manifestUrl} stateDestination={stateDestination} />
        </details>
      )}
      </div>
      {addon.status === 'blocked' && <p role="status" style={{ margin: '12px 0 0', color: 'var(--pm-warning)', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))' }}>Blocked until a required dependency becomes available{addon.blockReason ? `: ${addon.blockReason}` : '.'}</p>}
      {reviewRequired && <p role="status" style={{ margin: '12px 0 0', color: 'var(--pm-warning)', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))' }}>The contract changed since the last acceptance. Review the JSON below before enabling.</p>}
    </div>
  );
}
