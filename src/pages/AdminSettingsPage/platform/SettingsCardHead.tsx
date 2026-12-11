import { History, Lock, Pencil } from 'lucide-react';
import type { ReactNode } from 'react';
import type { SettingHistoryEntry } from '../../../features/platformSettings/lib/settingsHistory';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import type { SettingsLayout } from '../components/FraudSection';
import base from '../components/FraudSection.module.css';

/**
 * Sozlama kartasining sarlavhasi (superadmin-sozlama-narx / -qoidalar): nom, izoh, «Amalda: 28.11.2026 dan ·
 * Akmal S.», «O‘zgarishlar tarixi», «O‘zgartirish» (superadmin) yoki qulf (admin), tahrirda — «Tahrirlanmoqda».
 * Planshet va telefonda amallar sarlavha ostiga tushadi (FE-21 naqshi).
 */
export function SettingsCardHead({ id, title, description, layout, inEffect, historyLabel, onHistory, onEdit, editing, readOnly, extra, phoneBar = false }: {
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
  const lock = readOnly ? <span className={base.badgeLock} data-testid={`${id}-read-only`}><Lock aria-hidden />{t('fs.readOnly')}</span> : null;

  let actions: ReactNode = null;
  let meta: ReactNode = null;
  if (layout === 'desktop') actions = editing ? <>{effect}{badge}</> : <>{effect}{history}{edit}{lock}</>;
  else if (layout === 'tablet') {
    actions = editing ? null : edit;
    meta = editing ? <>{effect}{badge}</> : <>{effect}{history}{lock}</>;
  } else meta = editing ? badge : <>{effect}{phoneBar ? null : history}{phoneBar ? null : edit}{lock}</>;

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
