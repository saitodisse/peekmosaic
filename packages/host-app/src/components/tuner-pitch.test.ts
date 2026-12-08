import { describe, expect, it } from 'vitest';
import { describePitch, detectPitch } from './tuner-pitch';

const sampleRate = 48000;
const differences = new Float32Array(Math.ceil(sampleRate / 60) + 1);

function tone(frequency: number) {
  return Float32Array.from({ length: 4096 }, (_, i) => {
    const phase = 2 * Math.PI * frequency * i / sampleRate;
    return 0.2 * Math.sin(phase) + 0.35 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase);
  });
}

describe('guitar tuner', () => {
  it.each([
    [82.4069, 'E2'],
    [110, 'A2'],
    [146.8324, 'D3'],
    [195.9977, 'G3'],
    [246.9417, 'B3'],
    [329.6276, 'E4'],
  ])('finds the fundamental at %d Hz as %s', (frequency, note) => {
    const detected = detectPitch(tone(frequency), sampleRate, differences);
    expect(detected).not.toBeNull();
    expect(describePitch(detected!)).toMatchObject({ note, cents: 0 });
  });

  it('reports signed deviations from the nearest note', () => {
    expect(describePitch(440 * 2 ** (-18 / 1200))).toMatchObject({ note: 'A4', cents: -18 });
    expect(describePitch(440 * 2 ** (21 / 1200))).toMatchObject({ note: 'A4', cents: 21 });
  });

  it('ignores silence and steady input offsets', () => {
    expect(detectPitch(new Float32Array(4096), sampleRate, differences)).toBeNull();
    expect(detectPitch(new Float32Array(4096).fill(0.1), sampleRate, differences)).toBeNull();
  });
});
