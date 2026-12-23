import { CircleX, Gavel, Info, Lock } from 'lucide-react';
import { Fragment, useEffect, type ReactNode } from 'react';
import { usePolicyPreviewQuery } from '../../../features/platformSettings/api/platformSettingsQueries';
import {
  CALL_SPECS,
  LEAD_SPECS,
  MONEY_SPECS,
  callWindowErrors,
  clockText,
  plainValue,
  specOf,
  type SettingSpec,
} from '../../../features/platformSettings/lib/settingsCatalog';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { TimeSelect } from '../../../shared/ui/TimeSelect/TimeSelect';
import type { SettingsLayout } from '../components/FraudSection';
import base from '../components/FraudSection.module.css';
import { EditableCard } from './EditableCard';
import { SettingField } from './SettingField';
import type { PlatformSettings } from './usePlatformSettings';
import type { CrossCheck, SettingsEditor } from './useSettingsEditor';
import styles from './PlatformSettings.module.css';

/** `money` | `lead-rules` | `call-hours` — uchala karta bitta sahifada (dizayn), tanlangani ko'rinishga suriladi. */
const CARD_ID: Record<string, string> = { money: 'pul', 'lead-rules': 'lid', 'call-hours': 'vaqt' };

const spec = (key: string) => specOf(key) as SettingSpec;

export function RulesSection({ layout, data, slug }: { layout: SettingsLayout; data: PlatformSettings; slug: string }) {
  useEffect(() => {
    // Birinchi karta (pul) sahifa boshida — surish kerak emas.
    if (slug === 'money') return;
    document.getElementById(CARD_ID[slug] ?? '')?.scrollIntoView({ block: 'start' });
  }, [slug]);
  return (
    <>
      <MoneyCard layout={layout} data={data} />
      <LeadCard layout={layout} data={data} />
      <CallCard layout={layout} data={data} />
    </>
  );
}

// ── Pul qoidalari ──

const MONEY_EXTRA: Record<string, TranslationKey> = {
  refusal_fee: 'pst.money.refusalExtra',
  withdrawal_min: 'pst.money.withdrawExtra',
  withdrawal_dual_approval_above: 'pst.money.dualExtra',
};
const MONEY_DESC: Record<string, TranslationKey> = {
  refusal_fee: 'pst.money.refusalDesc',
  markupCapPercent: 'pst.money.capDesc',
  markup_affiliate_share: 'pst.money.shareDesc',
  withdrawal_min: 'pst.money.withdrawDesc',
  withdrawal_dual_approval_above: 'pst.money.dualDesc',
};
const MONEY_HINT: Record<string, TranslationKey> = {
  refusal_fee: 'pst.money.refusalHint',
  markupCapPercent: 'pst.money.capHint',
  withdrawal_min: 'pst.money.withdrawHint',
  withdrawal_dual_approval_above: 'pst.money.dualHint',
};

/** Ustama misoli: qisman rejimda 140 000 lik tovar — tavsiya narx va eng katta sotuv narxi (server hisobi). */
const CAP_SAMPLE = [{ basePrice: 140_000, weightGrams: 3_000, deliveryMode: 'PARTIAL' as const }];

