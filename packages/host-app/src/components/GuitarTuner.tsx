import { useEffect, useRef, useState } from 'react';
import { describePitch, detectPitch } from './tuner-pitch';
import './guitar-tuner.css';

type Session = {
  context: AudioContext;
  stream?: MediaStream;
  frame?: number;
};

function microphoneError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'Permita o uso do microfone no navegador e tente novamente.';
    if (error.name === 'NotFoundError') return 'Conecte um microfone e tente novamente.';
  }
  return 'Não foi possível acessar o microfone.';
}

export function GuitarTuner() {
  const dialog = useRef<HTMLDialogElement>(null);
  const session = useRef<Session | null>(null);
  const [status, setStatus] = useState<'starting' | 'listening' | 'error'>('starting');
  const [error, setError] = useState('');
  const [pitch, setPitch] = useState<ReturnType<typeof describePitch> | null>(null);

  function stop() {
    const active = session.current;
    if (!active) return;
    session.current = null;
    if (active.frame !== undefined) cancelAnimationFrame(active.frame);
    active.stream?.getTracks().forEach((track) => track.stop());
    void active.context.close().catch(() => {});
  }

  useEffect(() => {
    const closeOnPageHide = () => {
      stop();
      dialog.current?.close();
    };
    window.addEventListener('pagehide', closeOnPageHide);
    return () => {
      window.removeEventListener('pagehide', closeOnPageHide);
      stop();
    };
  }, []);

  async function start() {
    if (session.current) return;
    if (!dialog.current?.open) dialog.current?.showModal();
    setPitch(null);
    setStatus('starting');

    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
      setError('O microfone precisa de um navegador compatível e uma conexão segura.');
      setStatus('error');
      return;
    }

    let active: Session | undefined;
    try {
      const context = new AudioContext();
      const current: Session = { context };
      active = current;
      session.current = current;
      const resumed = context.resume();
      void resumed.catch(() => {});
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (session.current !== current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      current.stream = stream;
      await resumed;
      if (session.current !== current) return;

      const analyser = context.createAnalyser();
      analyser.fftSize = 4096;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const differences = new Float32Array(Math.ceil(context.sampleRate / 60) + 1);
      let lastCheck = -Infinity;
      let lastSignal = -Infinity;
      const update = (now: number) => {
        if (now - lastCheck >= 80) {
          lastCheck = now;
          analyser.getFloatTimeDomainData(samples);
          const frequency = detectPitch(samples, context.sampleRate, differences);
          if (frequency !== null) {
            lastSignal = now;
            setPitch(describePitch(frequency));
          } else if (now - lastSignal > 300) {
            setPitch(null);
          }
        }
        current.frame = requestAnimationFrame(update);
      };
      for (const track of stream.getAudioTracks()) {
        track.addEventListener('ended', () => {
          if (session.current !== current) return;
          stop();
          setPitch(null);
          setError('O microfone foi desconectado.');
          setStatus('error');
        }, { once: true });
      }
      setStatus('listening');
      current.frame = requestAnimationFrame(update);
    } catch (cause) {
      if (active && session.current !== active) return;
      stop();
      setError(microphoneError(cause));
      setStatus('error');
    }
  }

  const inTune = pitch !== null && Math.abs(pitch.cents) <= 3;

  return (
    <>
      <button type="button" className="host-header-link host-tuner-button" aria-haspopup="dialog" onClick={() => void start()}>
        Afinar
      </button>
      <dialog ref={dialog} className="host-tuner" aria-labelledby="host-tuner-title" onClose={() => {
        if (!dialog.current?.open) stop();
      }} onCancel={stop} onKeyDown={(event) => event.stopPropagation()}>
        <div className="host-tuner-heading">
          <h2 id="host-tuner-title">Afinador</h2>
          <button type="button" className="host-header-link" autoFocus onClick={() => {
            stop();
            dialog.current?.close();
          }}>Fechar</button>
        </div>
        <p role="status">
          {status === 'starting' ? 'Aguardando acesso ao microfone…' : status === 'error' ? error : 'Toque uma corda por vez.'}
        </p>
        {status === 'error' ? (
          <button className="host-header-link" type="button" onClick={() => void start()}>Tentar novamente</button>
        ) : (
          <div className="host-tuner-reading" data-in-tune={inTune}>
            <div className="host-tuner-note">{pitch?.note ?? '—'}</div>
            <div className="host-tuner-frequency">{pitch ? `${pitch.hz} Hz` : ' '}</div>
            <div className="host-tuner-meter" aria-hidden="true">
              {pitch && <span style={{ left: `${50 + pitch.cents}%` }} />}
            </div>
            <div className="host-tuner-scale" aria-hidden="true"><span>−50</span><span>0</span><span>+50</span></div>
            <p className="host-tuner-feedback">
              {pitch ? (inTune ? 'Afinado' : `${pitch.cents < 0 ? 'Grave' : 'Agudo'} · ${pitch.cents > 0 ? '+' : ''}${pitch.cents} cents`) : 'Aguardando nota'}
            </p>
          </div>
        )}
        <p className="host-tuner-strings">Violão padrão · E2 A2 D3 G3 B3 E4</p>
      </dialog>
    </>
  );
}
