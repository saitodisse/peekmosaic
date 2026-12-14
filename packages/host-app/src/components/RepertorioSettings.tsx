import { useEffect, useState, type FormEvent } from 'react';
import { REPERTORIO_ORIGIN_KEY, localRepertorioOrigin, saveRepertorioOrigin } from '../repertorio-integration';
import type { FeaturedMeeting } from '../repertorio-integration';

export function RepertorioSettings({
  origin,
  status,
  featuredMeeting,
  showMeetingQr,
  onShowMeetingQrChange,
  onSaved,
  onClear,
}: {
  origin: string;
  status: 'idle' | 'connected' | 'unavailable';
  featuredMeeting: FeaturedMeeting | null;
  showMeetingQr: boolean;
  onShowMeetingQrChange: (enabled: boolean) => void;
  onSaved: (origin: string) => void;
  onClear: () => void;
}) {
  const [value, setValue] = useState(origin);
  const [error, setError] = useState('');
  const localOrigin = localRepertorioOrigin();

  useEffect(() => setValue(origin), [origin]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      onSaved(saveRepertorioOrigin(value));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível salvar o endereço.');
    }
  }

  function clear() {
    window.localStorage.removeItem(REPERTORIO_ORIGIN_KEY);
    setValue('');
    setError('');
    onClear();
  }

  return (
    <section className="host-repertorio-settings" aria-labelledby="host-repertorio-settings-title">
      <div>
        <h2 id="host-repertorio-settings-title">Ranking do encontro</h2>
        <p>Conecte sua instância do Repertório do Encontro para mostrar o ranking compartilhado no cabeçalho.</p>
      </div>
      <label>
        <input type="checkbox" checked={showMeetingQr} onChange={(event) => onShowMeetingQrChange(event.currentTarget.checked)} />
        {' '}Exibir sempre o QR Code do encontro
      </label>
      {localOrigin ? <p>Instância local em <a href={localOrigin}>{localOrigin}</a>.</p> : <form onSubmit={save}>
        <label className="host-repertorio-field">
          <span>Endereço da instância</span>
          <input type="url" required value={value} placeholder="https://meu-repertorio.vercel.app"
            onChange={(event) => setValue(event.currentTarget.value)} />
        </label>
        <div className="host-repertorio-actions">
          <button type="submit">Salvar instância</button>
          {origin && <button type="button" className="host-repertorio-clear" onClick={clear}>Desconectar</button>}
        </div>
      </form>}
      {error && <p role="alert" className="host-repertorio-error">{error}</p>}
      <p className="host-repertorio-status" role="status">
        {status === 'connected' ? 'Conectado. O encontro em destaque é atualizado automaticamente.'
          : status === 'unavailable' ? 'Não foi possível consultar a instância. O PeekMosaic continua funcionando.'
            : origin ? 'Consultando a instância…' : 'Nenhuma instância conectada.'}
      </p>
      {featuredMeeting && <div className="host-repertorio-preview">
        <div>
          <strong>{featuredMeeting.name}</strong>
          <span>{featuredMeeting.items.length > 0 ? 'Ranking disponível' : 'Nenhuma música votada ainda'}</span>
        </div>
        <a href={featuredMeeting.rankingUrl} target="_blank" rel="noreferrer">Abrir ranking completo ↗</a>
      </div>}
      <small>A leitura é pública e não usa token ou segredo neste navegador.</small>
    </section>
  );
}