function MoneyCard({ layout, data }: { layout: SettingsLayout; data: PlatformSettings }) {
  const { t } = useTranslation();
  const preview = usePolicyPreviewQuery(data.policyQuery.data ? { samples: CAP_SAMPLE } : null);
  const capItem = preview.data?.items[0];
  const share = data.valueOf(spec('markup_affiliate_share'));
  const codeNote = (item: SettingSpec) => (data.fromApi(item) || data.financeQuery.isPending ? null : <span className={styles.codeNote}> {t('pst.codeNote')}</span>);

  const valueOf = (item: SettingSpec): { main: ReactNode; extra: string } => {
    const value = data.valueOf(item);
    if (item.key === 'markupCapPercent') {
      const max = capItem?.calculation.maxSalePrice;
      return {
        main: value === null ? '—' : `+${plainValue(item, value)}%`,
        extra: capItem && max !== undefined ? `${formatMoney(capItem.calculation.recommended)} → ${formatMoney(max)} ${t('pst.unit.sum')}` : t('pst.money.capExtra'),
      };
    }
    if (item.key === 'markup_affiliate_share') {
      return { main: value === null ? '—' : `${plainValue(item, value)}% · ${plainValue(item, 100 - value)}%`, extra: t('pst.money.shareExtra') };
    }
    return {
      main: value === null ? '—' : <>{plainValue(item, value)}<span className={base.unit}>{' '}{t('pst.unit.sum')}</span></>,
      extra: t(MONEY_EXTRA[item.key]),
    };
  };

  const rows: { key: string; name: ReactNode; desc: ReactNode; main: ReactNode; extra: string }[] = [
    ...MONEY_SPECS.map((item) => {
      const shown = valueOf(item);
      return { key: item.key, name: t(item.label), desc: <>{t(MONEY_DESC[item.key])}{codeNote(item)}</>, main: shown.main, extra: shown.extra };
    }),
    {
      key: 'seller_tax',
      name: <>{t('pst.money.tax')}<span className={styles.lockIcon} title={t('pst.locked')}><Lock aria-hidden /></span></>,
      desc: t('pst.money.taxDesc'),
      main: '1%',
      extra: t('pst.money.taxExtra'),
    },
  ];
  // Telefonda qator to'r: nom va qiymat bir qatorda, izoh pastda (dizayn .mobil).
  const view = (
    <dl className={base.rows}>
      {rows.map((row) => (layout === 'phone' ? (
        <div key={row.key} className={styles.moneyRow} data-testid={`money-row-${row.key}`}>
          <dt className={styles.moneyName}>{row.name}</dt>
          <dd className={styles.moneyValue}><span className={styles.moneyNumber}>{row.main}</span><span className={base.extra}>{row.extra}</span></dd>
          <dd className={styles.moneyDesc}>{row.desc}</dd>
        </div>
      ) : (
        <div key={row.key} className={base.row} data-testid={`money-row-${row.key}`}>
          <div className={base.rowText}>
            <dt className={base.rowName}>{row.name}</dt>
            <p className={base.rowDesc}>{row.desc}</p>
          </div>
          <dd className={base.rowValue}>
            <span className={base.number}>{row.main}</span>
            <span className={base.extra}>{row.extra}</span>
          </dd>
        </div>
      )))}
    </dl>
  );

  const edit = (editor: SettingsEditor) => (
    <>
      <div className={styles.fields3} data-layout={layout}>
        {MONEY_SPECS.map((item) => {
          if (!editor.editableSpecs.includes(item)) {
            return (
              <div key={item.key} className={base.field}>
                <p className={base.fieldLabel}>{t(item.label)}</p>
                <div className={base.lockedField}><Lock aria-hidden />{valueOf(item).main}</div>
                <p className={base.lockedHint}>{t('pst.codeNote')}</p>
              </div>
            );
          }
          const draftShare = item.key === 'markup_affiliate_share' ? editor.check?.values.markup_affiliate_share : undefined;
          return (
            <SettingField
              key={item.key}
              spec={item}
              label={item.key === 'markup_affiliate_share' ? t('pst.money.shareLabel') : undefined}
              raw={editor.draft?.[item.key] ?? ''}
              current={data.valueOf(item)}
              error={editor.check?.errors[item.key]}
              hint={item.key === 'markup_affiliate_share'
                ? t('pst.money.shareHint', { platform: plainValue(item, 100 - (draftShare ?? share ?? 85)) })
                : t(MONEY_HINT[item.key])}
              onChange={(value) => editor.setValue(item.key, value)}
            />
          );
        })}
      </div>
      <div className={styles.plainNote}>
        <Info aria-hidden />
        <p><strong>{t('pst.money.taxShort')}</strong> {t('pst.money.taxNote')}</p>
      </div>
    </>
  );

  return (
    <EditableCard
      id="pul"
      testId="money-settings"
      title={t('fs.s.money')}
      description={t('pst.money.desc')}
      specs={MONEY_SPECS}
      data={data}
      layout={layout}
      view={view}
      edit={edit}
      footIdle={t('pst.money.foot')}
      nowHint={t('pst.money.nowHint')}
      cardClass={styles.gap10}
    />
  );
}

// ── Lid qoidalari ──

/**
 * TZ 5 jadvali: qoida raqami, nomi va gapi — `{kalit:birlik}` o'rniga son (ko'rishda qalin, tahrirda maydon).
 * `extra` — shu qoidaning ikkinchi gapi: 9-qoidada yakunlangan buyurtmadan keyingi ariza (BE-50, o'chirib-yoqish).
 */
