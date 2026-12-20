import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getApiErrorCode, getApiErrorStatus, getApiRequestId } from '../../../shared/api/apiError';
import { getSoftphoneConfig } from '../api/operatorApi';
import { operatorKeys, useOperatorStateQuery } from '../api/operatorQueries';
import type { CallDevice } from '../lib/callRules';
import { isRemoteOpen } from '../lib/remoteWork';
import { useRemoteMode } from '../model/useRemoteMode';
import { SoftphoneContext, type SoftphoneDialog, type SoftphoneModel } from './softphoneContext';
import type { SoftphoneEngine, SoftphoneLink } from './engine';
import { createSoftphoneEngine, engineSupports } from './createEngine';
import { readSoftphonePrefs, writeSoftphonePrefs, type SoftphonePrefs } from './softphonePrefs';
import { useMicrophone } from './useMicrophone';
import { SoftphoneDialogs } from './ui/SoftphoneDialogs';
import type { SoftphoneConfig } from '../model/operatorTypes';

/** «sip:1003@pbx…» → «1003». */
const extensionOf = (config: SoftphoneConfig) => /^sips?:([^@;]+)@/.exec(config.sipUri)?.[1] ?? (config.authUser || null);

const isUnavailable = (error: unknown) => getApiErrorStatus(error) === 404 || getApiErrorCode(error) === 'SOFTPHONE_NOT_AVAILABLE';

/**
 * Operator softfoni (FE-10): sozlama, mikrofon ruxsati va SIP over WSS aloqasi. Server qo'ng'irog'i (BE-15) operatorning
 * ichki raqamini chaqiradi — brauzer softfoni ro'yxatdan o'tgan bo'lsa chaqiruv shu yerga keladi va o'zi qabul qilinadi.
 */
export function SoftphoneProvider({ children }: { children: ReactNode }) {
  const enabled = Boolean(useOperatorStateQuery().data?.callEnabled);
  // FE-50: telefon va planshetdan ishlashda qo'ng'iroq provayder orqali operatorning telefoniga keladi — brauzer
  // softfoni va mikrofon ishlatilmaydi.
  const remote = isRemoteOpen(useRemoteMode().gate);
  const [prefs, setPrefsState] = useState<SoftphonePrefs>(readSoftphonePrefs);
  const [muted, setMutedState] = useState(false);
  const [dialog, setDialog] = useState<SoftphoneDialog>(null);
  const [inCall, setInCall] = useState(false);
  const afterMic = useRef<(() => void) | null>(null);
  const [link, setLink] = useState<{ value: SoftphoneLink; at: number }>({ value: 'off', at: 0 });
  const engineRef = useRef<SoftphoneEngine | null>(null);

  const config = useQuery({
    queryKey: operatorKeys.softphone,
    queryFn: ({ signal }) => getSoftphoneConfig(signal),
    enabled: enabled && prefs.device === 'BROWSER' && !remote,
    retry: (count, error) => !isUnavailable(error) && count < 2,
    staleTime: 10 * 60_000,
    // Qisqa muddatli parol: muddati tugashidan oldin yangilanadi.
    // Server javob bermasa — tizim o'zi qayta urinadi (operator-bosh 13: «Tizim o'zi qayta ulanishga urinadi»).
    refetchInterval: (query) => {
      if (query.state.data) return Math.max(60_000, Date.parse(query.state.data.expiresAt) - Date.now() - 60_000);
      return query.state.status === 'error' && !isUnavailable(query.state.error) ? 30_000 : false;
    },
  });
  // Sozlama keldi va shu manzil uchun dvigatel bor (haqiqiy SIP dvigateli — EQ-02 dan keyin).
  const softphoneAvailable = engineSupports(config.data);
  // Sozlama serveri javob bermadi (404 emas) — softfon xato holatida (operator-bosh 13): stol telefoniga jimgina o'tilmaydi.
  const configFailed = config.isError && !config.data && !isUnavailable(config.error);
  const device: CallDevice = !remote && prefs.device === 'BROWSER' && (softphoneAvailable || config.isPending || configFailed) ? 'BROWSER' : 'DESK';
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
  const askMic = useCallback((then?: () => void) => {
    afterMic.current = then ?? null;
    setDialog('micAsk');
  }, []);
  const requestMic = mic.request;
  const allowMic = useCallback(async () => {
    setDialog(null);
    const state = await requestMic();
    const then = afterMic.current;
    afterMic.current = null;
    if (state === 'granted') then?.();
  }, [requestMic]);
  const refetchConfig = config.refetch;
  const reconnect = useCallback(() => {
    if (configFailed) void refetchConfig();
    else engineRef.current?.reconnect();
  }, [configFailed, refetchConfig]);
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
    link: !usesBrowser ? 'off' : configFailed ? 'failed' : ready ? link.value : 'off',
    linkChangedAt: configFailed ? config.errorUpdatedAt : link.at,
    linkError: configFailed ? getApiRequestId(config.error) : null,
    muted,
    inCall,
    extension: config.data ? extensionOf(config.data) : null,
    dialog,
    setPrefs,
    setMuted,
    openDialog: setDialog,
    setInCall,
    askMic,
    allowMic,
    reconnect,
    expectCall,
    hangupMedia,
  }), [allowMic, askMic, config.data, config.error, config.errorUpdatedAt, configFailed, device, dialog, enabled, expectCall, hangupMedia, inCall, link, mic, micBlocked, muted, prefs, ready, reconnect, setMuted, setPrefs, softphoneAvailable, usesBrowser]);

  return (
    <SoftphoneContext value={value}>
      {children}
      {enabled ? <SoftphoneDialogs /> : null}
    </SoftphoneContext>
  );
}
