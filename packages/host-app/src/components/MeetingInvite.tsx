import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';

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

export function MeetingInvite({ route }: { route: string }) {
  const [invite, setInvite] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (route !== inviteRoute && !route.startsWith(`${inviteRoute}?`)) return;

    const url = readInvite(route);
    if (url) {
      setInvite(url);
      setHidden(false);
    }

    const destination = new URL(window.location.href);
    destination.hash = '/';
    window.history.replaceState(window.history.state, '', destination);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, [route]);

  if (!invite) return null;

  return (
    <aside className="host-meeting-invite" aria-label="Convite do encontro">
      {!hidden && (
        <button type="button" className="host-meeting-invite-preview" onClick={() => dialog.current?.showModal()}>
          <QRCodeSVG value={invite} size={80} level="M" marginSize={4} aria-hidden="true" />
          Ampliar QR do encontro
        </button>
      )}
      <button type="button" onClick={() => setHidden(!hidden)}>
        {hidden ? 'Mostrar QR do encontro' : 'Ocultar QR'}
      </button>

      <dialog ref={dialog} className="host-meeting-invite-dialog" aria-labelledby="host-meeting-invite-title"
        onKeyDown={(event) => event.stopPropagation()}>
        <header>
          <h2 id="host-meeting-invite-title">Convite do encontro</h2>
          <button type="button" autoFocus onClick={() => dialog.current?.close()}>Voltar ao canto</button>
        </header>
        <div className="host-meeting-invite-code">
          <QRCodeSVG value={invite} size={512} level="M" marginSize={4} aria-hidden="true" />
          <a href={invite} target="_blank" rel="noreferrer">Abrir link do convite</a>
        </div>
      </dialog>
    </aside>
  );
}
