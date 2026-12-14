import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { localRepertorioOrigin } from '../repertorio-integration';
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

export function useMeetingInvite(route: string) {
  const [invite, setInvite] = useState<{ url: string; openMeeting: boolean } | null>(null);

  useEffect(() => {
    if (route !== inviteRoute && !route.startsWith(`${inviteRoute}?`)) return;

    const url = readInvite(route);
    const params = new URLSearchParams(route.slice(inviteRoute.length + 1));
    const openMeeting = Boolean(url && params.get('abrir') === '1'
      && new URL(url).origin === localRepertorioOrigin());
    if (url) setInvite({ url, openMeeting });

    const destination = new URL(window.location.href);
    destination.hash = openMeeting ? ROUTES.meeting : ROUTES.home;
    window.history.replaceState(window.history.state, '', destination);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, [route]);

  return invite;
}

export interface MeetingQrLink {
  url: string;
  label: string;
}

export function MeetingInvite({ link, inline = false }: { link: MeetingQrLink; inline?: boolean }) {
  return (
    <aside className={`host-meeting-invite${inline ? ' host-meeting-invite-inline' : ''}`} aria-label={link.label}>
      <a className="host-meeting-invite-preview" href={link.url} target="_blank" rel="noreferrer" aria-label={link.label}>
        <QRCodeSVG value={link.url} size={128} level="M" marginSize={4} aria-hidden="true" />
      </a>
    </aside>
  );
}
