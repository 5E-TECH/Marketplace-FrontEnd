import { useTranslation } from '../../i18n/useTranslation';
import { Badge } from '../Badge/Badge';
import { isKnownStatus, statusEntry, statusKey, TONE_ICON, type StatusCode, type StatusFamily } from './statusConfig';

interface StatusBadgeProps<F extends StatusFamily> {
  family: F;
  code: StatusCode<F>;
  /** Maslahat matni boshi: «Lid holati» → «Lid holati: Bronda». */
  titlePrefix?: string;
}

/**
 * Holat belgisi oila va kod bo'yicha: rang, ikonka va nom bitta jadvaldan (komponentlar-E §1, §33).
 * Jadvalda yo'q kod (eski backend holati — `PAID`, `FULFILLED`; yoki keyin qo'shilgani) — neytral «Noma’lum holat»:
 * bitta belgi butun sahifani yiqitmaydi.
 */
export function StatusBadge<F extends StatusFamily>({ family, code, titlePrefix }: StatusBadgeProps<F>) {
  const { t } = useTranslation();
  const entry = statusEntry(family, code);
  const label = isKnownStatus(family, code) ? t(statusKey(family, code)) : t('status.unknown');
  return (
    <Badge tone={entry.tone} icon={entry.icon ?? TONE_ICON[entry.tone]} title={titlePrefix ? `${titlePrefix}: ${label}` : undefined}>
      {label}
    </Badge>
  );
}
