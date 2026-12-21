import { Select } from 'antd';
import { GitCompareArrows, History } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { diffSections } from '../../../features/legalDocuments/lib/legalRules';
import type { LegalPublishEntry, LegalType, VersionRow } from '../../../features/legalDocuments/model/legalTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel } from '../../../shared/ui/Dialog/Dialog';
import { legalDocName } from './legalCatalog';
import { useLegalPdf } from './legalHooks';
import styles from './Legal.module.css';

export interface ComparePick {
  left: string | null;
  right: string | null;
}

/**
 * «Versiyalarni solishtirish» (holat 5): chap va o'ng versiya, «Faqat o‘zgarganlar» / «Hammasi», bo'limlar bo'yicha
 * matn. Matni ochiq versiyalar — joriy va versiyalar ro'yxati (taklif); ikkitasi bo'lmasa — halol izoh.
 */
export function LegalCompareDialog({ type, rows, pick, phone, onClose }: { type: LegalType; rows: readonly VersionRow[]; pick: ComparePick; phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const pdf = useLegalPdf();
  const withText = rows.filter((row) => row.text);
  const current = rows.find((row) => row.status === 'CURRENT') ?? null;
  const fallbackRight = current?.text ? current.version : withText[0]?.version ?? null;
  const [right, setRight] = useState(pick.right ?? fallbackRight);
  const rightIndex = withText.findIndex((row) => row.version === right);
  const [left, setLeft] = useState(pick.left ?? withText[rightIndex + 1]?.version ?? withText.find((row) => row.version !== right)?.version ?? null);
  const [all, setAll] = useState(false);
  const leftRow = withText.find((row) => row.version === left) ?? null;
  const rightRow = withText.find((row) => row.version === right) ?? null;
  const diff = leftRow?.text && rightRow?.text ? diffSections(leftRow.text.sections, rightRow.text.sections) : [];
  const shown = all ? diff : diff.filter((row) => row.kind !== 'SAME');
  const same = diff.filter((row) => row.kind === 'SAME').length;

  const period = (row: VersionRow) => {
    const from = row.from ? tashkentDay(row.from) : '—';
    if (row.status === 'SCHEDULED') return t('lgd.cmp.periodScheduled', { from });
    if (row.status === 'CURRENT') return t('lgd.cmp.periodCurrent', { from });
    return row.to ? t('lgd.cmp.period', { from, to: tashkentDay(row.to) }) : from;
  };
  const options = withText.map((row) => ({ value: row.version, label: t('lgd.cmp.option', { version: row.version }) }));

  const footer = (
    <>
      {current?.text ? (
        <button type="button" className={`${styles.button} ${styles.link}`} onClick={() => void pdf.download(type, current.version)} disabled={pdf.isBusy(type, current.version)}>
          {t('lgd.cmp.pdf', { version: current.version })}
        </button>
      ) : null}
      <DialogCancel onClick={onClose}>{t('lgd.cmp.close')}</DialogCancel>
    </>
  );

  return (
    <Dialog open title={t('lgd.cmp.title')} description={t(legalDocName(type))} icon={<GitCompareArrows />} tone="neutral" width={880} onClose={onClose} footer={footer} testId="legal-compare">
      {withText.length < 2 || !leftRow || !rightRow ? (
        <p className={styles.dlgText} data-testid="legal-compare-unavailable">{t('lgd.cmp.unavailable', { version: current?.version ?? withText[0]?.version ?? '—' })}</p>
      ) : (
        <div className={styles.dlgBody}>
          <div className={styles.cmpControls}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t('lgd.cmp.left')}</span>
              <Select className={styles.cmpSelect} value={left} options={options} onChange={setLeft} data-testid="legal-compare-left" />
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{t('lgd.cmp.right')}</span>
              <Select className={styles.cmpSelect} value={right} options={options} onChange={setRight} data-testid="legal-compare-right" />
            </label>
            <div className={styles.field}>
              <span className={styles.fieldLabel} id="lgd-cmp-show">{t('lgd.cmp.show')}</span>
              <div role="radiogroup" aria-labelledby="lgd-cmp-show" className={styles.segment}>
                <button type="button" role="radio" aria-checked={!all} className={styles.segmentItem} onClick={() => setAll(false)}>{t('lgd.cmp.changed')}</button>
                <button type="button" role="radio" aria-checked={all} className={styles.segmentItem} onClick={() => setAll(true)}>{t('lgd.cmp.all')}</button>
              </div>
            </div>
          </div>
          <div className={`${styles.cmpTable} ${phone ? styles.cmpPhone : ''}`}>
            <div className={styles.cmpHead}>
              <span>{t('lgd.cmp.section')}</span>
              <span className={styles.cmpHeadVersion}><strong>{t('lgd.cmp.option', { version: leftRow.version })}</strong>{period(leftRow)}</span>
              <span className={styles.cmpHeadVersion}><strong>{t('lgd.cmp.option', { version: rightRow.version })}</strong>{period(rightRow)}</span>
            </div>
            {shown.map((row) => (
              <div key={row.key} className={styles.cmpRow} data-testid="legal-compare-row">
                <span className={styles.cmpTitle}>
                  {row.title}
                  {row.kind !== 'SAME' ? <span className={styles.tag} data-kind={row.kind}>{t(row.kind === 'NEW' ? 'lgd.kind.NEW' : row.kind === 'REMOVED' ? 'lgd.kind.REMOVED' : 'lgd.kind.CHANGED')}</span> : null}
                </span>
                <span className={styles.cmpCell}>{row.left ?? <span className={styles.cmpMissing}>{t('lgd.cmp.notIn', { version: leftRow.version })}</span>}</span>
                <span className={styles.cmpCell} data-new={row.kind === 'NEW' || row.kind === 'CHANGED' ? '' : undefined}>
                  {row.right ?? <span className={styles.cmpMissing}>{t('lgd.cmp.removed', { version: rightRow.version })}</span>}
                </span>
              </div>
            ))}
          </div>
          <p className={styles.small}>{shown.length === 0 && !all ? t('lgd.cmp.noChanges') : same && !all ? t('lgd.cmp.same', { count: same }) : null}</p>
        </div>
      )}
    </Dialog>
  );
}

