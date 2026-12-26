import type { AddonInstance } from "@addons-poc/protocol";
import { useEffect, useRef, useState } from "react";
import { brandEyesAt, type BrandAudioConfig, type BrandEyes } from "../brand-audio";
import { Link, ROUTES } from "../router";
import { GuitarTuner } from "./GuitarTuner";
import type { FeaturedMeeting } from "../repertorio-integration";

const BRAND_EYE_IMAGES = {
  od: { light: "/logos/peek-olhos-light.svg", dark: "/logos/peek-olhos-dark.svg" },
  oe: { light: "/logos/peek-olhos-esquerda.svg", dark: "/logos/peek-olhos-esquerda-dark.svg" },
  of: { light: "/logos/peek-olhos-fechados.svg", dark: "/logos/peek-olhos-fechados-dark.svg" },
};
interface HeaderProps {
  addons: AddonInstance[];
  searchValue: string;
  searchDisabled?: boolean;
  searching?: boolean;
  activePage?: 'home' | 'favorites' | 'settings' | 'meeting';
  searchLabel?: string;
  brandAudio?: BrandAudioConfig | null;
  meetingOffline?: boolean;
  featuredMeeting?: FeaturedMeeting | null;
  onSearchValueChange: (value: string) => void;
  onSearch: (value: string) => void;
  onClearSearch: () => void;
  onBrandNavigate: () => void;
  onSettingsNavigate?: () => void;
}

export function Header({
  addons,
  searchValue,
  searchDisabled = false,
  searching = false,
  activePage,
  searchLabel = "Buscar música ou artista",
  brandAudio,
  meetingOffline,
  featuredMeeting,
  onSearchValueChange,
  onSearch,
  onClearSearch,
  onBrandNavigate,
  onSettingsNavigate,
}: HeaderProps) {
  const brandAudioRef = useRef<HTMLAudioElement>(null);
  const [loadedTrack, setLoadedTrack] = useState<{ audio: Blob; url: string }>();
  const [brandEyes, setBrandEyes] = useState<BrandEyes | null>(null);
  const track = brandAudio?.audio;
  const trackUrl = loadedTrack && loadedTrack.audio === track ? loadedTrack.url : undefined;
  const animatingBrandEyes = Boolean(trackUrl) && brandEyes !== null;
  const errorCount = addons.filter((addon) => addon.status === "error").length;

  useEffect(() => {
    setBrandEyes(null);
    if (!track) {
      setLoadedTrack(undefined);
      return;
    }
    const url = URL.createObjectURL(track);
    setLoadedTrack({ audio: track, url });
    return () => URL.revokeObjectURL(url);
  }, [track]);

  useEffect(() => {
    const audio = brandAudioRef.current;
    if (!animatingBrandEyes || !audio || !brandAudio) return;

    let previousEyes: BrandEyes | undefined;
    const syncBrandEyes = () => {
      const eyes = brandEyesAt(brandAudio.cues, audio.currentTime);
      if (eyes !== previousEyes) {
        previousEyes = eyes;
        setBrandEyes(eyes);
      }
      frame = requestAnimationFrame(syncBrandEyes);
    };

    let frame = requestAnimationFrame(syncBrandEyes);
    return () => cancelAnimationFrame(frame);
  }, [animatingBrandEyes, brandAudio]);

  return (
    <header className="host-site-header" lang="pt-BR">
      <div className="host-header-inner">
        <a
          className="host-brand"
          href={ROUTES.home}
          aria-label="PeekMosaic, início"
          onClick={(event) => {
            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            const audio = brandAudioRef.current;
            if (audio && brandAudio) {
              audio.currentTime = 0;
              if (!audio.paused) setBrandEyes(brandEyesAt(brandAudio.cues, 0));
              void audio.play().catch(() => {});
            }
            onBrandNavigate();
          }}
        >
          {Object.entries(BRAND_EYE_IMAGES).map(([eyes, images]) => (
            <picture key={eyes} hidden={(animatingBrandEyes ? brandEyes : "od") !== eyes}>
              <source srcSet={images.dark} media="(prefers-color-scheme: dark)" />
              <img src={images.light} alt="" width="80" height="35" />
            </picture>
          ))}
          <span>PeekMosaic</span>
        </a>

        <form
          className="host-header-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch(searchValue);
          }}
        >
          <label htmlFor="global-addon-search" className="host-visually-hidden">
            {searchLabel}
          </label>
          <div className="host-header-search-field">
            <input
              id="global-addon-search"
              name="global-addon-search"
              className="host-header-search-input"
              type="search"
              autoComplete="on"
              value={searchValue}
              onChange={(event) => {
                const value = event.target.value;
                onSearchValueChange(value);
                if (!value) onClearSearch();
              }}
              placeholder={searchLabel}
              aria-keyshortcuts="Enter Escape"
              disabled={searchDisabled}
            />
            <button
              type="submit"
              className="host-header-search-submit"
              aria-label="Buscar"
              title="Buscar"
              disabled={searchDisabled}
              data-searching={searching || undefined}
            >
              {searching ? "Buscando…" : "Buscar"}
            </button>
          </div>
        </form>

        <div className="host-header-actions">
          <nav aria-label="Navegação principal" className="host-header-nav">
            {featuredMeeting ? <Link className="host-header-link host-header-featured" to={ROUTES.meeting} aria-current={activePage === 'meeting' ? 'page' : undefined}
              aria-label={`Ranking do encontro: ${featuredMeeting.name}`} title={meetingOffline ? 'Desconectado do encontro' : 'Conectado a ' + featuredMeeting.name}>
              <span className="host-connection-dot" data-connected={!meetingOffline} aria-hidden="true" />
              {meetingOffline ? 'Desconectado' : <span className="host-featured-name">{featuredMeeting.name}</span>}
            </Link> : <Link className="host-header-link" to={ROUTES.settings} title="Configurar conexão com o Repertório">
              <span className="host-connection-dot" aria-hidden="true" />
              {meetingOffline ? 'Desconectado' : 'Sem encontro'}
            </Link>}
            <Link to={ROUTES.home} className="host-header-link" aria-current={activePage === 'home' ? 'page' : undefined}>Início</Link>
            <GuitarTuner />
            <Link to={ROUTES.favorites} className="host-header-link" aria-current={activePage === 'favorites' ? 'page' : undefined}>
              <span aria-hidden="true">☆</span> Favoritas
            </Link>
            <Link to={ROUTES.settings} onNavigate={onSettingsNavigate} className="host-header-link" aria-current={activePage === 'settings' ? 'page' : undefined}>
              Configurações{errorCount > 0 && <span className="host-addon-status-error" aria-label={`${errorCount} complementos com erro`}>({errorCount})</span>}
            </Link>
          </nav>
        </div>
      </div>
      {trackUrl && brandAudio && <audio
        key={trackUrl}
        ref={brandAudioRef}
        src={trackUrl}
        preload="auto"
        hidden
        onPlaying={(event) => setBrandEyes(brandEyesAt(brandAudio.cues, event.currentTarget.currentTime))}
        onPause={() => setBrandEyes(null)}
        onEnded={() => setBrandEyes(null)}
        onError={() => setBrandEyes(null)}
      />}
      <div id="host-reading-status" />
    </header>
  );
}
