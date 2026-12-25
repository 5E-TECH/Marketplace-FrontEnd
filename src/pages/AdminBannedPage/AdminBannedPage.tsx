import { App } from 'antd';
import { Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  useBannedItemsQuery,
  useCheckItemsQuery,
  useCreateBannedMutation,
  useCreateCheckMutation,
  useDeleteBannedMutation,
  useDeleteCheckMutation,
  useUpdateBannedMutation,
  useUpdateCheckMutation,
} from '../../features/moderationRules/api/moderationRulesQueries';
import { useCategoryTree } from '../../features/moderationRules/api/useModerationLists';
import {
  bannedChanges,
  bannedCreateBody,
  bannedDraftOf,
  bannedUpdateBody,
  checkChanges,
  checkCreateBody,
  checkDraftOf,
  checkUpdateBody,
  emptyBannedDraft,
  emptyCheckDraft,
  isSystemCheck,
  matchesSearch,
} from '../../features/moderationRules/lib/moderationRules';
import type { BannedDraft, BannedItem, CheckDraft, CheckItem } from '../../features/moderationRules/model/moderationRulesTypes';
import { ListAuditCard } from '../../features/moderationRules/ui/ListAuditCard';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { BannedCard, ChecksCard, ConditionalCard } from './components/ListCards';
import { BannedDialog, CheckDialog, DeleteDialog, ItemSheet } from './components/ListForms';
import { saveErrorText } from './model/saveError';
import styles from './AdminBannedPage.module.css';

type DialogState =
  | { kind: 'bannedAdd' }
  | { kind: 'bannedEdit'; item: BannedItem }
  | { kind: 'bannedDelete'; item: BannedItem }
  | { kind: 'ruleAdd' }
  | { kind: 'ruleEdit'; rule: CheckItem }
  | { kind: 'ruleDelete'; rule: CheckItem }
  | { kind: 'sheet'; title: string; edit: () => void; remove: (() => void) | null };

/**
 * «Taqiqlangan tovarlar va reklama qoidalari» (FE-45, admin-taqiqlangan №145): yurist ro'yxati
 * (`/admin/moderation/banned-goods` — qo'shish, tahrir, yumshoq o'chirish), shart bilan sotiladigan tovarlar (tizim
 * qoidasi), reklama qoidalari (`/admin/moderation/ad-rules` — «Mahsulot» dagilari moderatsiya tekshiruv bandlari) va audit.
 * Har o'zgarish sabab bilan (BE-25 `reason`). Eski backendda yo'l yo'q (404) — «server hali bermaydi».
 */
