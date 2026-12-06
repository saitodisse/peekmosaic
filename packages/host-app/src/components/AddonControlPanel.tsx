import { useState } from 'react';
import type { AddonInstance } from '@addons-poc/protocol';
import { readingSections } from '../tab-view';
import { AddonArchiveInput } from './AddonArchiveInput';
import type { AddonTabController } from './useAddonTab';

const MAX_TEXT_FILE_BYTES = 64 * 1024;
const MAX_ARCHIVE_FILE_BYTES = 128 * 1024 * 1024 + 1024;

interface AddonControlPanelProps {
  addon: AddonInstance;
  controller: AddonTabController;
  /** Shown above the controls, so the panel reads on its own page. */
  title?: string;
  /** Hides the controls that choose the content, for a page that already has it. */
  reading?: boolean;
  compact?: boolean;
  onToggleExpanded?: () => void;
}

/**
 * Controls of an add-on, rendered from its declaration.
 *
 * The host decides how each control looks through the declared kind — slider,
 * toggle, colour, or text — and groups them by the declared heading. The panel
 * is what both the add-on page and the rendered result page show beside the
 * response.
 */
export function AddonControlPanel({ addon, controller, title, reading, compact = false, onToggleExpanded }: AddonControlPanelProps) {
  const [fileErrors, setFileErrors] = useState<Record<string, string>>({});
  const tab = addon.ui;
  if (!tab) return null;

  const { values, setValue, runningAction, progress, run, sections } = controller;
  // The result page already holds the content, so the source controls stay out.
  const readingControls = reading ? readingSections(sections) : sections;
  const visibleSections = compact ? [] : readingControls;
  const fileActions = new Set(tab.fields?.map((field) => field.fileAction));

  return (
    <aside className={`host-tab-panel${compact ? ' is-compact' : ''}`} aria-label={title ?? `Controls for ${tab.title}`}>
      {onToggleExpanded && <button
        type="button"
        className="host-tab-panel-disclosure"
        aria-expanded={!compact}
        onClick={onToggleExpanded}
        title={compact ? 'Expand settings' : 'Collapse settings'}
      >
        <span aria-hidden="true">{compact ? '⚙' : '−'}</span> Settings
      </button>}
      {visibleSections.map((section, index) => (
        <div className="host-tab-panel-group" key={`${section.title ?? 'controls'}-${index}`}>
          {!compact && section.title && <h4 className="host-tab-panel-heading">{section.title}</h4>}

          {section.fields.map((field) => {
            const value = values[field.id] ?? '';

            if (field.type === 'range') {
              const min = field.min ?? 0;
              const max = field.max ?? 100;
              const step = field.step ?? 1;
              const shown = value === '' ? String(min) : value;
              return (
                <label key={field.id} className="host-tab-panel-field">
                  <span className="host-tab-field-row">
                    <span>{field.label}</span>
                    <output className="host-tab-field-value">{shown}</output>
                  </span>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={shown}
                    onChange={(event) => setValue(field.id, event.target.value)}
                    className="host-tab-range"
                  />
                </label>
              );
            }

            if (field.type === 'toggle') {
              return (
                <label key={field.id} className="host-tab-panel-toggle">
                  <input
                    type="checkbox"
                    checked={value === 'true'}
                    onChange={(event) => setValue(field.id, event.target.checked ? 'true' : 'false')}
                  />
                  <span>{field.label}</span>
                </label>
              );
            }

            if (field.type === 'color') {
              return (
                <label key={field.id} className="host-tab-panel-field">
                  <span className="host-tab-field-row">
                    <span>{field.label}</span>
                    <code className="host-tab-field-value">{value === 'system' ? 'System' : value || 'default'}</code>
                  </span>
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/iu.test(value) ? value : value === 'system' ? '#2a9d8f' : '#000000'}
                    onChange={(event) => setValue(field.id, event.target.value)}
                    className="host-tab-color"
                  />
                </label>
              );
            }

            if (field.type === 'file' && field.fileAction) {
              return <AddonArchiveInput key={field.id} field={field} controller={controller} />;
            }

            if (field.type === 'file') {
              return (
                <label key={field.id} className="host-tab-panel-field">
                  {field.label}
                  <input
                    type="file"
                    accept={field.accept}
                    onChange={async (event) => {
                      const input = event.currentTarget;
                      const file = input.files?.[0];
                      if (!file) return;
                      try {
                        const binary = field.accept?.split(',').includes('application/octet-stream') ?? false;
                        if (file.size > (binary ? MAX_ARCHIVE_FILE_BYTES : MAX_TEXT_FILE_BYTES)) throw new Error(binary ? 'Selected archive exceeds 128 MiB.' : 'Selected file exceeds 64 KiB.');
                        setValue(field.id, binary ? URL.createObjectURL(file) : await file.text());
                        setFileErrors((current) => ({ ...current, [field.id]: '' }));
                      } catch (error) {
                        setValue(field.id, '');
                        setFileErrors((current) => ({ ...current, [field.id]: (error as Error).message || 'Could not read the file.' }));
                      } finally { input.value = ''; }
                    }}
                    className="host-tab-control"
                  />
                  {fileErrors[field.id] && <span role="alert" className="host-tab-field-help">{fileErrors[field.id]}</span>}
                  {value && <span role="status" className="host-tab-field-help">File selected for this action; it is cleared afterward.</span>}
                </label>
              );
            }

            return (
              <label key={field.id} className="host-tab-panel-field">
                {field.label}
                {field.type === 'textarea' ? (
                  <textarea
                    value={value}
                    onChange={(event) => setValue(field.id, event.target.value)}
                    placeholder={field.placeholder}
                    rows={4}
                    className="host-tab-control"
                  />
                ) : (
                  <input
                    type={field.sensitive ? 'password' : field.type ?? 'text'}
                    autoComplete={field.sensitive ? 'new-password' : undefined}
                    value={value}
                    onChange={(event) => setValue(field.id, event.target.value)}
                    placeholder={field.placeholder}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && tab.actions?.length === 1) void run(tab.actions[0].id);
                    }}
                    className="host-tab-control"
                  />
                )}
              </label>
            );
          })}

          {section.actions.some((action) => !fileActions.has(action.id)) && (
            <div className="host-tab-panel-actions">
              {section.actions.filter((action) => !fileActions.has(action.id)).map((action) => (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => void run(action.id)}
                  disabled={runningAction !== null}
                  className={`host-tab-panel-button${action.variant === 'danger' ? ' is-danger' : action.variant === 'secondary' ? ' is-secondary' : ''}`}
                >
                  {runningAction === action.id ? 'Running…' : action.label}
                </button>
              ))}
            </div>
          )}
          {progress && section.actions.some(({ id }) => id === progress.actionId) && (
            <label className="host-tab-panel-field">
              <span>{progress.label}</span>
              <progress max={1} value={progress.value} style={{ width: '100%' }} />
            </label>
          )}
        </div>
      ))}
    </aside>
  );
}
