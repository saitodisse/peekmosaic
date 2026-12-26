import { useEffect, useState, type FormEvent } from 'react';
import { integrationOptions, disconnectRepertorio, localRepertorioOrigin, readRepertorioToken, connectRepertorio } from '../repertorio-integration';
import type { FeaturedMeeting } from '../repertorio-integration';

export function RepertorioSettings({
  origin,
  status,
  backupStatus,
  featuredMeeting,
  showMeetingQr,
  onShowMeetingQrChange,
  onFeaturedChange,
  onSaved,
  onClear,
}: {
  origin: string;
  backupStatus: string;
  status: 'idle' | 'connected' | 'unavailable' | 'invalid';
  featuredMeeting: FeaturedMeeting | null;
  showMeetingQr: boolean;
  onShowMeetingQrChange: (enabled: boolean) => void;
  onFeaturedChange: () => void;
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

  const [checking, setChecking] = useState(false);
  const [warning, setWarning] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWarning('');
    setChecking(true);
    try {
      onSaved(await connectRepertorio(localOrigin ?? value, token.trim()));
      setToken(token.trim());
    } catch (saveError) {
      setWarning(saveError instanceof TypeError || saveError instanceof DOMException
        ? 'Não foi possível validar o token. Confira o endereço e a conexão e tente novamente.'
        : saveError instanceof Error ? saveError.message : 'Falha ao conectar.');
    } finally {
      setChecking(false);
    }
  }

  function clear() {
    setWarning('');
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
        <p>Conecte uma instância de confiança. Quem tiver o token poderá trocar o destaque global, ler e alterar as cifras editadas, os favoritos de cada versão, o áudio do logo e as preferências sincronizadas.</p>
      </div>
      {status === 'connected' && <MeetingSelector key={origin + featuredMeeting?.id} origin={origin}
        current={featuredMeeting} onSaved={onFeaturedChange} />}
      <label>
        <input type="checkbox" checked={showMeetingQr} onChange={(event) => onShowMeetingQrChange(event.currentTarget.checked)} />
        {' '}Exibir sempre o QR Code do encontro
      </label>
      <form onSubmit={save} onChange={() => setWarning('')} onInvalid={() => setWarning('Preencha o endereço e o token para conectar.')}>
        {localOrigin ? <p>Instância local em <a href={localOrigin}>{localOrigin}</a>. Cole somente o valor de <code>PEEKMOSAIC_TOKEN</code> do Repertório local. O comando <code>pnpm dev</code> do PeekMosaic cria o token em <code>.env.development.local</code> quando ainda não há configuração. Use um token exclusivo para testes.</p> :
        <label className="host-repertorio-field">
          <span>Endereço da instância</span>
          <input disabled={checking} type="url" required value={value} placeholder="https://meu-repertorio.vercel.app"
            onChange={(event) => {
              const next = event.currentTarget.value;
              setValue(next);
              setToken(next === origin ? readRepertorioToken(origin) : '');
            }} />
        </label>}
        <label className="host-repertorio-field">
          <span>Token da instância</span>
          <input disabled={checking} required type="password" autoComplete="off" value={token}
            onChange={(event) => setToken(event.currentTarget.value)} />
        </label>
        <div className="host-repertorio-actions">
          <button disabled={checking} type="submit">Conectar e sincronizar</button>
          {origin && <button disabled={checking} type="button" className="host-repertorio-clear" onClick={clear}>Desconectar</button>}
        </div>
      </form>
      {checking ? <p role="status">Validando token…</p>
        : warning ? <p role="alert" className="host-repertorio-error">{warning} Alterações não salvas.</p>
        : token !== readRepertorioToken(origin) || value !== origin ? <p role="status">Conecte para validar e salvar as alterações.</p>
        : !token ? <p role="status">Informe o token para conectar este navegador.</p>
        : status === 'invalid' ? <p role="alert" className="host-repertorio-error">Token inválido ou sem permissão. Atualize o token e conecte novamente.</p>
        : <p className="host-repertorio-status" role="status">
          {status === 'connected' ? 'Token válido. Conectado ao Repertório.'
            : status === 'unavailable' ? 'Não foi possível carregar o encontro. Confira a conexão.'
              : 'Verificando conexão…'}
        </p>}
      {backupStatus && <p role="status">{backupStatus}</p>}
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

interface MeetingOption { id: string; name: string; createdAt: string }

function MeetingSelector({ origin, current, onSaved }: {
  origin: string; current: FeaturedMeeting | null; onSaved: () => void;
}) {
  const [options, setOptions] = useState<MeetingOption[]>([]);
  const [choice, setChoice] = useState(current?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setError('');
      const response = await fetch(origin + '/api/v1/integration/meetings',
        integrationOptions(origin, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)])));
      if (!response.ok) throw new Error();
      const { meetings } = await response.json();
      if (!Array.isArray(meetings) || !meetings.every(item => typeof item?.id === 'string'
        && typeof item.name === 'string' && Number.isFinite(Date.parse(item.createdAt)))) throw new Error();
      if (!controller.signal.aborted) setOptions(meetings);
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError('Não foi possível listar os encontros disponíveis.');
    });
    return () => controller.abort();
  }, [origin, reload]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choice || choice === current?.id || saving) return;
    setSaving(true);
    setError('');
    try {
      const options = integrationOptions(origin, AbortSignal.timeout(10000));
      const response = await fetch(origin + '/api/v1/integration/featured-meeting', {
        ...options, method: 'POST', headers: { ...options.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ meetingId: choice }),
      });
      if (!response.ok || (await response.json()).featuredMeetingId !== choice) throw new Error();
      onSaved();
    } catch {
      setError('Não foi possível confirmar o destaque. Atualize a lista e tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return <div>
    <p>Em destaque para todos: <strong>{current?.name ?? 'Nenhum encontro'}</strong></p>
    <form onSubmit={save}>
      <label className="host-repertorio-field">Encontro
        <select value={choice} disabled={saving || !options.length} onChange={event => setChoice(event.target.value)}>
          <option value="" disabled>Selecione um encontro</option>
          {options.map(item => <option key={item.id} value={item.id}>
            {item.name} · {new Date(item.createdAt).toLocaleDateString('pt-BR')}
          </option>)}
        </select>
      </label>
      <div className="host-repertorio-actions">
        <button type="submit" disabled={saving || !choice || choice === current?.id || !options.some(item => item.id === choice)}>
          {saving ? 'Salvando…' : 'Destacar para todos'}
        </button>
        <button type="button" disabled={saving} onClick={() => setReload(value => value + 1)}>Atualizar lista</button>
      </div>
    </form>
    {error && <p role="alert">{error}</p>}
  </div>;
}
