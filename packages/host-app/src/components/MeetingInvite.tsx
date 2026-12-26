import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { INVITE_KEY, readRepertorioOrigin } from '../repertorio-integration';
import { ROUTES } from '../router';

const inviteRoute = '/convite';

function readInvite(route: string): string | null {
  const params = new URLSearchParams(route.slice(inviteRoute.length + 1));
  const value = params.get('url');
  if (!value || value.length > 1024) return null;

  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
      || !/^\/e\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname) || url.search || url.hash) return null;
    return url.href;
  } catch {
    return null;
  }
}

function savedInvite() {
  try {
    const route = localStorage.getItem(INVITE_KEY);
    const url = route && readInvite(route);
    if (url && new URL(url).origin === readRepertorioOrigin()) {
      return { url, openMeeting: new URLSearchParams(route.slice(inviteRoute.length + 1)).get('abrir') === '1' };
    }
  } catch { /* Local storage may be unavailable. */ }
  return null;
}

export function useMeetingInvite(route: string) {
  const [invite, setInvite] = useState<{ url: string; openMeeting: boolean } | null>(savedInvite);

  useEffect(() => {
    if (route !== inviteRoute && !route.startsWith(`${inviteRoute}?`)) return;

    const url = readInvite(route);
    const params = new URLSearchParams(route.slice(inviteRoute.length + 1));
    const openMeeting = Boolean(url && params.get('abrir') === '1'
      && new URL(url).origin === readRepertorioOrigin());
    if (url) {
      setInvite({ url, openMeeting });
      if (new URL(url).origin === readRepertorioOrigin()) {
        const query = new URLSearchParams({ url, abrir: openMeeting ? '1' : '0' });
        try { localStorage.setItem(INVITE_KEY, inviteRoute + '?' + query); } catch { /* Session only. */ }
      }
    }

    const destination = new URL(window.location.href);
    destination.hash = openMeeting ? ROUTES.meeting : ROUTES.home;
    window.history.replaceState(window.history.state, '', destination);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, [route]);

  const clearInvite = useCallback(() => {
    setInvite(null);
    try { localStorage.removeItem(INVITE_KEY); } catch { /* Session only. */ }
  }, []);
  return [invite, clearInvite] as const;
}

export interface MeetingQrLink {
  url: string;
  label: string;
  expandable?: boolean;
}

const minimizedKey = 'peekmosaic:meeting-qr-minimized';

export function MeetingInvite({ link, inline = false }: {
  link: MeetingQrLink;
  inline?: boolean;
}) {
  const [minimized, setMinimized] = useState(() => {
    try { return localStorage.getItem(minimizedKey) === '1'; } catch { return false; }
  });
  function toggle() {
    setMinimized(!minimized);
    try { localStorage.setItem(minimizedKey, minimized ? '0' : '1'); } catch { /* Keep the current view usable. */ }
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const qr = <QRCodeSVG value={link.url} size={128} level="M" marginSize={4} aria-hidden="true" />;
  return (
    <aside className={`host-meeting-invite${inline && !minimized ? ' host-meeting-invite-inline' : ''}`} aria-label={link.label}
      data-minimized={minimized || undefined}>
      <button type="button" className="host-meeting-qr-toggle" aria-expanded={!minimized}
        aria-label={minimized ? 'Restaurar QR Code' : 'Minimizar QR Code'} onClick={toggle}>
        {minimized ? 'QR' : '− Minimizar'}
      </button>
      {!minimized && (link.expandable ? (
        <>
          <button type="button" className="host-meeting-invite-preview" aria-label="Ampliar QR Code do convite"
            onClick={() => dialog.current?.showModal()}>
            {qr}
          </button>
          <dialog ref={dialog} className="host-invite-fullscreen" aria-label={link.label}>
            <button type="button" aria-label="Fechar QR Code" onClick={() => dialog.current?.close()}>
              {qr}
            </button>
          </dialog>
        </>
      ) : (
        <a className="host-meeting-invite-preview" href={link.url} target="_blank" rel="noreferrer" aria-label={link.label}>
          {qr}
        </a>
      ))}
    </aside>
  );
}
