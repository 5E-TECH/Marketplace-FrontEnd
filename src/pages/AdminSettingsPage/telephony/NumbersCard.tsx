import { Dropdown } from 'antd';
import { Ellipsis, Info, PhoneCall, PhoneOff, Plus, Repeat, ShieldAlert, ShieldCheck, Trash2, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { usePhoneNumbersQuery, usePhoneNumberSettingQuery } from '../../../features/telephony/api/telephonyQueries';
import { numberView, rateText, type NumberView } from '../../../features/telephony/lib/telephonyRules';
import type { PhoneNumber, PhoneNumberSetting } from '../../../features/telephony/model/telephonyTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../../shared/lib/phone';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import type { SettingsLayout } from '../components/FraudSection';
import base from '../components/FraudSection.module.css';
import { LoadError, LoadingRow } from '../platform/SettingsParts';
import { AddNumberDialog, NumberActionDialog, type NotePlacement, type NumberAction } from './NumberDialogs';
import styles from './Telephony.module.css';

const VIEW_BADGE: Record<NumberView, { tone: BadgeTone; icon: LucideIcon | null; key: TranslationKey }> = {
  active: { tone: 'success', icon: null, key: 'tlf.state.active' },
  low: { tone: 'warning', icon: TriangleAlert, key: 'tlf.state.low' },
  spam: { tone: 'danger', icon: ShieldAlert, key: 'tlf.state.spam' },
  inactive: { tone: 'neutral', icon: PhoneOff, key: 'tlf.state.inactive' },
  replaced: { tone: 'info', icon: Repeat, key: 'tlf.state.replaced' },
};

/** Qatordagi amallar: almashtirilgan raqam o'zgartirilmaydi (backend 409) — menyu yo'q. */
function actionsOf(number: PhoneNumber): NumberAction[] {
  if (number.status === 'REPLACED') return [];
  return [
    number.spam ? 'unspam' : 'spam',
    number.status === 'INACTIVE' ? 'enable' : 'disable',
    'replace',
    'delete',
  ];
}

const ACTION_ICON: Record<NumberAction, LucideIcon> = {
  spam: ShieldAlert,
  unspam: ShieldCheck,
  disable: PhoneOff,
  enable: PhoneCall,
  replace: Repeat,
  delete: Trash2,
};

function RowMenu({ number, large, onAction }: { number: PhoneNumber; large: boolean; onAction: (action: NumberAction) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const actions = actionsOf(number);
  if (!actions.length) return null;
  const label = t('tlf.n.menu', { number: formatUzPhone(number.number) });
  const items = actions.flatMap((action) => {
    const Icon = ACTION_ICON[action];
    const item = { key: action, icon: <Icon aria-hidden />, danger: action === 'delete', label: t(`tlf.n.act.${action}` as TranslationKey) };
    return action === 'delete' ? [{ type: 'divider' as const }, item] : [item];
  });
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      open={open}
      onOpenChange={setOpen}
      menu={{
        items,
        onClick: ({ key }) => {
          setOpen(false);
          // Menyu yopilgach oyna ochiladi — aks holda birinchi Escape menyuga ketadi.
          window.setTimeout(() => onAction(key as NumberAction));
        },
      }}
    >
      <button type="button" className={`${styles.iconButton} ${large ? styles.iconButtonLarge : ''}`} aria-label={label} title={label} aria-expanded={open} data-testid="tlf-row-menu">
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}

/** Holat belgisi va izohi: spam sababi (avtomatik/admin), almashtirish xatosi, «keyingi tekshiruvda spam bo‘ladi», yangi raqam. */
function StateCell({ number, setting }: { number: PhoneNumber; setting: PhoneNumberSetting | null }) {
  const { t } = useTranslation();
  const view = numberView(number, setting);
  const badge = VIEW_BADGE[view];
  const notes: Array<{ text: string; tone?: 'danger' }> = [];
  if (number.spam) {
    const auto = number.spam.source === 'AUTO';
    notes.push({
      text: number.spam.reason
        ? t(auto ? 'tlf.n.spamAuto' : 'tlf.n.spamAdmin', { reason: number.spam.reason })
        : t(auto ? 'tlf.n.spamAutoNoReason' : 'tlf.n.spamAdminNoReason'),
    });
    notes.push({ text: tashkentDateTime(number.spam.at) });
  }
  if (view === 'low') notes.push({ text: t('tlf.n.lowHint') });
  if (number.replacedBy) notes.push({ text: t('tlf.state.replacedBy', { number: formatUzPhone(number.replacedBy) }) });
  if (number.replaceError && number.status !== 'REPLACED') notes.push({ text: t('tlf.n.replaceError', { error: number.replaceError }), tone: 'danger' });
  return (
    <div className={styles.stateCell}>
      <Badge tone={badge.tone} icon={badge.icon} testId={`tlf-number-state-${view}`}>{t(badge.key)}</Badge>
      {notes.map((note) => <span key={note.text} className={styles.stateNote} data-tone={note.tone}>{note.text}</span>)}
    </div>
  );
}

function RateCell({ number, setting }: { number: PhoneNumber; setting: PhoneNumberSetting | null }) {
  const { t } = useTranslation();
  const low = numberView(number, setting) === 'low' || (number.spam?.source === 'AUTO' && number.status !== 'REPLACED');
  return (
    <span className={styles.rate} data-danger={low || undefined}>
      <span className={styles.rateMain} data-testid="tlf-number-rate">{rateText(number.stats.answerRate)}</span>
      <span className={styles.sub}>{number.stats.answered} / {number.stats.reached}</span>
      {setting ? <span className={styles.sub}>{t('tlf.n.rateSub', { days: setting.windowDays })}</span> : null}
    </span>
  );
}

function CheckCell({ number }: { number: PhoneNumber }) {
  const { t } = useTranslation();
  if (!number.lastCheck) return <span className={styles.sub}>{t('tlf.n.never')}</span>;
  return (
    <span className={styles.numberCell}>
      <span>{rateText(number.lastCheck.answerRate)}</span>
      <span className={styles.sub}>{t('tlf.n.checkSub', { date: tashkentDay(number.lastCheck.at), reached: number.lastCheck.reached })}</span>
    </span>
  );
}

/**
 * «Chiquvchi raqamlar» (TEL-1, TEL-6): to'plamdagi raqamlar — holat, javob foizi (sozlamadagi davr), oxirgi kunlik
 * tekshiruv va oxirgi qo'ng'iroq. Admin va superadmin raqam qo'shadi, spam belgilaydi, o'chiradi, almashtiradi.
 */
export function NumbersCard({ layout }: { layout: SettingsLayout }) {
  const { t } = useTranslation();
  const [showReplaced, setShowReplaced] = useState(false);
  const query = usePhoneNumbersQuery(showReplaced);
  const setting = usePhoneNumberSettingQuery().data ?? null;
  const [adding, setAdding] = useState(false);
  const [acting, setActing] = useState<{ action: NumberAction; number: PhoneNumber } | null>(null);
  const phone = layout === 'phone';
  const large = layout !== 'desktop';
  const placement: NotePlacement = phone ? 'top' : 'bottomRight';
  const list = query.data;

  const addButton = (
    <button type="button" className={`${base.button} ${base.secondary} ${large ? base.large : ''}`} onClick={() => setAdding(true)} data-testid="tlf-add">
      <Plus aria-hidden />{t('tlf.n.add')}
    </button>
  );
  const meta = (
    <span className={styles.headMeta}>
      {list ? <span data-testid="tlf-usable">{t('tlf.n.usable', { count: list.usable })}</span> : null}
      <label className={styles.toggle}>
        <input type="checkbox" checked={showReplaced} onChange={(event) => setShowReplaced(event.target.checked)} data-testid="tlf-show-replaced" />
        {t('tlf.n.showReplaced')}
      </label>
    </span>
  );

  let body: ReactNode;
  if (query.isPending) body = <LoadingRow />;
  else if (!list) body = <LoadError error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} />;
  else if (!list.items.length) {
    body = (
      <div className={styles.empty} data-testid="tlf-numbers-empty">
        <span className={styles.emptyIcon} aria-hidden><PhoneCall /></span>
        <p className={styles.emptyTitle}>{t('tlf.n.empty')}</p>
        <p className={styles.emptyText}>{t('tlf.n.emptyText')}</p>
      </div>
    );
  } else if (phone) {
    body = (
      <ul className={styles.cards} data-testid="tlf-numbers">
        {list.items.map((number) => (
          <li key={number.id} data-testid="tlf-number" data-number={number.number}>
            <div className={styles.cardHead}>
              <span className={styles.numberCell}>
                <span className={styles.number}>{formatUzPhone(number.number)}</span>
                <span className={styles.sub}>{[number.provider, t('tlf.n.added', { date: tashkentDay(number.createdAt) })].filter(Boolean).join(' · ')}</span>
              </span>
              <RowMenu number={number} large onAction={(action) => setActing({ action, number })} />
            </div>
            <StateCell number={number} setting={setting} />
            <span className={styles.sub}>
              {t('tlf.n.phoneRate', { rate: rateText(number.stats.answerRate), sub: `${number.stats.answered} / ${number.stats.reached}` })}
            </span>
            <span className={styles.sub}>{t('tlf.n.phoneUsed', { when: number.lastUsedAt ? tashkentDateTime(number.lastUsedAt) : t('tlf.n.never') })}</span>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className={styles.tableWrap}>
        <table className={styles.table} data-testid="tlf-numbers">
          <caption>{t('tlf.n.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('tlf.n.col.number')}</th>
              <th scope="col">{t('tlf.n.col.state')}</th>
              <th scope="col" data-num>{t('tlf.n.col.rate')}</th>
              <th scope="col">{t('tlf.n.col.check')}</th>
              <th scope="col">{t('tlf.n.col.used')}</th>
              <th scope="col" className={styles.actionsCell}><span className={base.srOnly}>{t('tlf.n.col.actions')}</span></th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((number) => (
              <tr key={number.id} data-testid="tlf-number" data-number={number.number} data-dim={number.status === 'REPLACED' || undefined}>
                <td>
                  <span className={styles.numberCell}>
                    <span className={styles.number}>{formatUzPhone(number.number)}</span>
                    <span className={styles.sub}>{[number.provider, t('tlf.n.added', { date: tashkentDay(number.createdAt) })].filter(Boolean).join(' · ')}</span>
                  </span>
                </td>
                <td><StateCell number={number} setting={setting} /></td>
                <td data-num><RateCell number={number} setting={setting} /></td>
                <td><CheckCell number={number} /></td>
                <td>{number.lastUsedAt ? <span className={styles.sub}>{tashkentDateTime(number.lastUsedAt)}</span> : <span className={styles.sub}>{t('tlf.n.never')}</span>}</td>
                <td className={styles.actionsCell}><RowMenu number={number} large={false} onAction={(action) => setActing({ action, number })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className={base.card} data-layout={layout} aria-labelledby="tlf-numbers-title" data-testid="tlf-numbers-card">
      <div className={base.head}>
        <div className={base.headText}>
          <div className={base.titleRow}><h2 id="tlf-numbers-title" className={base.title}>{t('tlf.n.title')}</h2></div>
          <p className={base.desc}>{t('tlf.n.desc')}</p>
          <div className={base.meta}>{meta}</div>
        </div>
        <div className={base.headActions}>{addButton}</div>
      </div>
      {list && !list.replacementEnabled ? (
        <p className={styles.notice} data-testid="tlf-no-replacement"><Info aria-hidden /><span>{t('tlf.n.noReplacement')}</span></p>
      ) : null}
      {list && list.items.length > 0 && list.usable === 0 ? (
        <p className={styles.notice} data-tone="warning" data-testid="tlf-no-usable"><TriangleAlert aria-hidden /><span>{t('tlf.n.noUsable')}</span></p>
      ) : null}
      {body}
      {adding ? <AddNumberDialog placement={placement} onClose={() => setAdding(false)} /> : null}
      {acting ? (
        <NumberActionDialog
          action={acting.action}
          number={acting.number}
          replacementEnabled={list?.replacementEnabled ?? false}
          placement={placement}
          onClose={() => setActing(null)}
        />
      ) : null}
    </section>
  );
}
