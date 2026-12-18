import { History, Lock, Pencil } from 'lucide-react';
import type { ReactNode } from 'react';
import type { SettingHistoryEntry } from '../../../features/platformSettings/lib/settingsHistory';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import type { SettingsLayout } from '../components/FraudSection';
import base from '../components/FraudSection.module.css';
import styles from './PlatformSettings.module.css';

/**
 * Sozlama kartasining sarlavhasi (superadmin-sozlama-narx / -qoidalar): nom, izoh, «Amalda: 28.11.2026 dan ·
 * Akmal S.», «O‘zgarishlar tarixi», «O‘zgartirish» (superadmin) yoki qulf (admin), tahrirda — «Tahrirlanmoqda».
 * Dizayn bo'yicha: desktop — hammasi o'ngda bir qatorda; planshet — «Amalda» izoh ostida, «Tarix» va «O‘zgartirish»
 * o'ngda; telefon — «Amalda» qatori, ostida «O‘zgartirish» (yoki qulf) va «Tarix» (.planshet / .mobil taxtalari).
 */
export function SettingsCardHead({ id, title, description, layout, inEffect, historyLabel, onHistory, onEdit, editing, readOnly, lockText, extra, phoneBar = false }: {
  id: string;
  title: string;
  description: ReactNode;
  layout: SettingsLayout;
  inEffect: SettingHistoryEntry | null;
  /** «O‘zgarishlar tarixi» yoki qisqa «Tarix». */
  historyLabel: string;
  onHistory: (() => void) | null;
  onEdit: (() => void) | null;
  editing: boolean;
  readOnly: boolean;
  /** Qulf yorlig'i rolga qaramay (qiymatlar paneldan o'zgartirilmaydi): «Faqat ko‘rish». Yo'q bo'lsa — `readOnly` da «Faqat superadmin o‘zgartiradi». */
  lockText?: string;
  extra?: ReactNode;
  /** Telefonda «Tarix» va «O‘zgartirish» pastki panelda (narx kalkulyatori) — sarlavhada chiqmaydi. */
  phoneBar?: boolean;
}) {
  const { t } = useTranslation();
  const large = layout !== 'desktop';
  const effect = inEffect ? (
    <span className={base.inEffect} data-testid={`${id}-in-effect`}>
      {t('fs.inEffect')} <strong>{tashkentDay(inEffect.effectiveFrom)}</strong> {t('fs.inEffectBy', { name: shortOptionalName(inEffect.actorName) ?? '—' })}
    </span>
  ) : null;
  const history = onHistory ? (
    <button type="button" className={`${base.button} ${base.link} ${large ? base.large : ''}`} onClick={onHistory} data-testid={`${id}-history`}>
      <History aria-hidden />{historyLabel}
    </button>
  ) : null;
  const edit = onEdit ? (
    <button type="button" className={`${base.button} ${base.secondary} ${large ? base.large : ''}`} onClick={onEdit} data-testid={`${id}-edit`}>
      <Pencil aria-hidden />{t('fs.edit')}
    </button>
  ) : null;
  const badge = editing ? <span className={base.badgeEdit}><Pencil aria-hidden />{t('fs.editing')}</span> : null;
  const lock = readOnly || lockText ? <span className={base.badgeLock} data-testid={`${id}-read-only`}><Lock aria-hidden />{lockText ?? t('fs.readOnly')}</span> : null;

  let actions: ReactNode = null;
  let meta: ReactNode = null;
  if (layout === 'desktop') actions = editing ? <>{effect}{badge}</> : <>{effect}{history}{edit}{lock}</>;
  else if (layout === 'tablet') {
    actions = editing || (!history && !edit && !lock) ? null : <>{history}{edit}{lock}</>;
    meta = editing ? <>{effect}{badge}</> : effect;
  } else if (editing) meta = badge;
  else {
    // Narx kalkulyatorida (phoneBar) «Tarix» va «O‘zgartirish» pastki panelda — qatorda faqat qulf qoladi.
    const buttons = phoneBar ? lock : (edit || lock || history) ? <>{edit}{lock}{history}</> : null;
    meta = <>{effect}{buttons ? <span className={styles.headButtons}>{buttons}</span> : null}</>;
  }

  return (
    <div className={base.head}>
      <div className={base.headText}>
        <div className={base.titleRow}><h2 id={`${id}-title`} className={base.title}>{title}</h2>{extra}</div>
        <p className={base.desc}>{description}</p>
        {meta ? <div className={base.meta}>{meta}</div> : null}
      </div>
      {actions ? <div className={base.headActions}>{actions}</div> : null}
    </div>
  );
}
