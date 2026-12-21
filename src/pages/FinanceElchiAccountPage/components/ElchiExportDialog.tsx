import { Download } from 'lucide-react';
import { useState } from 'react';
import type { ExportFormat } from '../../../features/financeAccounts/api/accountsApi';
import { accountStyles as styles } from '../../../features/financeAccounts/ui/helpers';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog } from '../../../shared/ui/Dialog/Dialog';

interface ExportProps {
  parcels: number | null;
  busy: boolean;
  onClose: () => void;
  onDownload: (format: ExportFormat) => void;
}

/**
 * «Eksport — Elchi’dagi pul» (holatlar «Eksport»): format, ro'yxat hajmi, ustunlar va izoh (mijoz ismi va telefoni
 * yo'q, audit). Telefonda pastdan varaq (Dialog o'zi).
 */
export function ElchiExportDialog({ parcels, busy, onClose, onDownload }: ExportProps) {
  const { t } = useTranslation();
  const [format, setFormat] = useState<ExportFormat>('csv');
  return (
    <Dialog
      open
      title={t('fac.elchi.export.title')}
      description={t('fac.elchi.export.asOf', { at: tashkentDateTime() })}
      icon={<Download />}
      onClose={onClose}
      testId="fac-elchi-export"
      footer={(
        <>
          <button type="button" className={styles.button} onClick={onClose}>{t('fac.cancel')}</button>
          <button type="button" className={styles.button} data-variant="primary" disabled={busy} onClick={() => onDownload(format)}>
            <Download aria-hidden />
            {t('fac.elchi.export.download')}
          </button>
        </>
      )}
    >
      <div className={styles.dialogBody}>
        <fieldset style={{ margin: 0, padding: 0, border: 0 }}>
          <legend className={styles.label} style={{ marginBottom: 8 }}>{t('fac.elchi.export.format')}</legend>
          <div className={styles.formatRow}>
            {(['csv', 'pdf'] as const).map((value) => (
              <label key={value} className={styles.radio}>
                <input type="radio" name="fac-elchi-format" value={value} checked={format === value} onChange={() => setFormat(value)} />
                {value.toUpperCase()}
              </label>
            ))}
          </div>
        </fieldset>
        <div className={styles.dialogMeta}>
          <span>{t('fac.elchi.export.list')}</span>
          <strong>{parcels == null ? '—' : t('fac.elchi.export.parcels', { count: parcels })}</strong>
        </div>
        <div>
          <p className={styles.label}>{t('fac.elchi.export.columns')}</p>
          <ul className={styles.dialogList}>
            <li>{t('fac.elchi.export.col1')}</li>
            <li>{t('fac.elchi.export.col2')}</li>
            <li>{t('fac.elchi.export.col3')}</li>
            <li>{t('fac.elchi.export.col4')}</li>
          </ul>
        </div>
        <p className={styles.dialogNote}>{t('fac.elchi.export.note')}</p>
      </div>
    </Dialog>
  );
}