/**
 * «Audit jurnali» havolasi: e'lonlar (`legal.document.publish`) — kim, qachon, qaysi versiya, eski → yangi. Eski versiya
 * — audit `meta.fromVersion` (taklif) yoki shu turdagi oldingi e'lon yozuvi; ikkalasi ham bo'lmasa — faqat yangi.
 */
export function LegalAuditDialog({ entries, onClose }: { entries: readonly LegalPublishEntry[]; onClose: () => void }) {
  const { t } = useTranslation();
  const sorted = [...entries].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const fromOf = (entry: LegalPublishEntry, index: number) => entry.fromVersion ?? sorted.slice(index + 1).find((item) => item.type === entry.type)?.version ?? null;
  const footer = (
    <>
      <Link to="/admin/audit-logs?action=legal.document.publish" className={`${styles.button} ${styles.link}`} onClick={onClose}>{t('lgd.audit.open')}</Link>
      <DialogCancel onClick={onClose}>{t('lgd.audit.close')}</DialogCancel>
    </>
  );
  return (
    <Dialog open title={t('lgd.audit.title')} description={t('lgd.audit.desc')} icon={<History />} tone="neutral" width={560} onClose={onClose} footer={footer} testId="legal-audit">
      {sorted.length === 0 ? <p className={styles.dlgText}>{t('lgd.audit.empty')}</p> : (
        <ul className={styles.dlgList}>
          {sorted.map((entry, index) => {
            const from = fromOf(entry, index);
            return (
              <li key={entry.id || `${entry.type}@${entry.version}`} className={styles.auditItem} data-testid="legal-audit-row">
                <span className={styles.auditTop}>
                  {t(legalDocName(entry.type))}:
                  {from ? <span className={styles.delta}>{t('lgd.audit.change', { from, to: entry.version })}</span> : <span className={styles.delta}>{t('lgd.audit.version', { version: entry.version })}</span>}
                </span>
                <span className={styles.auditMeta}>
                  {t('lgd.audit.meta', { at: tashkentDateTime(entry.publishedAt), who: shortOptionalName(entry.actorName) ?? '—' })}
                  {' · '}
                  {entry.effectiveAt ? t('lgd.audit.effAt', { at: tashkentDateTime(entry.effectiveAt) }) : t('lgd.audit.effNow')}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
