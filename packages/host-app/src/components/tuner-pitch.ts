const NOTES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export function detectPitch(samples: Float32Array, sampleRate: number, differences: Float32Array) {
  const maxLag = Math.min(Math.ceil(sampleRate / 60), differences.length - 1, samples.length >> 1);
  const minLag = Math.floor(sampleRate / 1200);
  const window = samples.length - maxLag;
  let energy = 0;
  let sum = 0;
  for (let i = 0; i < window; i++) {
    energy += samples[i] ** 2;
    sum += samples[i];
  }
  if (energy / window - (sum / window) ** 2 < 0.0015 ** 2) return null;

  // YIN normalizes each lag by the mean difference of all shorter lags.
  differences[0] = 1;
  let cumulative = 0;
  for (let lag = 1; lag <= maxLag; lag++) {
    let difference = 0;
    for (let i = 0; i < window; i++) {
      const delta = samples[i] - samples[i + lag];
      difference += delta * delta;
    }
    cumulative += difference;
    differences[lag] = cumulative > 0 ? difference * lag / cumulative : 1;

    const period = lag - 1;
    const center = differences[period];
    if (period < minLag || center >= 0.15 || center > differences[lag] || center >= differences[period - 1]) continue;
    const left = differences[period - 1];
    const right = differences[lag];
    return sampleRate / (period + (left - right) / (2 * (left + right - 2 * center)));
  }
  return null;
}

export function describePitch(frequency: number) {
  const semitones = 69 + 12 * Math.log2(frequency / 440);
  const midiNote = Math.round(semitones);
  return {
    note: NOTES[midiNote % 12] + (Math.floor(midiNote / 12) - 1),
    cents: Math.round(100 * (semitones - midiNote)),
    hz: frequency.toFixed(1).replace('.', ','),
  };
}
