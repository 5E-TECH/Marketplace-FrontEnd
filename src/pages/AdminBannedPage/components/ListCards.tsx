import { CloudOff, Ellipsis, Lock, Pencil, Plus, RefreshCw, Search, ShieldBan, Trash2, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { CategoryOption } from '../../../features/moderationRules/api/useModerationLists';
import { bannedChanges, bannedDraftOf, bannedDraftValid, isSystemCheck, listStamp, orderedPlaces } from '../../../features/moderationRules/lib/moderationRules';
import type { BannedDraft, BannedItem, CheckItem } from '../../../features/moderationRules/model/moderationRulesTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import styles from '../AdminBannedPage.module.css';
import { BannedFields, FormError, ReasonField } from './ListForms';

interface Numbered<T> {
  item: T;
  /** Ro'yxatdagi tartib raqami (qidiruvda ham o'zgarmaydi). */
  number: number;
}

interface ListState {
  loading: boolean;
  error: boolean;
  retrying: boolean;
  onRetry: () => void;
  /** Server endpointi yo'q (404). */
  unavailable: boolean;
}

function CardHead({ id, title, count, sub, side }: { id: string; title: string; count: number | null; sub: string; side?: ReactNode }) {
  return (
    <div className={styles.cardHead}>
      <div className={styles.cardTitle}>
        <h2 id={id}>{title}{count === null ? null : <span className={styles.count}>{count}</span>}</h2>
        <p>{sub}</p>
      </div>
      {side ? <div className={styles.chips}>{side}</div> : null}
    </div>
  );
}

function Loading() {
  return (
    <div className={styles.loading} aria-busy>
      {[64, 88, 52].map((width) => <span key={width} className={styles.bar} style={{ width: `${width}%` }} />)}
    </div>
  );
}

function ErrorState({ state }: { state: ListState }) {
  const { t } = useTranslation();
  return (
    <div className={styles.empty} role="alert">
      <span className={styles.emptyIcon} aria-hidden><CloudOff /></span>
      <h3>{t('bn.error.loadTitle')}</h3>
      <p>{t('bn.error.loadText')}</p>
      <button type="button" className={styles.small} onClick={state.onRetry} disabled={state.retrying}><RefreshCw aria-hidden />{t('bn.retry')}</button>
    </div>
  );
}

function NoMatch() {
  const { t } = useTranslation();
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon} aria-hidden><Search /></span>
      <h3>{t('bn.search.noneTitle')}</h3>
      <p>{t('bn.search.noneText')}</p>
    </div>
  );
}

function Chips({ places }: { places: readonly string[] }) {
  const { t } = useTranslation();
  return <span className={styles.chips}>{places.map((place) => <span key={place} className={styles.chip}>{t(`bn.place.${place}` as 'bn.place.PRODUCT')}</span>)}</span>;
}

/** «Qo‘shgan»: backend qisqa ism beradi («Nodira K.»); eski yozuvda — «—». */
const who = (name: string | null | undefined) => (name ? shortPersonName(name) : '—');

// ── Taqiqlangan tovarlar ──

interface InlineEdit {
  id: string;
  draft: BannedDraft;
  saving: boolean;
  error: string | null;
  onChange: (draft: BannedDraft) => void;
  onCancel: () => void;
  onSave: () => void;
}

interface BannedCardProps {
  state: ListState;
  rows: readonly Numbered<BannedItem>[];
  total: number;
  phone: boolean;
  categories: readonly CategoryOption[];
  edit: InlineEdit | null;
  onAdd: () => void;
  onEdit: (item: BannedItem) => void;
  onDelete: (item: BannedItem) => void;
  onMenu: (item: BannedItem, number: number) => void;
}

