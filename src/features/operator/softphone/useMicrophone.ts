import { useCallback, useEffect, useMemo, useState } from 'react';

/**
 * Mikrofon holati (umumiy-qurilma-ruxsatlari): `prompt` — hali so'ralmagan, `requesting` — brauzer so'ramoqda,
 * `granted` — ruxsat bor, `denied` — rad etilgan (faqat brauzer sozlamasidan qaytadi), `missing` — mikrofon topilmadi,
 * `unsupported` — brauzer mikrofon bermaydi (HTTP yoki eski brauzer).
 */
export type MicState = 'checking' | 'prompt' | 'requesting' | 'granted' | 'denied' | 'missing' | 'unsupported';

export interface MicrophoneModel {
  state: MicState;
  inputs: MediaDeviceInfo[];
  outputs: MediaDeviceInfo[];
  /** Brauzer oynasi: ruxsat so'raladi (oldindan tushuntirishdan keyin — «Davom etish»). */
  request: () => Promise<MicState>;
  /** «Qayta tekshirish» — ruxsat va qurilmalar qaytadan o'qiladi. */
  recheck: () => Promise<MicState>;
}

const media = () => (typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined);

async function readPermission(): Promise<PermissionState | null> {
  try {
    const status = await navigator.permissions?.query({ name: 'microphone' });
    return status?.state ?? null;
  } catch {
    return null;
  }
}

async function listDevices(): Promise<MediaDeviceInfo[]> {
  try {
    return (await media()?.enumerateDevices()) ?? [];
  } catch {
    return [];
  }
}

function stateOf(permission: PermissionState | null, devices: MediaDeviceInfo[]): MicState {
  if (!media()?.getUserMedia) return 'unsupported';
  if (permission === 'denied') return 'denied';
  if (!devices.some((device) => device.kind === 'audioinput')) return 'missing';
  return permission === 'granted' ? 'granted' : 'prompt';
}

/** `active` — softfon ishlatiladi (telefoniya yoqilgan, qurilma — brauzer); aks holda hech narsa so'ralmaydi. */
export function useMicrophone(active: boolean): MicrophoneModel {
  const [state, setState] = useState<MicState>('checking');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  const recheck = useCallback(async () => {
    const [permission, list] = await Promise.all([readPermission(), listDevices()]);
    const next = stateOf(permission, list);
    setDevices(list);
    setState(next);
    return next;
  }, []);

  const request = useCallback(async (): Promise<MicState> => {
    const devicesApi = media();
    if (!devicesApi?.getUserMedia) {
      setState('unsupported');
      return 'unsupported';
    }
    setState('requesting');
    try {
      const stream = await devicesApi.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      const list = await listDevices();
      setDevices(list);
      setState('granted');
      return 'granted';
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      const next: MicState = name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError' ? 'missing' : 'denied';
      setState(next);
      return next;
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let status: PermissionStatus | null = null;
    const refresh = () => {
      if (!cancelled) void recheck();
    };
    refresh();
    // Ruxsat brauzer sozlamasidan o'zgarsa yoki garnitura ulansa — darhol.
    void navigator.permissions?.query({ name: 'microphone' }).then((value) => {
      if (cancelled) return;
      status = value;
      status.addEventListener('change', refresh);
    }).catch(() => undefined);
    media()?.addEventListener?.('devicechange', refresh);
    return () => {
      cancelled = true;
      status?.removeEventListener('change', refresh);
      media()?.removeEventListener?.('devicechange', refresh);
    };
  }, [active, recheck]);

  return useMemo(() => ({
    state,
    inputs: devices.filter((device) => device.kind === 'audioinput'),
    outputs: devices.filter((device) => device.kind === 'audiooutput'),
    request,
    recheck,
  }), [devices, recheck, request, state]);
}
