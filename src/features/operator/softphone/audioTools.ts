import { useEffect, useState } from 'react';

type SinkAudio = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };

const audioConstraints = (deviceId: string | null): MediaTrackConstraints | boolean =>
  deviceId && deviceId !== 'default' ? { deviceId: { exact: deviceId } } : true;

/**
 * Mikrofon darajasi 0…1 («Ovoz sozlamasi», 24-kadr: gapirganda chiziq harakatlanadi). Oyna ochiq paytda alohida oqim
 * ochiladi va yopilganda to'xtatiladi; suhbat oqimiga tegmaydi.
 */
export function useMicLevel(deviceId: string | null, active: boolean): number {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!active || !navigator.mediaDevices?.getUserMedia) return;
    let stopped = false;
    let frame = 0;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    void navigator.mediaDevices.getUserMedia({ audio: audioConstraints(deviceId) }).then((value) => {
      if (stopped) {
        value.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = value;
      context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(value).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      let last = 0;
      const tick = (at: number) => {
        if (stopped) return;
        if (at - last > 80) {
          last = at;
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (const sample of data) sum += ((sample - 128) / 128) ** 2;
          // Gapirish odatda 0.02–0.3 RMS — ko'rinadigan bo'lishi uchun kuchaytiriladi.
          setLevel(Math.min(1, Math.sqrt(sum / data.length) * 4));
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }).catch(() => setLevel(0));
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close().catch(() => undefined);
      setLevel(0);
    };
  }, [active, deviceId]);
  return level;
}

/** «Mikrofonni sinash» (25-kadr): `seconds` davomida yozadi; `signal` — «To'xtatish». */
export async function recordSample(deviceId: string | null, seconds: number, signal: AbortSignal): Promise<Blob | null> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return null;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints(deviceId) });
  try {
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    recorder.addEventListener('dataavailable', (event) => chunks.push(event.data));
    const done = new Promise<void>((resolve) => recorder.addEventListener('stop', () => resolve(), { once: true }));
    recorder.start();
    const timer = window.setTimeout(() => recorder.stop(), seconds * 1000);
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer);
      if (recorder.state !== 'inactive') recorder.stop();
    }, { once: true });
    await done;
    return chunks.length ? new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }) : null;
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

/** Tanlangan karnayda ijro (brauzer qo'llasa `setSinkId`), ovoz 0…1. Tugaganda yakunlanadi. */
export async function playOn(source: Blob, speakerId: string | null, volume: number, signal?: AbortSignal): Promise<void> {
  const url = URL.createObjectURL(source);
  const audio = new Audio(url) as SinkAudio;
  audio.volume = Math.max(0, Math.min(1, volume));
  try {
    if (speakerId && speakerId !== 'default' && audio.setSinkId) await audio.setSinkId(speakerId).catch(() => undefined);
    await new Promise<void>((resolve, reject) => {
      audio.addEventListener('ended', () => resolve(), { once: true });
      audio.addEventListener('error', () => reject(new Error('audio')), { once: true });
      signal?.addEventListener('abort', () => { audio.pause(); resolve(); }, { once: true });
      audio.play().catch(reject);
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** «Sinov ovozini eshitish»: ikki qisqa signal (440 va 660 Hz), 16 kHz WAV. */
export function testToneWav(): Blob {
  const rate = 16_000;
  const beeps: Array<[number, number, number]> = [[0, 0.35, 440], [0.5, 0.85, 660]];
  const frames = Math.round(rate * 1);
  const buffer = new ArrayBuffer(44 + frames * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + frames * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, frames * 2, true);
  for (let index = 0; index < frames; index += 1) {
    const at = index / rate;
    const beep = beeps.find(([from, to]) => at >= from && at < to);
    // Boshi va oxiri silliq — chertish eshitilmaydi.
    const fade = beep ? Math.min(1, (at - beep[0]) * 40, (beep[1] - at) * 40) : 0;
    const sample = beep ? Math.sin(2 * Math.PI * beep[2] * at) * 0.4 * fade : 0;
    view.setInt16(44 + index * 2, Math.round(sample * 32_767), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}
