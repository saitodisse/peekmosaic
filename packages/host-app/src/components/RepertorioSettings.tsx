import { useEffect, useState, type FormEvent } from 'react';
import { disconnectRepertorio, localRepertorioOrigin, readRepertorioToken, saveRepertorioOrigin } from '../repertorio-integration';
import type { FeaturedMeeting } from '../repertorio-integration';

export function RepertorioSettings({
  origin,
  status,
  backupStatus,
  featuredMeeting,
  showMeetingQr,
  onShowMeetingQrChange,
  onSaved,
  onClear,
}: {
  origin: string;
  backupStatus: string;
  status: 'idle' | 'connected' | 'unavailable';
  featuredMeeting: FeaturedMeeting | null;
  showMeetingQr: boolean;
  onShowMeetingQrChange: (enabled: boolean) => void;
  onSaved: (origin: string) => void;
  onClear: () => void;
}) {
  const [value, setValue] = useState(origin);
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof import('../backup-import').prepareImport>>>();
  const [result, setResult] = useState('');
  async function inspect(file: File) {
    setBusy(true);
    setError('');
    setResult('');
    setPreview(undefined);
    try {
      const { prepareImport } = await import('../backup-import');
      setPreview(await prepareImport(file));
    } catch {
      setError('Não foi possível ler o backup. Confira o arquivo e o limite de 256 MB descompactado.');
    } finally {
      setBusy(false);
    }
  }
  async function restore() {
    if (!preview) return;
    setBusy(true);
    setError('');
    try {
      const saved = await preview.apply();
      setResult(`Registros restaurados neste dispositivo: ${saved}. Recarregue a página para atualizar as preferências em uso.`);
    } catch {
      setError('Restauração interrompida. Parte dos dados pode ter sido salva. Confira o espaço livre e tente novamente.');
    } finally {
      setPreview(undefined);
      setBusy(false);
    }
  }
  const [remote, setRemote] = useState(false);
  const [busy, setBusy] = useState(false);
  async function download(format: 'json' | 'zip') {
    setBusy(true);
    setError('');
    try {
      const { downloadBackup } = await import('../backup-download');
      await downloadBackup(remote ? origin : '', format);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível baixar o backup.');
    } finally {
      setBusy(false);
    }
  }
  const localOrigin = localRepertorioOrigin();

  useEffect(() => {
    setValue(origin);
    setToken(readRepertorioToken(origin));
  }, [origin]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    try {
      onSaved(saveRepertorioOrigin(localOrigin ?? value, token.trim()));
      setToken(token.trim());
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível salvar o endereço.');
    }
  }

  function clear() {
    disconnectRepertorio();
    setRemote(false);
    setToken('');
    setValue('');
    setError('');
    onClear();
  }

  return (
    <section className="host-repertorio-settings" aria-labelledby="host-repertorio-settings-title">
      <div>
        <h2 id="host-repertorio-settings-title">Ranking e backup do encontro</h2>
        <p>Conecte uma instância de confiança. Quem tiver o token poderá ler e alterar as cifras editadas, os favoritos de cada versão, o áudio do logo e as preferências sincronizadas.</p>
      </div>
      <label>
        <input type="checkbox" checked={showMeetingQr} onChange={(event) => onShowMeetingQrChange(event.currentTarget.checked)} />
        {' '}Exibir sempre o QR Code do encontro
      </label>
      <form onSubmit={save}>
        {localOrigin ? <p>Instância local em <a href={localOrigin}>{localOrigin}</a>.</p> :
        <label className="host-repertorio-field">
          <span>Endereço da instância</span>
          <input type="url" required value={value} placeholder="https://meu-repertorio.vercel.app"
            onChange={(event) => {
              const next = event.currentTarget.value;
              setValue(next);
              setToken(next === origin ? readRepertorioToken(origin) : '');
            }} />
        </label>}
        <label className="host-repertorio-field">
          <span>Token da instância</span>
          <input required type="password" autoComplete="off" value={token}
            onChange={(event) => setToken(event.currentTarget.value)} />
        </label>
        <div className="host-repertorio-actions">
          <button type="submit">Conectar e sincronizar</button>
          {origin && <button type="button" className="host-repertorio-clear" onClick={clear}>Desconectar</button>}
        </div>
      </form>
      <h3>Baixar backup</h3>
      <p>O arquivo contém dados pessoais e não tem senha. Guarde-o em local seguro.</p>
      <label>Origem do backup{' '}
        <select disabled={busy} value={remote ? 'server' : 'local'} onChange={event => setRemote(event.target.value === 'server')}>
          <option value="local">Este dispositivo</option>
          <option value="server" disabled={!origin}>Servidor</option>
        </select>
      </label>
      <div className="host-repertorio-actions">
        <button type="button" disabled={busy} onClick={() => download('zip')}>Baixar ZIP</button>
        <button type="button" disabled={busy} onClick={() => download('json')}>Baixar JSON</button>
      </div>
      <h3>Restaurar backup</h3>
      <p>Adiciona dados ausentes e atualiza cifras apenas se a edição do arquivo for mais recente. Não aplica exclusões. Se houver conexão, os dados serão sincronizados com o servidor.</p>
      <label className="host-repertorio-field">Selecionar ZIP ou JSON
        <input type="file" accept=".zip,.json" disabled={busy} onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void inspect(file);
        }} />
      </label>
      {preview && <div>
        <p style={{ overflowWrap: 'anywhere' }}>{preview.name} · {preview.count ? `Registros para restaurar: ${preview.count}` : 'Nenhum dado novo para restaurar.'}</p>
        <div className="host-repertorio-actions">
          {preview.count > 0 && <button disabled={busy} type="button" onClick={restore}>Confirmar restauração</button>}
          <button disabled={busy} type="button" onClick={() => setPreview(undefined)}>Cancelar</button>
        </div>
      </div>}
      {busy && <p role="status">Processando backup…</p>}
      {result && <p role="status">{result}</p>}
      {error && <p role="alert" className="host-repertorio-error">{error}</p>}
      <p className="host-repertorio-status" role="status">
        {status === 'connected' ? 'Conectado. O encontro em destaque é atualizado automaticamente.'
          : status === 'unavailable' ? 'Confira o token e o endereço da instância. O PeekMosaic continua funcionando.'
            : origin ? 'Informe o token para conectar este navegador.' : 'Nenhuma instância conectada.'}
      </p>
      {backupStatus && <p role="status">{backupStatus}</p>}
      {featuredMeeting && <div className="host-repertorio-preview">
        <div>
          <strong>{featuredMeeting.name}</strong>
          <span>{featuredMeeting.items.length > 0 ? 'Ranking disponível' : 'Nenhuma música votada ainda'}</span>
        </div>
        <a href={featuredMeeting.rankingUrl} target="_blank" rel="noreferrer">Abrir ranking completo ↗</a>
      </div>}
      <small>O token fica salvo neste navegador até você desconectar. Em dispositivos compartilhados, desconecte ao terminar. Para renová-lo, troque PEEKMOSAIC_TOKEN no servidor e conecte novamente.</small>
    </section>
  );
}