/**
 * `no` — TZ lid qoidasi raqami; raqamsiz qator (`no: null`) — TZ ro'yxatidan tashqari qiymat: smenaga kechikish chegarasi
 * (BE-88, smena davomati). `id` — qator kaliti va test belgisi.
 */
const LEAD_ROWS: { id: string; no: number | null; name: TranslationKey; text: TranslationKey; extra?: TranslationKey }[] = [
  { id: '1', no: 1, name: 'pst.lr.r1', text: 'pst.lr.r1Text' },
  { id: '2', no: 2, name: 'pst.lr.r2', text: 'pst.lr.r2Text' },
  { id: '4', no: 4, name: 'pst.lr.r4', text: 'pst.lr.r4Text' },
  { id: '5', no: 5, name: 'pst.lr.r5', text: 'pst.lr.r5Text' },
  { id: '6', no: 6, name: 'pst.lr.r6', text: 'pst.lr.r6Text' },
  { id: '8', no: 8, name: 'pst.lr.r8', text: 'pst.lr.r8Text' },
  { id: '9', no: 9, name: 'pst.lr.r9', text: 'pst.lr.r9Text', extra: 'pst.lr.r9Finished' },
  { id: '10', no: 10, name: 'pst.lr.r10', text: 'pst.lr.r10Text' },
  { id: '13', no: 13, name: 'pst.lr.r13', text: 'pst.lr.r13Text' },
  { id: 'late', no: null, name: 'pst.lr.rLate', text: 'pst.lr.rLateText' },
];

const FIXED_ROWS: { no: number; name: TranslationKey; text: TranslationKey }[] = [
  { no: 7, name: 'pst.lr.f7', text: 'pst.lr.f7Text' },
  { no: 11, name: 'pst.lr.f11', text: 'pst.lr.f11Text' },
  { no: 14, name: 'pst.lr.f14', text: 'pst.lr.f14Text' },
  { no: 15, name: 'pst.lr.f15', text: 'pst.lr.f15Text' },
  { no: 16, name: 'pst.lr.f16', text: 'pst.lr.f16Text' },
];

/**
 * Gap bo'lagi: `{kalit:birlik}` — ko'rishda birlik son bilan birga qalin («15 daq»); `{kalit|birlik}` — ko'rishda
 * birlik oddiy matn («10 daqiqa ichida…»). Tahrirda ikkalasida ham birlik maydon yonida (dizayn).
 */
type Part = { text: string } | { key: string; unit: string | null; bold: boolean };

function partsOf(template: string): Part[] {
  const parts: Part[] = [];
  const pattern = /\{(\w+)(?:([:|])([^}]+))?\}/g;
  let last = 0;
  for (let match = pattern.exec(template); match; match = pattern.exec(template)) {
    if (match.index > last) parts.push({ text: template.slice(last, match.index) });
    parts.push({ key: match[1], unit: match[3] ?? null, bold: match[2] !== '|' });
    last = match.index + match[0].length;
  }
  if (last < template.length) parts.push({ text: template.slice(last) });
  return parts;
}

/** «-urinishdan keyin» songa qo'shilib yoziladi, qolgan birliklar bo'shliq bilan. */
const unitTail = (unit: string) => (unit.startsWith('-') ? unit : ` ${unit}`);

