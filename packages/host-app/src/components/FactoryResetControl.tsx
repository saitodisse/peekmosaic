import { useEffect, useRef, useState } from 'react';

interface FactoryResetControlProps {
  disabled?: boolean;
  onReset: () => void | Promise<void>;
}

export function FactoryResetControl({ disabled = false, onReset }: FactoryResetControlProps) {
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const confirmationRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    confirmationRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !resetting) {
        setOpen(false);
        setConfirmed(false);
        setError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, resetting]);

  const close = () => {
    if (resetting) return;
    setOpen(false);
    setConfirmed(false);
    setError(null);
  };

  const reset = async () => {
    if (!confirmed || resetting) return;
    setResetting(true);
    setError(null);
    try {
      await onReset();
      setOpen(false);
      setConfirmed(false);
      setCompleted(true);
    } catch (resetError) {
      setError((resetError as Error).message || 'Could not complete the factory reset.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <section aria-label="Factory reset" style={{ marginTop: 8, padding: 16, border: '1px solid var(--pm-danger-border)', borderRadius: 10, background: 'var(--pm-danger-tint)' }}>
      <h2 style={{ margin: '0 0 6px', color: 'var(--pm-danger)', fontSize: 'calc(max(14px, 1.3125rem) * var(--pm-settings-scale, 1))' }}>Factory reset</h2>
      <p style={{ margin: '0 0 12px', color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))', lineHeight: 1.5 }}>
        Removes installed add-ons and all local data for this site, including IndexedDB, browser storage, and offline caches.
      </p>
      <button
        type="button"
        onClick={() => {
          setCompleted(false);
          setError(null);
          setOpen(true);
        }}
        disabled={disabled || resetting}
        style={{ padding: '9px 12px', border: '1px solid var(--pm-danger-border)', borderRadius: 7, background: 'var(--pm-danger-tint)', color: 'var(--pm-danger)', cursor: disabled || resetting ? 'not-allowed' : 'pointer', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))', fontWeight: 700, opacity: disabled || resetting ? 0.55 : 1 }}
      >
        Factory reset
      </button>
      {completed && <p role="status" style={{ margin: '10px 0 0', color: 'var(--pm-success)', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))' }}>Local site data cleared. Offline support will be prepared again the next time the app loads.</p>}
      {error && <p role="alert" style={{ margin: '10px 0 0', color: 'var(--pm-danger)', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))' }}>{error}</p>}

      {open && (
        <div role="dialog" aria-modal="true" aria-labelledby="factory-reset-title" aria-describedby="factory-reset-description" style={{ position: 'fixed', inset: 0, zIndex: 20, display: 'grid', placeItems: 'center', padding: 20, background: 'var(--pm-overlay)' }}>
          <div style={{ width: 'min(100%, 520px)', padding: 20, border: '1px solid var(--pm-danger-border)', borderRadius: 12, background: 'var(--pm-surface)', boxShadow: '0 20px 60px var(--pm-field)' }}>
            <h2 id="factory-reset-title" style={{ margin: '0 0 8px', color: 'var(--pm-text)', fontSize: 'calc(max(14px, 1.875rem) * var(--pm-settings-scale, 1))' }}>Confirm factory reset</h2>
            <p id="factory-reset-description" style={{ margin: '0 0 16px', color: 'var(--pm-muted)', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))', lineHeight: 1.55 }}>
              This action removes installed add-ons and all data saved by this site, including localStorage, sessionStorage, every IndexedDB database, and offline caches. Add-ons can be installed again from their URLs afterward.
            </p>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, color: 'var(--pm-text)', fontSize: 'calc(max(14px, 1.21875rem) * var(--pm-settings-scale, 1))', lineHeight: 1.45 }}>
              <input
                ref={confirmationRef}
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                disabled={resetting}
                style={{ marginTop: 2, accentColor: 'var(--pm-danger-fill)' }}
              />
              <span>I understand that all local data for this site and all installed add-ons will be removed.</span>
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20, flexWrap: 'wrap' }}>
              <button type="button" onClick={close} disabled={resetting} style={{ padding: '9px 12px', border: '1px solid var(--pm-border)', borderRadius: 7, background: 'var(--pm-subtle)', color: 'var(--pm-muted)', cursor: resetting ? 'not-allowed' : 'pointer', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))' }}>Cancel</button>
              <button type="button" onClick={() => void reset()} disabled={!confirmed || resetting} style={{ padding: '9px 12px', border: 'none', borderRadius: 7, background: confirmed && !resetting ? 'var(--pm-danger-fill)' : 'var(--pm-danger-tint)', color: confirmed && !resetting ? 'var(--pm-danger-text)' : 'var(--pm-danger)', cursor: !confirmed || resetting ? 'not-allowed' : 'pointer', fontSize: 'calc(max(14px, 1.125rem) * var(--pm-settings-scale, 1))', fontWeight: 700 }}>{resetting ? 'Resetting…' : 'Confirm reset'}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
