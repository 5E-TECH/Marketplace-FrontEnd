import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getApiErrorCode, getApiErrorStatus } from '../../../shared/api/apiError';
import { getSoftphoneConfig } from '../api/operatorApi';
import { operatorKeys, useOperatorStateQuery } from '../api/operatorQueries';
import type { CallDevice } from '../lib/callRules';
import { SoftphoneContext, type SoftphoneDialog, type SoftphoneModel } from './softphoneContext';
import type { SoftphoneEngine, SoftphoneLink } from './engine';
import { createSoftphoneEngine, engineSupports } from './createEngine';
import { readSoftphonePrefs, writeSoftphonePrefs, type SoftphonePrefs } from './softphonePrefs';
import { useMicrophone } from './useMicrophone';

const isUnavailable = (error: unknown) => getApiErrorStatus(error) === 404 || getApiErrorCode(error) === 'SOFTPHONE_NOT_AVAILABLE';

/**
 * Operator softfoni (FE-10): sozlama, mikrofon ruxsati va SIP over WSS aloqasi. Server qo'ng'irog'i (BE-15) operatorning
 * ichki raqamini chaqiradi — brauzer softfoni ro'yxatdan o'tgan bo'lsa chaqiruv shu yerga keladi va o'zi qabul qilinadi.
 */
export function SoftphoneProvider({ children }: { children: ReactNode }) {
  const enabled = Boolean(useOperatorStateQuery().data?.callEnabled);
  const [prefs, setPrefsState] = useState<SoftphonePrefs>(readSoftphonePrefs);
  const [muted, setMutedState] = useState(false);
  const [dialog, setDialog] = useState<SoftphoneDialog>(null);
  const [link, setLink] = useState<{ value: SoftphoneLink; at: number }>({ value: 'off', at: 0 });
  const engineRef = useRef<SoftphoneEngine | null>(null);

  const config = useQuery({
    queryKey: operatorKeys.softphone,
    queryFn: ({ signal }) => getSoftphoneConfig(signal),
    enabled: enabled && prefs.device === 'BROWSER',
    retry: (count, error) => !isUnavailable(error) && count < 2,
    staleTime: 10 * 60_000,
    // Qisqa muddatli parol: muddati tugashidan oldin yangilanadi.
    refetchInterval: (query) => (query.state.data ? Math.max(60_000, Date.parse(query.state.data.expiresAt) - Date.now() - 60_000) : false),
  });
  // Sozlama keldi va shu manzil uchun dvigatel bor (haqiqiy SIP dvigateli — EQ-02 dan keyin).
  const softphoneAvailable = engineSupports(config.data);
  const device: CallDevice = prefs.device === 'BROWSER' && (softphoneAvailable || config.isPending) ? 'BROWSER' : 'DESK';
  const usesBrowser = enabled && device === 'BROWSER';
  const mic = useMicrophone(usesBrowser);
  const micBlocked = usesBrowser && (mic.state === 'denied' || mic.state === 'missing' || mic.state === 'unsupported');

  // Dvigatel: brauzer softfoni, sozlama kelgan va mikrofon ruxsati bor — ro'yxatdan o'tadi.
  const wssUrl = config.data?.wssUrl ?? null;
  const ready = usesBrowser && mic.state === 'granted' && Boolean(config.data);
  const configRef = useRef(config.data);
  const audioRef = useRef(prefs);
  // Dvigatel effektidan oldin: qisqa muddatli parol yangilansa yoki sozlama o'zgarsa qayta ro'yxatdan o'tilmaydi.
  useEffect(() => {
    configRef.current = config.data;
    audioRef.current = prefs;
  });
  useEffect(() => {
    const current = configRef.current;
    if (!ready || !current || !wssUrl) return;
    let cancelled = false;
    let off: Array<() => void> = [];
    void createSoftphoneEngine(current).then((engine) => {
      if (cancelled || !engine) return;
      engineRef.current = engine;
      off = [engine.on('link', (value, at) => setLink({ value, at }))];
      const audio = audioRef.current;
      engine.start(current, { micId: audio.micId, speakerId: audio.speakerId, volume: audio.volume / 100 });
    }).catch(() => {
      if (!cancelled) setLink({ value: 'failed', at: Date.now() });
    });
    return () => {
      cancelled = true;
      off.forEach((stop) => stop());
      engineRef.current?.stop();
      engineRef.current = null;
      setLink({ value: 'off', at: Date.now() });
    };
  }, [ready, wssUrl]);

  useEffect(() => {
    engineRef.current?.setAudio({ micId: prefs.micId, speakerId: prefs.speakerId, volume: prefs.volume / 100 });
  }, [prefs.micId, prefs.speakerId, prefs.volume]);

  const setPrefs = useCallback((next: SoftphonePrefs) => {
    writeSoftphonePrefs(next);
    setPrefsState(next);
  }, []);
  const setMuted = useCallback((value: boolean) => {
    setMutedState(value);
    engineRef.current?.setMuted(value);
  }, []);
  const reconnect = useCallback(() => engineRef.current?.reconnect(), []);
  const expectCall = useCallback(() => engineRef.current?.expectCall(), []);
  const hangupMedia = useCallback(() => {
    engineRef.current?.hangup();
    setMutedState(false);
  }, []);

  const value = useMemo<SoftphoneModel>(() => ({
    enabled,
    prefs,
    device,
    softphoneAvailable,
    mic,
    micBlocked,
    link: usesBrowser ? (ready ? link.value : 'off') : 'off',
    linkChangedAt: link.at,
    muted,
    dialog,
    setPrefs,
    setMuted,
    openDialog: setDialog,
    reconnect,
    expectCall,
    hangupMedia,
  }), [device, dialog, enabled, expectCall, hangupMedia, link, mic, micBlocked, muted, prefs, ready, reconnect, setMuted, setPrefs, softphoneAvailable, usesBrowser]);

  return <SoftphoneContext value={value}>{children}</SoftphoneContext>;
}