function LeadCard({ layout, data }: { layout: SettingsLayout; data: PlatformSettings }) {
  const { t } = useTranslation();
  const phone = layout === 'phone';
  const sentence = (template: TranslationKey, value: (part: Extract<Part, { key: string }>) => ReactNode) => partsOf(t(template)).map((part, index) => (
    <Fragment key={index}>{'text' in part ? part.text : value(part)}</Fragment>
  ));
  const keysOf = (template: TranslationKey) => partsOf(t(template)).flatMap((part) => ('key' in part ? [part.key] : []));
  /** 9-qoida tarmog'i (BE-50): 1 — yangi lid ochiladi, 0 — avvalgisiga qo'shiladi. */
  const flagText = (value: number | null) => (value === null ? '—' : t(value === 1 ? 'pst.lr.finishedOn' : 'pst.lr.finishedOff'));
  /**
   * Lid API si bor, lekin kalit backendda hali sozlama emas (9-qoida muddati, 10, 13-qoidalar — EQ-04 javobini
   * kutadi): qiymat tizimda belgilangan, paneldan o'zgarmaydi — gap ostida shuni ochiq aytadi.
   */
  const codeNote = (template: TranslationKey) => {
    if (data.leadsState !== 'api') return null;
    const fixed = keysOf(template).map(spec).filter((item) => !data.fromApi(item));
    if (fixed.length === 0) return null;
    const known = fixed.every((item) => data.valueOf(item) !== null);
    return <span className={styles.ruleCode} data-testid="lead-rule-code-note">{t(known ? 'pst.lr.codeOnly' : 'pst.lr.notSet')}</span>;
  };

  // Desktop/planshet — jadval; telefon — ro'yxat (dizayn .mobil). Gap tahrirda maydonlar bilan.
  const table = (cell: (row: (typeof LEAD_ROWS)[number]) => ReactNode, editing: boolean) => (phone ? (
    <ul className={styles.ruleList} aria-label={t('pst.lr.caption')} data-editing={editing || undefined}>
      {LEAD_ROWS.map((row) => (
        <li key={row.id} className={styles.ruleItem} data-testid={`lead-rule-${row.id}`}>
          <span className={styles.ruleItemNo}>{row.no ?? '—'}</span>
          <div className={styles.ruleItemBody}>
            <span className={styles.ruleItemName}>{t(row.name)}</span>
            <div className={styles.ruleLine}>{cell(row)}</div>
          </div>
        </li>
      ))}
    </ul>
  ) : (
    <div className={styles.tableWrap}>
      <table className={styles.ruleTable} data-editing={editing || undefined}>
        <caption className={base.srOnly}>{t('pst.lr.caption')}</caption>
        <thead>
          <tr><th scope="col" className={styles.noCol}>№</th><th scope="col">{t('pst.lr.rule')}</th><th scope="col">{t('pst.lr.value')}</th></tr>
        </thead>
        <tbody>
          {LEAD_ROWS.map((row) => (
            <tr key={row.id} data-testid={`lead-rule-${row.id}`}>
              <td className={styles.noCell}>{row.no ?? '—'}</td>
              <td className={styles.ruleName}>{t(row.name)}</td>
              <td className={styles.ruleText}>{cell(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ));

  const viewValue = ({ key, unit, bold }: Extract<Part, { key: string }>) => {
    const item = spec(key);
    const value = data.valueOf(item);
    if (item.unit === 'flag') return <strong className={styles.ruleValue} data-testid={`lead-flag-${key}`}>{flagText(value)}</strong>;
    const number = value === null ? '—' : plainValue(item, value);
    if (!unit) return <strong className={styles.ruleValue}>{number}</strong>;
    return bold
      ? <strong className={styles.ruleValue}>{number} {unit}</strong>
      : <><strong className={styles.ruleValue}>{number}</strong>{unitTail(unit)}</>;
  };
  const view = (
    <>
      {table((row) => (
        <>
          {sentence(row.text, viewValue)}
          {codeNote(row.text)}
          {row.extra ? <span className={styles.ruleExtra}>{sentence(row.extra, viewValue)}{codeNote(row.extra)}</span> : null}
        </>
      ), false)}
      <div className={base.locked}>
        <p className={base.lockedTitle}>{t('pst.lr.fixedTitle')}</p>
        <p className={styles.lockedSub}>{t('pst.lr.fixedSub')}</p>
        <ul className={base.lockedList}>
          {FIXED_ROWS.map((row) => (
            <li key={row.no} className={styles.fixedItem} data-layout={layout}>
              <span className={styles.fixedNo}>{row.no}</span>
              {phone ? (
                <div className={styles.fixedBody}><p className={styles.fixedName}>{t(row.name)}</p><p className={styles.fixedText}>{t(row.text)}</p></div>
              ) : (
                <><span className={styles.fixedName}>{t(row.name)}</span><span className={styles.fixedText}>{t(row.text)}</span></>
              )}
              <Lock className={base.lockedIcon} aria-hidden />
            </li>
          ))}
        </ul>
      </div>
    </>
  );

  const edit = (editor: SettingsEditor) => table((row) => {
    const keys = [...keysOf(row.text), ...(row.extra ? keysOf(row.extra) : [])];
    const errors = keys.flatMap((key) => {
      const error = editor.check?.errors[key];
      return error ? [`${t(spec(key).label)}: ${t(error.key, error.values)}`] : [];
    });
    const editValue = ({ key, unit }: Extract<Part, { key: string }>) => {
      const item = spec(key);
      if (item.unit === 'flag') {
        if (!editor.editableSpecs.includes(item)) return <strong className={styles.ruleValue}>{flagText(data.valueOf(item))}</strong>;
        // O'chirib-yoqish: ikki holat gap ichida (segment, sozlamalar oynasidagi «Darhol | Belgilangan vaqtda» kabi).
        const draft = editor.draft?.[key] ?? '';
        return (
          <span role="radiogroup" aria-label={t(item.label)} className={`${base.segment} ${styles.inlineSegment}`} data-testid={`pst-field-${key}`}>
            {[1, 0].map((option) => (
              <button key={option} type="button" role="radio" aria-checked={draft === String(option)} className={base.segmentItem} onClick={() => editor.setValue(key, String(option))}>
                {flagText(option)}
              </button>
            ))}
          </span>
        );
      }
      if (!editor.editableSpecs.includes(item)) {
        return <strong className={styles.ruleValue}>{plainValue(item, data.valueOf(item))}{unit ? unitTail(unit) : ''}</strong>;
      }
      // Kenglik dizayndagidek: soat — 72, ikki xonali son — 56, bir xonali — 48 (telefonda +8).
      const width = (item.unit === 'clock' ? 72 : (item.codeDefault ?? 0) >= 10 ? 56 : 48) + (phone ? 8 : 0);
      return (
        <span className={styles.inlineField}>
          <input
            className={styles.inlineInput}
            style={{ width }}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label={t(item.label)}
            data-testid={`pst-field-${key}`}
            value={editor.draft?.[key] ?? ''}
            onChange={(event) => editor.setValue(key, event.target.value)}
            aria-invalid={editor.check?.errors[key] ? true : undefined}
          />
          {unit ? <span className={styles.inlineUnit}>{unit}</span> : null}
        </span>
      );
    };
    return (
      <>
        {sentence(row.text, editValue)}
        {codeNote(row.text)}
        {row.extra ? <span className={styles.ruleExtra}>{sentence(row.extra, editValue)}{codeNote(row.extra)}</span> : null}
        {errors.length > 0 ? <p className={base.error}><CircleX aria-hidden /><span>{errors.join(' · ')}</span></p> : null}
      </>
    );
  }, true);

  const callNote = <p className={styles.smallNote}>{t('pst.lr.callNote')}</p>;
  return (
    <EditableCard
      id="lid"
      testId="lead-settings"
      title={t('fs.s.leadRules')}
      description={t('pst.lr.desc')}
      specs={LEAD_SPECS}
      data={data}
      layout={layout}
      view={view}
      edit={edit}
      footIdle={t('pst.lr.foot')}
      nowHint={t('pst.lr.nowHint')}
      extraNote={callNote}
      editNote={callNote}
      fromLeads
    />
  );
}

// ── Qo'ng'iroq vaqti ──

/**
 * 3-qoida: boshlanish < tugash. Qo'shimcha taklif uchun vaqt oynasi tekshirilmaydi — 12-qoida qo'llanmaydi
 * (ega qarori 2026-11-28), taklif istalgan vaqtda.
 */
const callCross: CrossCheck = (values) => {
  const errors: ReturnType<CrossCheck> = {};
  if (callWindowErrors(values).call_window_end) errors.call_window_end = { key: 'pst.err.order' };
  return errors;
};

const percentOf = (minutes: number) => `${((minutes / 1440) * 100).toFixed(3)}%`;

function CallCard({ layout, data }: { layout: SettingsLayout; data: PlatformSettings }) {
  const { t } = useTranslation();
  const value = (key: string) => data.valueOf(spec(key)) ?? 0;
  const callStart = value('call_window_start');
  const callEnd = value('call_window_end');
  const now = tashkentClock();
  const [hour, minute] = now.split(':').map(Number);
  const nowAt = percentOf(hour * 60 + minute);
  const range = (from: number, to: number) => `${clockText(from)}–${clockText(to)}`;

  // Dizayndagi ikkinchi chiziq («Qo‘shimcha tovar taklifi · 09:00–18:00») yo'q: ega qarori bilan taklif istalgan vaqtda.
  const view = (
    <>
      <div className={styles.timeline} role="img" aria-label={t('pst.ch.aria', { call: range(callStart, callEnd), now })} data-testid="call-timeline">
        <div className={styles.barGroup}>
          <span className={styles.barLabel}>{t('pst.ch.calls')} · <span className={styles.barRange}>{range(callStart, callEnd)}</span></span>
          <div className={styles.track}>
            <div className={styles.trackBg} />
            <div className={styles.trackMain} style={{ left: percentOf(callStart), width: percentOf(callEnd - callStart) }} />
            <div className={styles.trackNow} style={{ left: nowAt }} />
          </div>
        </div>
        <div className={styles.ticks} aria-hidden>
          {['00:00', '06:00', '12:00', '18:00', '24:00'].map((tick, index) => (
            <span key={tick} className={styles.tick} style={{ left: `${index * 25}%`, transform: index === 0 ? 'none' : index === 4 ? 'translateX(-100%)' : 'translateX(-50%)' }}>{tick}</span>
          ))}
        </div>
        <div className={styles.nowRow} aria-hidden><span className={styles.nowMark} style={{ left: nowAt }}><span />{t('pst.ch.now', { time: now })}</span></div>
      </div>
      <ul className={styles.callFacts}>
        <li>{t('pst.ch.shift')} <strong>{clockText(callStart)}</strong>{t('pst.ch.shiftTail')}</li>
        <li data-testid="call-upsell-any">{t('pst.ch.upsellAny')} <strong>{t('pst.ch.upsellAnyTime')}</strong>{t('pst.ch.upsellAnyTail')}</li>
      </ul>
    </>
  );

  const group = (editor: SettingsEditor, title: string, keys: [string, string], hint: string) => {
    // Xato maydonlar ostida, izoh o'rnida (dizayn holatidagi «Maydon xatosi» naqshi).
    const errors = keys.flatMap((key) => {
      const error = editor.check?.errors[key];
      return error ? [t(error.key, error.values)] : [];
    });
    const errorId = `pst-error-${keys[0]}`;
    return (
      <fieldset className={styles.timeGroup}>
        <legend className={styles.timeLegend}>{title}</legend>
        <div className={styles.timeFields}>
          {keys.map((key, index) => {
            const item = spec(key);
            const id = `pst-field-${key}`;
            const label = t(index === 0 ? 'pst.ch.start' : 'pst.ch.end');
            if (!editor.editableSpecs.includes(item)) {
              return (
                <div key={key} className={styles.timeField}>
                  <p className={base.fieldLabel}>{label}</p>
                  <div className={base.lockedField}><Lock aria-hidden />{clockText(data.valueOf(item) ?? 0)}</div>
                </div>
              );
            }
            return (
              <div key={key} className={styles.timeField} data-testid={id} data-invalid={editor.check?.errors[key] ? true : undefined}>
                <label htmlFor={id} className={base.fieldLabel}>{label}</label>
                <TimeSelect id={id} value={editor.draft?.[key] ?? null} onChange={(next) => editor.setValue(key, next ?? '')} />
              </div>
            );
          })}
        </div>
        {errors.length > 0
          ? <p id={errorId} className={styles.timeError} role="alert"><CircleX aria-hidden /><span>{errors.join(' · ')}</span></p>
          : <p className={styles.timeHint}>{hint}</p>}
      </fieldset>
    );
  };

  // Tahrirda faqat qo'ng'iroqlar oralig'i: qo'shimcha taklif uchun sozlanadigan oyna yo'q.
  const edit = (editor: SettingsEditor) => (
    <div className={styles.timeGroups} data-layout={layout}>
      {group(editor, t('pst.ch.callsGroup'), ['call_window_start', 'call_window_end'], t('pst.ch.callsHint'))}
    </div>
  );

  return (
    <EditableCard
      id="vaqt"
      testId="call-settings"
      title={t('fs.s.callHours')}
      description={t('pst.ch.desc')}
      specs={CALL_SPECS}
      data={data}
      layout={layout}
      cross={callCross}
      view={view}
      edit={edit}
      footIdle={t('pst.ch.foot')}
      nowHint={t('pst.ch.nowHint')}
      extraNote={(
        <div className={styles.warnNote} role="note">
          <Gavel className={styles.lawyerIcon} aria-hidden />
          <div><p className={styles.warnTitle}>{t('pst.ch.lawyer')}</p><p className={styles.warnText}>{t('pst.ch.lawyerText')} <span className={styles.muted}>{t('pst.ch.lawyerRef')}</span></p></div>
        </div>
      )}
      fromLeads
    />
  );
}
