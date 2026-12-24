export const clockPrefix = 'peekmosaic:changed:';

export function markChange(key: string) {
  try {
    localStorage.setItem(clockPrefix + key, String(Date.now()));
    window.dispatchEvent(new Event('peekmosaic:backup-change'));
  } catch { /* The next scan can still compare existing data. */ }
}

export function watchStorageChanges() {
  function changed(event: Event) {
    const key = (event as CustomEvent).detail;
    if (typeof key === 'string' && (key.startsWith('addons:state:chords-editor:draft:')
      || key.startsWith('addons:state:chords-viewer:song:') || key === 'addons:state:chords-viewer:settings' || key === 'addons:state:chord-catalog:search-order:v1')) {
      markChange(key);
    }
  }
  window.addEventListener('addons:state-change', changed);
  return () => window.removeEventListener('addons:state-change', changed);
}
