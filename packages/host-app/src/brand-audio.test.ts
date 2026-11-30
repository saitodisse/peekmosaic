import { describe, expect, it } from 'vitest';
import { brandEyesAt, parseBrandEyeLabels, parseBrandEyeTime, readBrandTrack } from './brand-audio';

function wav({ encoding = 1, truncate = false } = {}) {
  const samples = 8000;
  const wav = new DataView(new ArrayBuffer(44 + samples * 2));
  wav.setUint32(0, 0x52494646);
  wav.setUint32(4, wav.byteLength - 8, true);
  wav.setUint32(8, 0x57415645);
  wav.setUint32(12, 0x666d7420);
  wav.setUint32(16, 16, true);
  wav.setUint16(20, encoding, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, 8000, true);
  wav.setUint32(28, 16000, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  wav.setUint32(36, 0x64617461);
  wav.setUint32(40, samples * 2, true);
  return new File([truncate ? wav.buffer.slice(0, 100) : wav.buffer], 'local.wav');
}

describe('logo audio configuration', () => {
  it('validates the actual WAV data and calculates the duration from the frames', async () => {
    const track = await readBrandTrack(wav());
    expect(track).toMatchObject({ fileName: 'local.wav', duration: 1 });
    expect(track.audio.type).toBe('audio/wav');
    await expect(readBrandTrack(wav({ encoding: 6 }))).rejects.toThrow('PCM sem compressão');
    await expect(readBrandTrack(wav({ truncate: true }))).rejects.toThrow('PCM sem compressão');
    await expect(readBrandTrack(new File(['fake'], 'local.wav'))).rejects.toThrow('PCM sem compressão');
  });

  it('keeps the selected eyes from the exact cue to the next one', () => {
    const cues = [
      { at: parseBrandEyeTime('0', 9), eyes: 'of' },
      { at: parseBrandEyeTime('3,088', 9), eyes: 'od' },
      { at: parseBrandEyeTime('7.223', 9), eyes: 'oe' },
    ] as const;
    expect(brandEyesAt([], 0)).toBe('od');
    expect(brandEyesAt(cues, 3.087999)).toBe('of');
    expect(brandEyesAt(cues, 3.088)).toBe('od');
    expect(brandEyesAt(cues, 7.223)).toBe('oe');
    for (const time of ['', '3abc', '-1', '9', '10', 'Infinity']) {
      expect(() => parseBrandEyeTime(time, 9)).toThrow('antes do fim');
    }
  });

  it('reads Audacity labels with CRLF, tabs, and spaces around the codes', () => {
    expect(parseBrandEyeLabels('0.000000\t0.000000\tof\r\n7.223000\t7.223000\toe \r\n\r\n3,088163\t3,088163\t  od \r\n', 9)).toEqual([
      { at: 0, eyes: 'of' }, { at: 3.088163, eyes: 'od' }, { at: 7.223, eyes: 'oe' },
    ]);
  });

  it('reports the line with an invalid code, time, or repeated instant', () => {
    expect(() => parseBrandEyeLabels('\n0\t0\tox', 9)).toThrow('Linha 2');
    expect(() => parseBrandEyeLabels('9\t9\tof', 9)).toThrow('Linha 1');
    expect(() => parseBrandEyeLabels('0\t0\tof\n0,0\t0,0\toe', 9)).toThrow('Linha 2');
  });
});