export default function AdminBannedPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const placement = phone ? 'top' as const : 'bottomRight' as const;
  const banned = useBannedItemsQuery();
  const rules = useCheckItemsQuery();
  const { options: categories } = useCategoryTree();
  const createBanned = useCreateBannedMutation();
  const updateBanned = useUpdateBannedMutation();
  const deleteBanned = useDeleteBannedMutation();
  const createRule = useCreateCheckMutation();
  const updateRule = useUpdateCheckMutation();
  const deleteRule = useDeleteCheckMutation();

  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inline, setInline] = useState<{ item: BannedItem; draft: BannedDraft } | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const bannedItems = useMemo(() => banned.data?.items ?? [], [banned.data]);
  const ruleItems = useMemo(() => rules.data?.items ?? [], [rules.data]);
  const bannedRows = useMemo(() => bannedItems.map((item, index) => ({ item, number: index + 1 }))
    .filter(({ item }) => matchesSearch(search, item.name, item.scope, item.basis, item.categoryName)), [bannedItems, search]);
  const ruleRows = useMemo(() => ruleItems.map((item, index) => ({ item, number: index + 1 }))
    .filter(({ item }) => matchesSearch(search, item.title, item.description)), [ruleItems, search]);

  const bannedUnavailable = banned.data?.available === false;
  const canAddBanned = Boolean(banned.data?.available);
  const open = (next: DialogState) => {
    setError(null);
    setDialog(next);
  };
  const close = () => setDialog(null);
  const toast = (title: string, description?: string) => notification.success({ title, description, placement, duration: 4 });
  const fail = (err: unknown) => setError(saveErrorText(err, t));

  const submitBanned = (draft: BannedDraft, item?: BannedItem) => {
    if (item) {
      updateBanned.mutate({ id: item.id, body: bannedUpdateBody(item, draft) }, { onSuccess: (saved) => { close(); toast(t('bn.toast.updated'), saved.name); }, onError: fail });
      return;
    }
    createBanned.mutate(bannedCreateBody(draft), { onSuccess: (saved) => { close(); toast(t('bn.toast.created'), t('bn.toast.createdText', { name: saved.name })); }, onError: fail });
  };
  const saveInline = () => {
    if (!inline) return;
    setInlineError(null);
    updateBanned.mutate({ id: inline.item.id, body: bannedUpdateBody(inline.item, inline.draft) }, {
      onSuccess: (saved) => { setInline(null); toast(t('bn.toast.updated'), saved.name); },
      onError: (err) => setInlineError(saveErrorText(err, t)),
    });
  };
  const removeBanned = (item: BannedItem, reason: string) => deleteBanned.mutate({ id: item.id, reason }, {
    onSuccess: () => { close(); toast(t('bn.toast.deleted'), item.name); },
    onError: fail,
  });
  const submitRule = (draft: CheckDraft, rule?: CheckItem) => {
    if (rule) {
      updateRule.mutate({ id: rule.id, body: checkUpdateBody(rule, draft) }, { onSuccess: (saved) => { close(); toast(t('bn.toast.ruleUpdated'), saved.title); }, onError: fail });
      return;
    }
    createRule.mutate(checkCreateBody(draft), { onSuccess: (saved) => { close(); toast(t('bn.toast.ruleCreated'), saved.title); }, onError: fail });
  };
  const removeRule = (rule: CheckItem, reason: string) => deleteRule.mutate({ id: rule.id, reason }, {
    onSuccess: () => { close(); toast(t('bn.toast.ruleDeleted'), rule.title); },
    onError: fail,
  });

  const editBanned = (item: BannedItem) => {
    if (phone) {
      open({ kind: 'bannedEdit', item });
      return;
    }
    setInlineError(null);
    setInline({ item, draft: bannedDraftOf(item) });
  };

  const listState = (query: typeof banned | typeof rules, unavailable: boolean) => ({
    loading: query.isPending,
    error: query.isError && !query.data,
    retrying: query.isFetching,
    onRetry: () => void query.refetch(),
    unavailable,
  });

  const addButton = (
    <button
      type="button"
      className={`${inline ? styles.outline : styles.primary} ${phone ? styles.barButton : ''}`}
      onClick={() => open({ kind: 'bannedAdd' })}
      disabled={!canAddBanned}
      title={bannedUnavailable ? t('bn.unavailable.title') : undefined}
      data-testid="banned-add"
    >
      <Plus aria-hidden />
      {t('bn.add')}
    </button>
  );

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      <div className={styles.top}>
        <label className={styles.search}>
          <Search aria-hidden />
          <input type="search" value={search} placeholder={t('bn.search')} aria-label={t('bn.search')} onChange={(event) => setSearch(event.target.value)} />
        </label>
        {phone ? <p className={styles.topNote}>{t('bn.topNote')}</p> : (
          <div className={styles.topRight}>
            <p className={styles.topNote}>{t('bn.topNote')}</p>
            {addButton}
          </div>
        )}
      </div>

      <BannedCard
        state={listState(banned, bannedUnavailable)}
        rows={bannedRows}
        total={bannedItems.length}
        phone={phone}
        categories={categories}
        edit={inline ? {
          id: inline.item.id,
          draft: inline.draft,
          saving: updateBanned.isPending,
          error: inlineError,
          onChange: (draft) => setInline({ ...inline, draft }),
          onCancel: () => setInline(null),
          onSave: saveInline,
        } : null}
        onAdd={() => open({ kind: 'bannedAdd' })}
        onEdit={editBanned}
        onDelete={(item) => open({ kind: 'bannedDelete', item })}
        onMenu={(item, number) => open({ kind: 'sheet', title: t('bn.list.sheet', { n: number }), edit: () => editBanned(item), remove: () => open({ kind: 'bannedDelete', item }) })}
      />
      <ConditionalCard phone={phone} />
      <ChecksCard
        state={listState(rules, rules.data?.available === false)}
        rows={ruleRows}
        total={ruleItems.length}
        phone={phone}
        onAdd={() => open({ kind: 'ruleAdd' })}
        onEdit={(rule) => open({ kind: 'ruleEdit', rule })}
        onDelete={(rule) => open({ kind: 'ruleDelete', rule })}
        onMenu={(rule, number) => open({ kind: 'sheet', title: t('bn.rule.sheet', { n: number }), edit: () => open({ kind: 'ruleEdit', rule }), remove: isSystemCheck(rule) ? null : () => open({ kind: 'ruleDelete', rule }) })}
      />
      <ListAuditCard source="lists" phone={phone} title={t('bn.audit.titleLists')} />

      {phone ? <PageActionBar>{addButton}</PageActionBar> : null}

      {dialog?.kind === 'bannedAdd' ? (
        <BannedDialog mode="add" initial={emptyBannedDraft()} categories={categories} saving={createBanned.isPending} error={error} onSubmit={(draft) => submitBanned(draft)} onClose={close} />
      ) : null}
      {dialog?.kind === 'bannedEdit' ? (
        <BannedDialog mode="edit" initial={bannedDraftOf(dialog.item)} changed={(draft) => Object.keys(bannedChanges(dialog.item, draft)).length > 0} categories={categories} saving={updateBanned.isPending} error={error} onSubmit={(draft) => submitBanned(draft, dialog.item)} onClose={close} />
      ) : null}
      {dialog?.kind === 'bannedDelete' ? (
        <DeleteDialog title={t('bn.delete.title')} name={dialog.item.name} note={t('bn.delete.note')} saving={deleteBanned.isPending} error={error} onConfirm={(reason) => removeBanned(dialog.item, reason)} onClose={close} testId="banned-delete-dialog" />
      ) : null}
      {dialog?.kind === 'ruleAdd' ? (
        <CheckDialog mode="add" initial={emptyCheckDraft()} saving={createRule.isPending} error={error} onSubmit={(draft) => submitRule(draft)} onClose={close} />
      ) : null}
      {dialog?.kind === 'ruleEdit' ? (
        <CheckDialog mode="edit" initial={checkDraftOf(dialog.rule)} system={isSystemCheck(dialog.rule)} changed={(draft) => Object.keys(checkChanges(dialog.rule, draft)).length > 0} saving={updateRule.isPending} error={error} onSubmit={(draft) => submitRule(draft, dialog.rule)} onClose={close} />
      ) : null}
      {dialog?.kind === 'ruleDelete' ? (
        <DeleteDialog title={t('bn.rule.deleteTitle')} name={dialog.rule.title} note={t('bn.rule.deleteNote')} saving={deleteRule.isPending} error={error} onConfirm={(reason) => removeRule(dialog.rule, reason)} onClose={close} testId="rule-delete-dialog" />
      ) : null}
      {dialog?.kind === 'sheet' ? <ItemSheet title={dialog.title} onEdit={dialog.edit} onDelete={dialog.remove} onClose={close} /> : null}
    </div>
  );
}
