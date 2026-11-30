import { useRef, useState } from 'react';
import { brandEyeLabels, parseBrandEyeLabels, parseBrandEyeTime, readBrandTrack, type BrandAudioConfig, type BrandEyes, type BrandTrack } from '../brand-audio';

interface CueDraft {
  id: number;
  time: string;
  eyes: BrandEyes;
}

interface BrandAudioSettingsProps {
  config: BrandAudioConfig | null;
  onSave: (config: BrandAudioConfig | null) => Promise<void>;
}

const secondsFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 6 });

export function BrandAudioSettings({ config, onSave }: BrandAudioSettingsProps) {
  const [track, setTrack] = useState<BrandTrack | null>(config);
  const [cues, setCues] = useState<CueDraft[]>(() => config?.cues.map(({ at, eyes }, id) => ({
    id, time: String(at).replace('.', ','), eyes,
  })) ?? []);
  const nextId = useRef(cues.length);
  const [labelsDraft, setLabelsDraft] = useState<string | null>(null);
  const [labelsFeedback, setLabelsFeedback] = useState<{ message: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const currentLabels = cues.map(({ time, eyes }) => {
    const seconds = time.trim().replace(',', '.');
    return `${seconds}\t${seconds}\t${eyes}`;
  }).join('\n');

  function editCue(id: number, change: Partial<Pick<CueDraft, 'time' | 'eyes'>>) {
    setCues((current) => current.map((cue) => cue.id === id ? { ...cue, ...change } : cue));
    setError('');
    setStatus('');
  }

  async function selectTrack(file: File) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      setTrack(await readBrandTrack(file));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível ler o arquivo.');
    } finally {
      setBusy(false);
    }
  }

  async function loadLabels(file: File) {
    setBusy(true);
    setError('');
    setStatus('');
    setLabelsFeedback(undefined);
    try {
      setLabelsDraft(await file.text());
    } catch {
      setLabelsFeedback({ error: true, message: 'Não foi possível ler o arquivo de marcações.' });
    } finally {
      setBusy(false);
    }
  }

  function applyLabels() {
    if (!track || labelsDraft === null) return;
    setError('');
    setStatus('');
    try {
      const imported = parseBrandEyeLabels(labelsDraft, track.duration);
      setCues(imported.map(({ at, eyes }) => ({ id: nextId.current++, time: String(at).replace('.', ','), eyes })));
      setLabelsDraft(null);
      setLabelsFeedback({
        message: `${imported.length} ${imported.length === 1 ? 'marcação aplicada' : 'marcações aplicadas'}. Salve para usar a lista no logo.`,
      });
    } catch (reason) {
      setLabelsFeedback({ error: true, message: reason instanceof Error ? reason.message : 'Confira o texto das marcações.' });
    }
  }

  async function persist(value: BrandAudioConfig | null) {
    setBusy(true);
    setError('');
    setStatus('');
    setLabelsFeedback(undefined);
    try {
      await onSave(value);
      if (!value) {
        setTrack(null);
        setCues([]);
        setLabelsDraft(null);
      }
      setStatus(value ? 'Configuração salva. Clique no logo para ouvir e testar.' : 'Áudio e marcações removidos deste navegador.');
    } catch {
      setError('Não foi possível salvar a alteração no navegador.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="host-brand-settings" onSubmit={(event) => {
      event.preventDefault();
      if (!track || busy) return;
      try {
        if (labelsDraft !== null) throw new Error('Aplique o texto à lista antes de salvar.');
        const timeline = cues.map(({ time, eyes }) => ({ at: parseBrandEyeTime(time, track.duration), eyes }))
          .sort((a, b) => a.at - b.at);
        if (timeline.some(({ at }, index) => index > 0 && at === timeline[index - 1].at)) {
          throw new Error('Use um tempo diferente para cada mudança dos olhos.');
        }
        void persist({ ...track, cues: timeline });
      } catch (reason) {
        setStatus('');
        setError(reason instanceof Error ? reason.message : 'Confira os tempos das marcações.');
      }
    }}>
      <label className="host-brand-file">
        <input className="host-visually-hidden" type="file" accept=".wav,.wave,audio/wav,audio/wave,audio/x-wav" disabled={busy} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void selectTrack(file);
        }} />
        <span>{track ? 'Trocar WAV' : 'Selecionar WAV'}</span>
      </label>
      {track && <p><strong>{track.fileName}</strong> · {secondsFormat.format(track.duration)} s</p>}
      {track && <fieldset disabled={busy}>
        <legend>Movimentos dos olhos</legend>
        <p>Marque o instante de cada mudança em segundos, como 3,088. Cada posição vale até a próxima marcação ou o fim do áudio.</p>
        <div className="host-brand-labels">
          <p id="host-brand-labels-hint">Cole ou carregue um TXT do Audacity. Cada linha tem início, fim e código (of, oe ou od). A mudança ocorre no início.</p>
          <label className="host-brand-settings-field">
            Marcações em texto
            <textarea rows={5} wrap="off" spellCheck={false} aria-describedby="host-brand-labels-hint"
              placeholder={'0.000000\t0.000000\tof\n3.088163\t3.088163\tod'}
              value={labelsDraft ?? currentLabels} onChange={(event) => {
                const text = event.target.value;
                setLabelsDraft(text === currentLabels ? null : text);
                setLabelsFeedback(undefined);
                setError('');
                setStatus('');
              }} />
          </label>
          <div className="host-addon-card-actions">
            <label className="host-brand-file">
              <input className="host-visually-hidden" type="file" accept=".txt,text/plain" onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void loadLabels(file);
              }} />
              <span>Carregar TXT</span>
            </label>
            <button type="button" disabled={labelsDraft === null} onClick={applyLabels}>Aplicar texto à lista</button>
          </div>
          {labelsFeedback && <p role={labelsFeedback.error ? 'alert' : 'status'}>{labelsFeedback.message}</p>}
        </div>
        {cues.length > 0 && <ol className="host-brand-cues">
          {cues.map(({ id, time, eyes }, index) => (
            <li key={id}>
              <label className="host-brand-settings-field">
                Tempo (s)
                <input type="text" inputMode="decimal" aria-label={`Tempo (s) da marcação ${index + 1}`}
                  value={time} placeholder="0,000" onChange={(event) => editCue(id, { time: event.target.value })} />
              </label>
              <label className="host-brand-settings-field">
                Posição
                <select aria-label={`Posição da marcação ${index + 1}`} value={eyes}
                  onChange={(event) => editCue(id, { eyes: event.target.value as BrandEyes })}>
                  {Object.entries(brandEyeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <button type="button" aria-label={`Remover marcação ${index + 1}`} onClick={() => {
                setCues((current) => current.filter((cue) => cue.id !== id));
                setError('');
                setStatus('');
              }}>Remover</button>
            </li>
          ))}
        </ol>}
        <button type="button" onClick={() => {
          const id = nextId.current++;
          setCues((current) => [...current, { id, time: current.length ? '' : '0', eyes: 'of' }]);
          setStatus('');
        }}>Adicionar marcação</button>
      </fieldset>}
      <div className="host-addon-card-actions">
        <button type="submit" disabled={busy || !track}>Salvar áudio do logo</button>
        {config && <button type="button" className="is-remove" disabled={busy} onClick={() => void persist(null)}>Remover áudio do logo</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      <p role="status" hidden={!status}>{status}</p>
    </form>
  );
}
