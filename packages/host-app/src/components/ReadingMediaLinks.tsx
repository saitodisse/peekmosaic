import { useId, useState } from 'react';

interface MediaLink {
  label: string;
  url: string;
}

function videoId(url: URL): string | null {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  let id: string | null = null;
  if (url.hostname === 'youtu.be') {
    id = url.pathname.slice(1);
  } else if (url.hostname === 'www.youtube.com' || url.hostname === 'youtube.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else id = /^\/(?:embed|shorts)\/([\w-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

function MediaIcon({ kind }: { kind: 'video' | 'music' | 'external' | 'close' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      {kind === 'video' && <><rect x="2" y="5" width="20" height="14" rx="4" /><path d="m10 9 5 3-5 3z" fill="currentColor" /></>}
      {kind === 'music' && <><circle cx="12" cy="12" r="9.5" /><path d="M11 15V8l5-1v6M11 15a1.5 1.5 0 1 1-1.5-1.5H11m5-.5a1.5 1.5 0 1 1-1.5-1.5H16" /></>}
      {kind === 'external' && <path d="M14 4h6v6m0-6-9 9m7 0v6H5V6h6" />}
      {kind === 'close' && <path d="m6 6 12 12M18 6 6 18" />}
    </svg>
  );
}

export function ReadingMediaLinks({ links, title }: { links: MediaLink[]; title: string }) {
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const groupId = useId();

  return (
    <div className="host-reading-media-links">
      {links.map((link, index) => {
        const url = new URL(link.url);
        const id = videoId(url);
        const active = activeUrl === link.url;
        const playerId = `${groupId}-${index}`;
        const kind = url.hostname === 'music.youtube.com' ? 'music'
          : id || ['youtube.com', 'www.youtube.com', 'youtu.be'].includes(url.hostname) ? 'video' : 'external';
        const videoLabel = link.label === 'YouTube' ? 'vídeo' : link.label === 'Aula no YouTube' ? 'aula' : link.label;
        return (
          <div key={link.url} className="host-reading-media-item">
            {id && (
              <button type="button" className="host-reading-media-button is-play" aria-expanded={active}
                aria-controls={playerId} onClick={() => setActiveUrl(active ? null : link.url)}>
                <MediaIcon kind={active ? 'close' : 'video'} />
                {active ? `Fechar ${videoLabel}` : `Assistir aqui · ${videoLabel}`}
              </button>
            )}
            {id && <div id={playerId} hidden={!active}>
              {active && <iframe
                title={`${link.label} · ${title}`}
                src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1`}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />}
            </div>}
            <a className="host-reading-media-button" href={link.url} target="_blank" rel="noopener noreferrer">
              <MediaIcon kind={kind} />
              <span>{link.label === 'YouTube' ? id ? 'Abrir no YouTube' : 'Buscar no YouTube' : link.label}</span>
              <span className="host-reading-media-outbound"><MediaIcon kind="external" /></span>
            </a>
          </div>
        );
      })}
    </div>
  );
}