/** Inline tahrir qatori (holatlar 2.1): band shu joyda ochiladi, «O‘zgartirish sababi» majburiy; faqat o'zgargan maydonlar yuboriladi. */
function EditRow({ number, item, edit, categories }: { number: number; item: BannedItem; edit: InlineEdit; categories: readonly CategoryOption[] }) {
  const { t } = useTranslation();
  const original = bannedDraftOf(item);
  const valid = bannedDraftValid(edit.draft, original) && Object.keys(bannedChanges(item, edit.draft)).length > 0;
  return (
    <tr className={styles.editRow} data-testid="banned-edit-row">
      <td className={styles.num}>{number}</td>
      <td colSpan={4}>
        <div className={styles.editForm}>
          <p className={styles.editHead}><Pencil aria-hidden />{t('bn.edit.inline')}</p>
          <BannedFields draft={edit.draft} original={original} onChange={edit.onChange} categories={categories} layout="inline" />
          <ReasonField value={edit.draft.reason} onChange={(reason) => edit.onChange({ ...edit.draft, reason })} label={t('bn.form.changeReason')} placeholder={t('bn.form.reasonEdit')} hint={t('bn.form.changeReasonHint')} />
          <FormError text={edit.error} />
          <div className={styles.editButtons}>
            <button type="button" className={styles.small} onClick={edit.onCancel} disabled={edit.saving}>{t('bn.cancel')}</button>
            <button type="button" className={styles.small} data-tone="primary" onClick={edit.onSave} disabled={!valid || edit.saving} aria-busy={edit.saving || undefined}>{edit.saving ? t('bn.saving') : t('bn.save')}</button>
          </div>
        </div>
      </td>
    </tr>
  );
}

