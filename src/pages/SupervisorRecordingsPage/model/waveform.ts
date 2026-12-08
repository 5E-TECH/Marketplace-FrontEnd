/**
 * Stereo yozuv to'lqini (nazoratchi-yozuvlar pleyeri): chap kanal — operator, o'ng — mijoz (TEL-2). Har kanal `bars`
 * bo'lakka bo'linadi, bo'lak balandligi — undagi eng baland namuna (0…1), butun yozuvdagi eng balandga nisbatan.
 */
export const WAVE_BARS = 136;

export function channelPeaks(samples: Float32Array, bars = WAVE_BARS): number[] {
  const peaks = new Array<number>(bars).fill(0);
  if (!samples.length) return peaks;
  const size = samples.length / bars;
  for (let bar = 0; bar < bars; bar += 1) {
    const start = Math.floor(bar * size);
    const end = Math.max(start + 1, Math.floor((bar + 1) * size));
    let peak = 0;
    for (let index = start; index < end && index < samples.length; index += 1) {
      const value = Math.abs(samples[index]);
      if (value > peak) peak = value;
    }
    peaks[bar] = peak;
  }
  return peaks;
}

/** Ikki kanalni bitta shkalaga keltiradi: jim kanal jim ko'rinadi, baland kanal 1 gacha. */
export function normalizePeaks(channels: number[][]): number[][] {
  const max = Math.max(0, ...channels.flat());
  return channels.map((peaks) => peaks.map((value) => (max > 0 ? value / max : 0)));
}

export interface StereoWave {
  operator: number[];
  customer: number[];
  duration: number;
}

/** Yozuvni brauzerda ochib to'lqin hisoblanadi; mono yozuvda ikkala qator bir xil. */
export async function decodeStereoWave(url: string, signal?: AbortSignal): Promise<StereoWave> {
  // `url` — API dan olingan yozuvning lokal blob havolasi (URL.createObjectURL), API endpoint emas.
  const response = await window.fetch(url, { signal });
  const data = await response.arrayBuffer();
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) throw new Error('AudioContext yo‘q');
  const context = new Context();
  try {
    const buffer = await context.decodeAudioData(data);
    const left = buffer.getChannelData(0);
    const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
    const [operator, customer] = normalizePeaks([channelPeaks(left), channelPeaks(right)]);
    return { operator, customer, duration: buffer.duration };
  } finally {
    void context.close();
  }
}
