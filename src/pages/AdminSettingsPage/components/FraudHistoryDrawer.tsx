import { Drawer } from 'antd';
import { CalendarClock, History, X } from 'lucide-react';
import { initialsOf, type FraudHistoryEntry } from '../../../features/fraudSettings/lib/fraudRules';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Delta } from './FraudBits';
import { useRuleText } from './useRuleText';
import styles from './FraudSection.module.css';

/**
 * «O‘zgarishlar tarixi» (P-SA1 narx 8): o'ngdan 480 px; yozuvda kim, qachon, qaysi qoidalar, Oldin → Keyin,
 * kuchga kirish vaqti va izoh; rejalashtirilgani tepada. Telefonda — to'liq ekran.
 */
export function FraudHistoryDrawer({ open, entries, onClose }: { open: boolean; entries: FraudHistoryEntry[]; onClose: () => void }) {
  const { t } = useTranslation();
  const text = useRuleText();
  const joined = (entry: FraudHistoryEntry, value: (change: FraudHistoryEntry['changes'][number]) => number | null) =>
    entry.changes.map((change) => text(change, value(change))).join(' · ');

  const note = (entry: FraudHistoryEntry) => {
    const comment = entry.comment ? t('fs.sch.comment', { comment: entry.comment }) : null;
    if (entry.immediate) return [t('fs.hist.immediate'), comment].filter(Boolean).join(' · ');
    const at = tashkentDateTime(entry.effectiveFrom);
    return [t(entry.scheduled ? 'fs.hist.effective' : 'fs.hist.effectivePast', { at }), comment].filter(Boolean).join(' · ');
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="min(480px, 100vw)"
      closable={false}
      rootClassName={styles.drawer}
      aria-labelledby="fraud-history-title"
      footer={<p className={styles.drawerFoot}>{t('fs.hist.footer')}</p>}
    >
      <div className={styles.drawerHead}>
        <span className={styles.drawerIcon} aria-hidden><History /></span>
        <div className={styles.drawerTitle}>
          <h3 id="fraud-history-title">{t('fs.hist.title')}</h3>
          <p>{t('fs.title')}</p>
        </div>
        <button type="button" className={styles.drawerClose} aria-label={t('dialog.close')} title={t('dialog.close')} onClick={onClose}><X aria-hidden /></button>
      </div>
      <div className={styles.drawerBody} data-testid="fraud-history">
        {entries.length === 0 ? <p className={styles.drawerEmpty}>{t('fs.hint.noChange')}</p> : null}
        <ol className={styles.history}>
          {entries.map((entry) => {
            const labels = entry.changes.map((change) => t(change.spec.label)).join(' · ');
            return (
              <li key={entry.id} className={styles.historyItem}>
                <span className={styles.avatar} aria-hidden>{entry.system ? <History size={16} /> : initialsOf(entry.changedByName)}</span>
                <div className={styles.historyBody}>
                  <div className={styles.historyHead}>
                    <span className={styles.historyName}>{entry.system ? t('fs.hist.system') : shortOptionalName(entry.changedByName) ?? '—'}</span>
                    <span className={styles.historyTime}>{tashkentDateTime(entry.createdAt)}</span>
                    {entry.scheduled ? (
                      <span className={styles.historyBadge}><span className={styles.badgeEdit}><CalendarClock aria-hidden />{t('fs.hist.scheduled')}</span></span>
                    ) : null}
                  </div>
                  <p className={styles.historyLabels}>{entry.initial ? t('fs.hist.initial', { labels }) : labels}</p>
                  <p className={styles.historyDelta}>
                    <Delta before={entry.initial ? '—' : joined(entry, (change) => change.before)} after={joined(entry, (change) => change.after)} />
                  </p>
                  <p className={styles.historyNote}>{note(entry)}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </Drawer>
  );
}
