import { useState } from 'react';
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
  const hasSettings = addon.ui?.fields?.some((field) => field.group !== undefined && settingsGroups.includes(field.group));
  const [expanded, setExpanded] = useState(false);
  const toggleAvailable = !busy && !reviewRequired && addon.status !== 'error';
  const searchTypes = [...new Set((addon.manifest.contract.resources ?? []).filter((resource) => resource.name === 'search').flatMap((resource) => resource.types))];
  const searchLanguages = getSearchLanguages(addon);
  const selectedSearchLanguage = searchLanguages.includes(searchLanguage ?? '') ? searchLanguage! : searchLanguages[0];
  const searchLimitInputId = `search-limit-${encodeURIComponent(addon.manifestUrl)}`;
  const searchLanguageInputId = `search-language-${encodeURIComponent(addon.manifestUrl)}`;
  return (
    <div className="host-addon-card" style={{
      padding: '12px 16px',
      border: '1px solid var(--pm-border)',
      borderRadius: 8,
      background: 'var(--pm-subtle)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((current) => !current)}
        style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '1 1 420px', padding: 0, border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', textAlign: 'left' }}
      >
        <span style={{
          width: 8,
          height: 8,
          flex: '0 0 auto',
          borderRadius: '50%',
          background: enabled ? 'var(--pm-success)' : 'var(--pm-muted)',
        }} />
        <strong style={{ color: 'var(--pm-text)', fontSize: 'max(14px, 1.21875rem)', whiteSpace: 'nowrap' }}>{addon.manifest.name}</strong>
        <span style={{ color: 'var(--pm-muted)', fontSize: 'max(14px, 1.125rem)', whiteSpace: 'nowrap' }}>v{addon.manifest.version}</span>
        <AddonReleaseDate manifestUrl={addon.manifestUrl} />
        <span style={{ color: 'var(--pm-muted)', fontSize: 'max(14px, 1.125rem)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {addon.manifest.description}
        </span>
        <code style={{ color: 'var(--pm-muted)', fontSize: 'max(14px, 1.03125rem)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {addon.manifestUrl}
        </code>
        <span style={{ color: 'var(--pm-accent)', fontSize: 'max(14px, 1.125rem)', whiteSpace: 'nowrap' }}>{expanded ? 'Hide details' : 'View contract'}</span>
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
        {!reviewRequired && enabled && addon.status === 'ready' && (
          <a
            href={href(addonRoute(addon.manifestUrl))}
            aria-label={`Open the page of ${addon.manifest.name}`}
            style={{
              padding: '6px 10px',
              border: '1px solid var(--pm-border)',
              borderRadius: 6,
              background: 'var(--pm-subtle)',
              color: 'var(--pm-muted)',
              fontSize: 'max(14px, 1.125rem)',
              textDecoration: 'none',
            }}
          >
            Open page
          </a>
        )}
        {reviewRequired && onAcceptContract && <button disabled={busy} onClick={() => onAcceptContract(addon.manifestUrl)} style={{ padding: '6px 10px', border: '1px solid var(--pm-warning-border)', borderRadius: 6, background: 'var(--pm-warning-tint)', color: 'var(--pm-warning)', cursor: 'pointer', fontSize: 'max(14px, 1.125rem)' }}>Review and enable</button>}
        <button
          disabled
          style={{
            padding: '6px 10px',
            border: '1px solid var(--pm-success-border)',
            borderRadius: 6,
            background: 'var(--pm-success-tint)',
            color: 'var(--pm-success)',
            fontSize: 'max(14px, 1.125rem)',
          }}
        >
          Installed
        </button>
        <button
          type="button"
          onClick={() => onToggle(addon.manifestUrl)}
          disabled={!toggleAvailable}
          style={{
            padding: '6px 10px',
            border: '1px solid var(--pm-border-strong)',
            borderRadius: 6,
            background: 'var(--pm-accent-tint)',
            color: 'var(--pm-accent)',
            cursor: toggleAvailable ? 'pointer' : 'not-allowed',
            fontSize: 'max(14px, 1.125rem)',
            opacity: toggleAvailable ? 1 : 0.55,
          }}
        >
          {reviewRequired ? 'Awaiting review' : enabled ? 'Disable' : 'Enable'}
        </button>
        <button
          disabled={busy}
          onClick={() => onRemove(addon.manifestUrl)}
          style={{
            padding: '6px 10px',
            border: '1px solid var(--pm-danger-border)',
            borderRadius: 6,
            background: 'var(--pm-danger-tint)',
            color: 'var(--pm-danger)',
            cursor: 'pointer',
            fontSize: 'max(14px, 1.125rem)',
          }}
        >
          Remove
        </button>
      </div>
      </div>
      <div hidden={!expanded}>
      {searchTypes.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--pm-border)' }}>
          <label htmlFor={searchLimitInputId} style={{ color: 'var(--pm-muted)', fontSize: 'max(14px, 1.125rem)' }}>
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
            style={{ width: 72, padding: '6px 8px', border: '1px solid var(--pm-border)', borderRadius: 6, background: 'var(--pm-field)', color: 'var(--pm-text)', font: 'inherit', fontSize: 'max(14px, 1.125rem)' }}
          />
          <span style={{ color: 'var(--pm-muted)', fontSize: 'max(14px, 1.03125rem)' }}>Empty uses the default of 10.</span>
        </div>
      )}
      {searchLanguages.length > 1 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--pm-border)' }}>
          <label htmlFor={searchLanguageInputId} style={{ color: 'var(--pm-muted)', fontSize: 'max(14px, 1.125rem)' }}>Search language</label>
          <select
            id={searchLanguageInputId}
            value={selectedSearchLanguage}
            onChange={(event) => onSearchLanguageChange(addon.manifestUrl, event.target.value)}
            disabled={addon.status !== 'ready'}
            aria-label={`Search language for ${addon.manifest.name}`}
            style={{ minWidth: 132, padding: '6px 8px', border: '1px solid var(--pm-border)', borderRadius: 6, background: 'var(--pm-surface)', color: 'var(--pm-text)', font: 'inherit', fontSize: 'max(14px, 1.125rem)' }}
          >
            {searchLanguages.map((language) => (
              <option key={language} value={language}>{language === 'pt' ? 'Portuguese (pt)' : language === 'en' ? 'English (en)' : language}</option>
            ))}
          </select>
        </div>
      )}
      {enabled && !reviewRequired && addon.status === 'ready' && hasSettings && <AddonSettingsPanel addon={addon} onResourcesChanged={onResourcesChanged} />}
      {expanded && <AddonContractView manifest={addon.manifest} manifestUrl={addon.manifestUrl} stateDestination={stateDestination} />}
      </div>
      {addon.status === 'blocked' && <p role="status" style={{ margin: '12px 0 0', color: 'var(--pm-warning)', fontSize: 'max(14px, 1.125rem)' }}>Blocked until a required dependency becomes available{addon.blockReason ? `: ${addon.blockReason}` : '.'}</p>}
      {reviewRequired && <p role="status" style={{ margin: '12px 0 0', color: 'var(--pm-warning)', fontSize: 'max(14px, 1.125rem)' }}>The contract changed since the last acceptance. Review the JSON below before enabling.</p>}
    </div>
  );
}
