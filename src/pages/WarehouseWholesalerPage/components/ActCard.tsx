import { Ban, Check, CircleCheck, Clock, FileCheck, Printer, Upload, UserCheck } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import { actTotals } from '../../../features/returns/lib/handoverRules';
import type { WholesalerAct } from '../../../features/returns/model/returnTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import shared from '../../WarehousePickingPage/WarehousePickingPage.module.css';
import { NoticeBox } from '../../WarehouseReturnsPage/components/ScanNotice';
import styles from '../WarehouseWholesalerPage.module.css';
import { ActLines } from './ActLines';

export type ActMode = 'awaiting' | 'scanning' | 'handed';

const clock = (iso: string) => tashkentClock(Date.parse(iso));

/** Akt bosqichlari: akt tayyor → vakil keldi → ikki imzo → qoldiqdan chiqdi. */
function Steps({ act, mode }: { act: WholesalerAct; mode: ActMode }) {
  const { t } = useTranslation();
  const total = actTotals(act.lines).quantity;
  const handed = mode === 'handed';
  const steps: Array<{ title: string; sub: string; state: 'done' | 'current' | 'todo' }> = [
    { title: t('owh.step.ready'), sub: t('owh.step.readySub', { time: clock(act.createdAt) }), state: 'done' },
    { title: t('owh.step.arrived'), sub: t('owh.step.arrivedSub'), state: handed ? 'done' : 'current' },
    { title: t('owh.step.signed'), sub: t('owh.step.signedSub'), state: handed ? 'done' : 'todo' },
    { title: t('owh.step.out'), sub: [t('owh.step.outSub', { count: total }), handed && act.handedAt ? clock(act.handedAt) : null].filter(Boolean).join(' · '), state: handed ? 'done' : 'todo' },
  ];
  return (
    <ol className={styles.steps} aria-label={t('owh.step.aria')}>
      {steps.map((step) => (
        <li key={step.title} data-state={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
          <span className={styles.stepDot}>{step.state === 'done' ? <Check aria-hidden /> : null}</span>
          <span className={styles.stepText}>
            <span>{step.title}</span>
            <span>{step.sub}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Placeholder({ children }: { children: ReactNode }) {
  return <span className={shared.muted}>{children}</span>;
}

/** Olib ketish kuni: qaytarib olish qatorlaridagi eng erta `pickupDate` (brakda yo'q — kulrang). */
const pickupOf = (act: WholesalerAct) => act.lines.map((line) => line.pickupDate).filter((day): day is string => Boolean(day)).sort()[0] ?? null;

/**
 * Topshirish akti kartasi (ombor-optovikka): imzo kutilmoqda → vakil keldi (skan) → topshirildi.
 * Vakil ismi va ishonchnomasi skan rejimida yoziladi; brak joyi — TZ’da yo‘q (kulrang). Vakilga topshirish va imzoli
 * skan — faqat omborchi va superadmin (`canHandOver`); akt tuzish, chop etish va bekor qilish — admin ham.
 */
export function ActCard({ act, mode, phone, progress, representative, proxyNo, nameError, canHandOver, onRepresentative, onProxy, onStart, onPrint, onCancel, onUpload, uploading, actions }: {
  act: WholesalerAct;
  mode: ActMode;
  phone: boolean;
  progress?: readonly number[];
  representative: string;
  proxyNo: string;
  nameError: boolean;
  canHandOver: boolean;
  onRepresentative: (value: string) => void;
  onProxy: (value: string) => void;
  onStart: () => void;
  onPrint: () => void;
  onCancel?: () => void;
  onUpload: (file: File) => void;
  uploading: boolean;
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const nameId = useId();
  const proxyId = useId();
  const errorId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const totals = actTotals(act.lines);
  const pickup = pickupOf(act);
  const headingId = `act-${act.id}`;
  const badge = mode === 'handed'
    ? <Badge tone="success" icon={CircleCheck}>{t('owh.act.handed')}</Badge>
    : mode === 'scanning' ? <Badge tone="info" icon={UserCheck}>{t('owh.act.arrived')}</Badge>
      : <Badge tone="warning" icon={Clock}>{t('owh.act.awaiting')}</Badge>;
  const sub = mode === 'handed' && act.handedAt
    ? t('owh.act.handedSub', { at: tashkentDateTime(act.handedAt), by: act.handedBy ?? '—' })
    : t('owh.act.printedSub', { at: tashkentDateTime(act.createdAt), by: act.createdBy ?? '—' });

  return (
    <section className={shared.card} aria-labelledby={headingId} data-testid="wholesaler-act" data-mode={mode}>
      <div className={shared.cardHead}>
        <div className={shared.cardTitle}>
          <h2 id={headingId}>{t('owh.act.title', { id: act.id, wholesaler: act.wholesalerName })}</h2>
          <span>{sub}</span>
        </div>
        <div className={shared.chips}>{badge}</div>
      </div>

      <Steps act={act} mode={mode} />

      {mode === 'scanning' ? (
        <div className={styles.fields}>
          <div>
            <label htmlFor={nameId} className={styles.fieldLabel}>{t('owh.rep.name')} <span aria-hidden className={styles.required}>*</span></label>
            <input
              id={nameId}
              className={styles.input}
              value={representative}
              maxLength={120}
              placeholder={t('owh.rep.namePlaceholder')}
              aria-required
              aria-invalid={nameError || undefined}
              aria-describedby={nameError ? errorId : undefined}
              onChange={(event) => onRepresentative(event.target.value)}
              data-testid="wholesaler-rep"
            />
            {nameError ? <p id={errorId} className={styles.fieldError}>{t('owh.rep.nameError')}</p> : null}
          </div>
          <div>
            <label htmlFor={proxyId} className={styles.fieldLabel}>{t('owh.rep.proxy')}</label>
            <input id={proxyId} className={styles.input} value={proxyNo} maxLength={60} placeholder={t('owh.rep.proxyPlaceholder')} onChange={(event) => onProxy(event.target.value)} data-testid="wholesaler-proxy" />
          </div>
        </div>
      ) : null}

      <ActLines lines={act.lines} caption={t('owh.act.caption', { id: act.id })} progress={mode === 'awaiting' ? undefined : progress} phone={phone} />

      {mode === 'handed' ? (
        <NoticeBox tone="success" icon={<CircleCheck aria-hidden />} title={t('owh.handed.title', { time: act.handedAt ? clock(act.handedAt) : '—' })} role="status">
          {act.lotReturnQuantity > 0
            ? t('owh.handed.textMixed', { defect: act.defectQuantity, lot: act.lotReturnQuantity })
            : t('owh.handed.text', { count: totals.quantity })}
        </NoticeBox>
      ) : (
        <div className={styles.total}>
          <span>{t('owh.total', { count: totals.quantity, products: totals.products })}</span>
          <span>{t('owh.totalNote')}</span>
        </div>
      )}

      {mode === 'awaiting' ? (
        <div className={styles.factsBox}>
          <dl className={shared.facts}>
            <div><dt>{t('owh.fact.to')}</dt><dd>{t('owh.fact.toValue', { wholesaler: act.wholesalerName })}</dd></div>
            <div><dt>{t('owh.fact.rep')}</dt><dd><Placeholder>{t('owh.fact.repTbd')}</Placeholder> {t('owh.fact.proxy')} <Placeholder>{t('owh.fact.proxyTbd')}</Placeholder></dd></div>
            <div><dt>{t('owh.fact.place')}</dt><dd><Placeholder>{t('owh.fact.placeTbd')}</Placeholder></dd></div>
            <div><dt>{t('owh.fact.deadline')}</dt><dd>{pickup ? tashkentDay(`${pickup}T12:00:00+05:00`) : <Placeholder>{t('owh.fact.deadlineTbd')}</Placeholder>}</dd></div>
          </dl>
        </div>
      ) : null}

      {mode === 'awaiting' ? (
        <div className={styles.actions}>
          {phone || !canHandOver ? null : (
            <button type="button" className={shared.primary} data-size="large" onClick={onStart} data-testid="wholesaler-start">
              <UserCheck aria-hidden />{t('owh.act.start')}
            </button>
          )}
          <button type="button" className={shared.secondary} onClick={onPrint} data-wide-phone={phone || undefined}>
            <Printer aria-hidden />{t('owh.act.print')}
          </button>
          {onCancel ? (
            <button type="button" className={shared.linkButton} data-touch onClick={onCancel} data-testid="wholesaler-cancel-act">
              <Ban aria-hidden />{t('owh.cancel.open')}
            </button>
          ) : null}
          <p>{canHandOver ? t('owh.act.printed', { time: clock(act.createdAt), by: act.createdBy ?? '—' }) : t('owh.act.adminHint')}</p>
        </div>
      ) : null}

      {mode === 'scanning' ? actions : null}

      {mode === 'handed' ? (
        <div className={styles.actions}>
          {act.signedScan ? (
            <p className={styles.signedScan} data-testid="wholesaler-signed-scan">
              <FileCheck aria-hidden />{t('owh.handed.scanDone', { name: act.signedScan.fileName, at: act.signedScan.uploadedAt ? tashkentDateTime(act.signedScan.uploadedAt) : '—' })}
            </p>
          ) : canHandOver ? (
            <>
              <button type="button" className={shared.secondary} onClick={() => fileRef.current?.click()} disabled={uploading} data-testid="wholesaler-upload">
                <Upload aria-hidden />{uploading ? t('owh.handed.uploading') : t('owh.handed.upload')}
              </button>
              {/* Backend fayl turini tarkibidan tekshiradi: faqat PDF, JPG, PNG; 10 MB gacha. */}
              <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className={shared.visuallyHidden} tabIndex={-1} aria-hidden data-testid="wholesaler-upload-input" onChange={(event) => { const file = event.target.files?.[0]; if (file) onUpload(file); event.target.value = ''; }} />
            </>
          ) : null}
          <button type="button" className={shared.linkButton} data-touch onClick={onPrint}><Printer aria-hidden />{t('owh.act.print')}</button>
        </div>
      ) : null}
    </section>
  );
}
