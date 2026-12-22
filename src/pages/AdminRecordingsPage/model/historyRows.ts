import type { CallAuditEntry } from '../../../features/adminRecordings/api/adminRecordingsApi';
import { ROLE_LABEL_KEYS } from '../../../features/auth/lib/roleLabels';
import type { UserRole } from '../../../features/auth/model/authTypes';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import type { CallView } from '../../SupervisorRecordingsPage/model/callView';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Audit jurnali — qo'ng'iroq yozuvlari filtri bilan («Yozuv tarixi» → «Audit jurnali», «Audit yozuvini ochish»). */
export const AUDIT_HREF = '/admin/audit-logs?entityType=Call';
/**
 * Bitta tinglash backendda ikki yozuv (`listen` — havola, `play` — ijro boshlanishi): yaqinidagi `play` ko'rsatilmaydi.
 * Yuklab olishda ham fayl so'rovi `play` (`meta.mode: DOWNLOAD`) bilan yoziladi — u tinglash emas, «Yuklab oldi» qatori bor.
 */
const SAME_LISTEN_MS = 10 * 60_000;

export interface HistoryRow {
  key: string;
  at: number;
  title: string;
  sub: string;
}

function roleText(t: Translate, role: string | null): string | null {
  return role && role in ROLE_LABEL_KEYS ? t(ROLE_LABEL_KEYS[role as UserRole]) : null;
}

/** BE-52 avtomatik nizo manbalari (`CallRecordingDisputeDto.reason`, `ADMIN` dan tashqari). */
const DISPUTE_SOURCES = ['RETURN_REQUESTED', 'ORDER_DISPUTE', 'ELCHI_CONFLICT', 'FRAUD'] as const;
const isDisputeSource = (value: string | null): value is (typeof DISPUTE_SOURCES)[number] =>
  (DISPUTE_SOURCES as readonly string[]).includes(value ?? '');

/**
 * Audit yozuvlari → «Yozuv tarixi» qatorlari (eskisi tepada). Tinglash havolasi va ijro boshlanishi — bitta qator.
 * BE-52 amallari: `call.recording.dispute.set|clear` (admin), `call.recording.dispute` va `call.recording.expired` (tizim).
 */
export function historyRowsOf(t: Translate, view: CallView, entries: readonly CallAuditEntry[], meId: string | null, playing: boolean): HistoryRow[] {
  const rows: HistoryRow[] = [];
  const endedAt = view.call.endedAt ? Date.parse(view.call.endedAt) : Number.NaN;
  if (!Number.isNaN(endedAt) && (view.state === 'READY' || view.state === 'EXPIRED')) {
    rows.push({
      key: 'saved',
      at: endedAt,
      title: t('arec.h.saved', { time: view.seconds === null ? '—' : formatAudioTime(view.seconds) }),
      sub: t('arec.h.system'),
    });
  }
  const sorted = [...entries].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const listens = sorted.filter((entry) => entry.action === 'call.recording.listen');
  const lastMine = meId ? [...listens].reverse().find((entry) => entry.actorId === meId) ?? null : null;
  for (const entry of sorted) {
    const at = Date.parse(entry.at);
    if (entry.action === 'call.recording.play'
      && (entry.mode === 'DOWNLOAD' || listens.some((listen) => listen.actorId === entry.actorId && Math.abs(Date.parse(listen.at) - at) <= SAME_LISTEN_MS))) continue;
    const mine = Boolean(meId) && entry.actorId === meId;
    const name = entry.actorName ? shortPersonName(entry.actorName) || entry.actorName : null;
    const who = name
      ? [name, roleText(t, entry.role)].filter(Boolean).join(' · ') + (mine ? ` ${t('arec.h.you')}` : '')
      : t('arec.h.system');
    let title: string;
    // Qavs ichidagi izoh: yuklab olish sababi (taklif `reason`) yoki qo'lda qo'yilgan nizo izohi (BE-52 `meta.note`).
    let quote: string | null = null;
    switch (entry.action) {
      case 'call.recording.listen':
      case 'call.recording.play':
        title = playing && entry === lastMine ? t('arec.h.listening') : t('arec.h.listened');
        break;
      case 'call.recording.download': title = t('arec.h.downloaded'); quote = entry.reason; break;
      case 'call.recording.denied': title = t('arec.h.denied'); break;
      case 'call.recording.dispute.set': title = t('arec.h.disputed'); quote = entry.note; break;
      // Tizim belgilagan nizo (qaytarish, buyurtma nizosi, Elchi ziddiyati, firibgarlik) — `meta.reason` manba kodi.
      case 'call.recording.dispute':
        title = isDisputeSource(entry.reason)
          ? t('arec.h.disputedAuto', { source: t(`nrec.p.d.source.${entry.reason}`) })
          : t('arec.h.disputedBy');
        break;
      case 'call.recording.dispute.clear': title = t('arec.h.closed'); break;
      case 'call.recording.expired': title = t('arec.h.deleted'); break;
      default: title = t('arec.h.other');
    }
    rows.push({ key: entry.id, at, title, sub: quote ? `${who} · «${quote}»` : who });
  }
  return rows;
}