export function BannedCard({ state, rows, total, phone, categories, edit, onAdd, onEdit, onDelete, onMenu }: BannedCardProps) {
  const { t } = useTranslation();
  // Nom ostidagi satr: qamrov va misollar (taxtadagi «[qamrov va misollar]») va toifa.
  const scopeLine = (item: BannedItem) => [item.scope, item.categoryName ? t('bn.list.category', { name: item.categoryName }) : null].filter((line): line is string => Boolean(line));

  let body: ReactNode;
  if (state.loading) body = <Loading />;
  else if (state.error) body = <ErrorState state={state} />;
  else if (state.unavailable) {
    body = (
      <div className={styles.empty} data-testid="banned-unavailable">
        <span className={styles.emptyIcon} aria-hidden><CloudOff /></span>
        <h3>{t('bn.unavailable.title')}</h3>
        <p>{t('bn.unavailable.text')}</p>
      </div>
    );
  } else if (!total) {
    body = (
      <div className={styles.empty} data-testid="banned-empty">
        <span className={styles.emptyIcon} aria-hidden><ShieldBan /></span>
        <h3>{t('bn.empty.title')}</h3>
        <p>{t('bn.empty.text')}</p>
        <button type="button" className={styles.outline} onClick={onAdd}><Plus aria-hidden />{t('bn.add')}</button>
      </div>
    );
  } else if (!rows.length) body = <NoMatch />;
  else if (phone) {
    body = (
      <ul className={styles.items} data-testid="banned-list">
        {rows.map(({ item, number }) => (
          <li key={item.id} className={styles.item}>
            <span className={styles.itemNum} aria-hidden>{number}</span>
            <div className={styles.itemBody}>
              <strong>{item.name}</strong>
              {scopeLine(item).map((line) => <span key={line}>{line}</span>)}
              <span className={styles.itemText}>{t('bn.list.basis', { basis: item.basis })}</span>
              <span className={styles.itemMeta}>{who(item.createdByName)} · {listStamp(item.createdAt)}</span>
            </div>
            <button type="button" className={styles.icon} aria-label={t('bn.list.menu', { n: number })} aria-haspopup="dialog" onClick={() => onMenu(item, number)}><Ellipsis aria-hidden /></button>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className={styles.tableWrap}>
        <table className={styles.table} data-size="banned" data-testid="banned-table">
          <thead>
            <tr>
              <th scope="col">№</th>
              <th scope="col">{t('bn.col.name')}</th>
              <th scope="col">{t('bn.col.basis')}</th>
              <th scope="col" data-col="added">{t('bn.col.added')}</th>
              <th scope="col"><span className={styles.visuallyHidden}>{t('bn.col.actions')}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, number }) => (edit?.id === item.id ? <EditRow key={item.id} number={number} item={item} edit={edit} categories={categories} /> : (
              <tr key={item.id}>
                <td className={styles.num}>{number}</td>
                <td className={styles.wrapText}>
                  <span className={styles.stack}>
                    <span>{item.name}</span>
                    {scopeLine(item).map((line) => <span key={line}>{line}</span>)}
                  </span>
                </td>
                <td className={styles.wrapText}>{item.basis}</td>
                <td className={styles.added} data-col="added">
                  <span className={styles.stack}><span>{who(item.createdByName)}</span><span>{listStamp(item.createdAt)}</span></span>
                </td>
                <td>
                  <span className={styles.actions}>
                    <button type="button" className={styles.icon} aria-label={t('bn.list.edit', { n: number })} title={t('bn.list.edit', { n: number })} onClick={() => onEdit(item)} disabled={Boolean(edit)}><Pencil aria-hidden /></button>
                    <button type="button" className={styles.icon} data-danger aria-label={t('bn.list.delete', { n: number })} title={t('bn.list.delete', { n: number })} onClick={() => onDelete(item)} disabled={Boolean(edit)}><Trash2 aria-hidden /></button>
                  </span>
                </td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="banned-h" data-testid="banned-card">
      <CardHead id="banned-h" title={t('bn.banned.title')} count={state.loading || state.error || state.unavailable ? null : total} sub={t('bn.banned.sub')} />
      {body}
      {total > 0 && !state.loading && !state.error ? <p className={styles.foot}>{t('bn.banned.foot')}</p> : null}
    </section>
  );
}

// ── Shart bilan sotiladigan tovarlar (tizim qoidasi, o'zgarmaydi) ──

const CONDITIONAL = [
  { key: 'bad', conditions: ['bn.cond.notMedicine', 'bn.cond.cure', 'bn.cond.expiry'], places: ['PRODUCT', 'CREATIVE', 'LANDING', 'SUPPLY', 'STOCK'] },
  { key: 'cosmetics', conditions: ['bn.cond.expiry'], places: ['SUPPLY', 'STOCK'] },
  { key: 'food', conditions: ['bn.cond.expiry'], places: ['SUPPLY', 'STOCK'] },
] as const;

export function ConditionalCard({ phone }: { phone: boolean }) {
  const { t } = useTranslation();
  const lock = <span className={styles.lock}><Lock aria-hidden />{t('bn.cond.system')}</span>;
  const name = (key: string) => t(`bn.cond.${key}` as 'bn.cond.bad');
  const sub = (key: string) => (key === 'bad' ? t('bn.cond.badSub') : null);
  return (
    <section className={styles.card} aria-labelledby="cond-h" data-testid="conditional-card">
      <CardHead id="cond-h" title={t('bn.cond.title')} count={CONDITIONAL.length} sub={t('bn.cond.sub')} side={lock} />
      {phone ? (
        <div className={styles.items}>
          {CONDITIONAL.map((row) => (
            <div key={row.key} className={styles.condItem}>
              <p><strong>{name(row.key)}</strong>{sub(row.key) ? <> — {sub(row.key)}</> : null}</p>
              <ul className={styles.bullets}>{row.conditions.map((condition) => <li key={condition}>{t(condition)}</li>)}</ul>
              <span className={styles.whereLabel}>{t('bn.cond.where')}: <Chips places={row.places} /></span>
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t('bn.col.name')}</th>
                <th scope="col">{t('bn.col.condition')}</th>
                <th scope="col" data-align="left">{t('bn.col.where')}</th>
              </tr>
            </thead>
            <tbody>
              {CONDITIONAL.map((row) => (
                <tr key={row.key}>
                  <td className={styles.condName}>
                    <span className={styles.stack}><span>{name(row.key)}</span>{sub(row.key) ? <span>{sub(row.key)}</span> : null}</span>
                  </td>
                  <td><ul className={styles.bullets}>{row.conditions.map((condition) => <li key={condition}>{t(condition)}</li>)}</ul></td>
                  <td><Chips places={row.places} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={styles.foot}>{t('bn.cond.foot')}</p>
    </section>
  );
}

// ── Reklama qoidalari (server tekshiruv bandlari) ──

interface ChecksCardProps {
  state: ListState;
  rows: readonly Numbered<CheckItem>[];
  total: number;
  phone: boolean;
  onAdd: () => void;
  onEdit: (item: CheckItem) => void;
  onDelete: (item: CheckItem) => void;
  onMenu: (item: CheckItem, number: number) => void;
}

/**
 * «Reklama qoidalari» (admin-taqiqlangan): `GET /admin/moderation/ad-rules` — «Qayerda tekshiriladi» (`places`);
 * «Mahsulot» dagilari mahsulot moderatsiyasidagi «Tekshiruv» bandlari. Tizim qoidasi («Dori vositasi emas») o'chirilmaydi —
 * qulf belgisi.
 */
export function ChecksCard({ state, rows, total, phone, onAdd, onEdit, onDelete, onMenu }: ChecksCardProps) {
  const { t } = useTranslation();
  const locked = state.unavailable;
  const addButton = <button type="button" className={styles.small} onClick={onAdd} disabled={locked || state.loading || state.error} data-testid="rule-add"><Plus aria-hidden />{t('bn.rule.add')}</button>;
  const extra = (item: CheckItem) => [
    item.badOnly ? t('bn.rule.badOnlyShort') : null,
    isSystemCheck(item) ? t('bn.rule.system') : null,
  ].filter((line): line is string => Boolean(line));

  let body: ReactNode;
  if (state.loading) body = <Loading />;
  else if (state.error) body = <ErrorState state={state} />;
  else if (!total) {
    body = (
      <div className={styles.empty}>
        <span className={styles.emptyIcon} aria-hidden><ShieldBan /></span>
        <h3>{t('bn.rule.emptyTitle')}</h3>
        <p>{t('bn.rule.emptyText')}</p>
      </div>
    );
  } else if (!rows.length) body = <NoMatch />;
  else if (phone) {
    body = (
      <ul className={styles.items} data-testid="rules-list">
        {rows.map(({ item, number }) => (
          <li key={item.id} className={styles.item}>
            <span className={styles.itemNum} aria-hidden>{number}</span>
            <div className={styles.itemBody}>
              <strong>{item.title}</strong>
              {item.description ? <span>{item.description}</span> : null}
              {extra(item).map((line) => <span key={line}>{line}</span>)}
              <span className={styles.itemChips}><Chips places={orderedPlaces(item.places)} /></span>
            </div>
            {locked ? null : <button type="button" className={styles.icon} aria-label={t('bn.rule.menu', { n: number })} aria-haspopup="dialog" onClick={() => onMenu(item, number)}><Ellipsis aria-hidden /></button>}
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className={styles.tableWrap}>
        <table className={styles.table} data-size="rules" data-testid="rules-table">
          <thead>
            <tr>
              <th scope="col">№</th>
              <th scope="col">{t('bn.col.rule')}</th>
              <th scope="col" data-align="left">{t('bn.col.where')}</th>
              <th scope="col"><span className={styles.visuallyHidden}>{t('bn.col.actions')}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, number }) => (
              <tr key={item.id} data-testid={`rule-row-${item.id}`}>
                <td className={styles.num}>{number}</td>
                <td className={styles.wrapText}>
                  <span className={styles.stack}>
                    <span>{item.title}</span>
                    {item.description ? <span>{item.description}</span> : null}
                    {extra(item).map((line) => <span key={line}>{line}</span>)}
                  </span>
                </td>
                <td><Chips places={orderedPlaces(item.places)} /></td>
                <td>
                  <span className={styles.actions}>
                    <button type="button" className={styles.icon} aria-label={t('bn.rule.edit', { n: number })} title={t('bn.rule.edit', { n: number })} onClick={() => onEdit(item)} disabled={locked}><Pencil aria-hidden /></button>
                    {isSystemCheck(item) ? (
                      <span className={styles.icon} role="img" aria-label={t('bn.rule.systemHint')} title={t('bn.rule.systemHint')}><Lock aria-hidden /></span>
                    ) : (
                      <button type="button" className={styles.icon} data-danger aria-label={t('bn.rule.delete', { n: number })} title={t('bn.rule.delete', { n: number })} onClick={() => onDelete(item)} disabled={locked}><Trash2 aria-hidden /></button>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="rules-h" data-testid="rules-card">
      <CardHead id="rules-h" title={t('bn.rules.title')} count={state.loading || state.error || locked ? null : total} sub={t('bn.rules.sub')} side={phone ? null : addButton} />
      {locked ? (
        <p className={styles.notice} role="status" data-testid="rules-unavailable">
          <TriangleAlert aria-hidden />
          <span><strong>{t('bn.rules.unavailableTitle')}</strong>{t('bn.rules.unavailableText')}</span>
        </p>
      ) : null}
      {body}
      {phone && !locked ? <div className={styles.foot}>{addButton}</div> : null}
      <p className={styles.foot}>{t('bn.rule.placesNote')}</p>
      <p className={styles.foot}>{t('bn.rules.foot')}</p>
    </section>
  );
}
