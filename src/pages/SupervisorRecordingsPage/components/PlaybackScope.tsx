import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useCallRecordingQuery } from '../../../features/adminLeads/api/adminLeadsQueries';
import type { CallView } from '../model/callView';
import { failedBeforeLink, PlaybackContext, type Playback } from '../model/playback';
import { decodeStereoWave } from '../model/waveform';

interface PlaybackScopeProps {
  view: CallView | null;
  /** Yozuv darhol ochiladi (tanlangan yoki havola bilan kelgan); aks holda ▶ bosilganda — TEL-7 audit. */
  open: boolean;
  /** Stereo to'lqin chiziladimi (nazoratchi va admin pleyeri); operatorning oddiy pleyerida — yo'q (fayl qayta o'qilmaydi). */
  wave?: boolean;
  /** Yozuv tayyor bo'lgach ijro o'zi boshlansin (operator qatordagi ▶ ni bosdi). */
  autoPlay?: boolean;
  children: ReactNode;
}

/**
 * Tayyor yozuvni ijro etish: `POST /calls/{id}/recording-link` (audit `call.recording.listen`) → fayl → stereo
 * to'lqin → `audio`. Qo'ng'iroq almashsa — sahifa `key` bilan yangi holat ochadi.
 */
export function PlaybackScope({ view, open, wave = true, autoPlay = false, children }: PlaybackScopeProps) {
  if (!view || view.state !== 'READY') return <>{children}</>;
  return <ReadyScope view={view} open={open} withWave={wave} autoPlay={autoPlay}>{children}</ReadyScope>;
}

function ReadyScope({ view, open, withWave, autoPlay, children }: { view: CallView; open: boolean; withWave: boolean; autoPlay: boolean; children: ReactNode }) {
  const { call } = view;
  const [requested, setRequested] = useState(open);
  const [playWhenReady, setPlayWhenReady] = useState(autoPlay);
  const recording = useCallRecordingQuery(requested ? call.id : null);
  const url = recording.data ?? null;
  const wave = useQuery({ queryKey: ['call-wave', url], queryFn: ({ signal }) => decodeStereoWave(String(url), signal), enabled: Boolean(url) && withWave, staleTime: Infinity, gcTime: 0, retry: false });
  const audio = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState('1');
  const [audioFailed, setAudioFailed] = useState(false);
  const duration = wave.data?.duration || audioDuration || call.durationSeconds || 0;
  const ready = Boolean(url) && (!withWave || !wave.isPending) && !audioFailed;

  // Tanlangan qatorga yangi qo'ng'iroq bosilsa (telefon: ro'yxatdan qayta ochilsa) yozuv darhol ochiladi.
  if (open && !requested) setRequested(true);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = Number(speed);
  }, [speed, url]);
  // ▶ havola so'ralmasdan bosilgan bo'lsa — yozuv tayyor bo'lgach ijro boshlanadi (holat «canplay» da tozalanadi).
  useEffect(() => {
    if (ready && playWhenReady) void audio.current?.play().catch(() => undefined);
  }, [ready, playWhenReady]);

  const seek = (seconds: number) => {
    const element = audio.current;
    if (!element || !ready) return;
    const next = Math.min(Math.max(0, seconds), duration);
    element.currentTime = next;
    setCurrent(next);
  };
  const toggle = () => {
    if (!requested || !url) {
      setRequested(true);
      setPlayWhenReady(true);
      return;
    }
    const element = audio.current;
    if (!element || !ready) return;
    if (element.paused) void element.play().catch(() => setAudioFailed(true));
    else element.pause();
  };
  const retry = () => {
    setAudioFailed(false);
    void recording.refetch();
  };

  const playback: Playback = {
    view,
    requested,
    loading: requested && !ready && !recording.isError && !audioFailed,
    ready,
    failed: recording.isError || audioFailed,
    failedAfterLink: audioFailed || (recording.isError && !failedBeforeLink(recording.error)),
    error: recording.error,
    wave: wave.data ?? null,
    waveFailed: wave.isError,
    current,
    duration,
    playing,
    speed,
    setSpeed,
    toggle,
    seek,
    retry,
    auditAt: url ? recording.dataUpdatedAt : null,
  };

  return (
    <>
      {url && !audioFailed ? (
        <audio
          ref={audio}
          src={url}
          preload="auto"
          data-testid="call-audio"
          onLoadedMetadata={(event) => setAudioDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
          onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
          onPlay={() => {
            setPlaying(true);
            setPlayWhenReady(false);
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setAudioFailed(true)}
        />
      ) : null}
      <PlaybackContext value={playback}>{children}</PlaybackContext>
    </>
  );
}
