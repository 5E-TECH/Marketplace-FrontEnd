import { FileChartColumn, FlaskConical } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAdminProductsQuery } from '../../../../features/adminProducts/api/adminProductsQueries';
import { useDeliveryTestsQuery } from '../../../../features/deliveryTests/api/deliveryTestsQueries';
import { pickDefaultTest } from '../../../../features/deliveryTests/lib/deliveryTestRules';
import type { DeliveryTest } from '../../../../features/deliveryTests/model/deliveryTestTypes';
import { getApiErrorStatus } from '../../../../shared/api/apiError';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../../shared/lib/tashkentTime';
import type { SelectOption } from '../../../../shared/ui/SearchSelect/SearchSelect';
import type { SettingsLayout } from '../../components/FraudSection';
import base from '../../components/FraudSection.module.css';
import styles from '../Delivery.module.css';
import { LoadError, LoadingRow } from '../SettingsParts';
import { useModeText } from '../useModeText';
import ab from './DeliveryTests.module.css';
import { StartTestDialog, StopApplyDialog } from './DeliveryTestDialogs';
import { ArmMark, StateBadge } from './DeliveryTestParts';
import { DeliveryTestReport } from './DeliveryTestReport';

/** Tanlangan sinov manzilda (`?sinov=3`) — sahifa yangilansa yoki havola ulashilsa, o'sha hisobot ochiladi. */
const PARAM = 'sinov';
/** Mahsulot nomlari — ro'yxat va tanlash uchun birinchi 100 ta (Integratsiyalar filtridagidek). */
const PRODUCTS = { tab: 'ALL', search: '', page: 1, limit: 100 } as const;

type DialogState = { kind: 'start' } | { kind: 'stop' | 'apply'; test: DeliveryTest } | null;

/**
 * «Yetkazish rejimi A/B sinovi» (NRX-11, №191 admin-ab-test): «Yetkazish ko‘rinishi» ichida — sinovlar ro'yxati,
 * «Sinov boshlash», tanlangan sinov hisoboti, to'xtatish va natijani qo'llash. Hisobotdagi hamma son — serverniki.
 * Ikki element qaytaradi (ro'yxat kartasi va hisobot) — sahifa ularni o'z ustuniga joylaydi.
 */
export function DeliveryTestsSection({ layout }: { layout: SettingsLayout }) {
  const { t } = useTranslation();
  const modeText = useModeText();
  const query = useDeliveryTestsQuery();
  const products = useAdminProductsQuery(PRODUCTS);
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<DialogState>(null);
  const tests = useMemo(() => query.data ?? [], [query.data]);
  const names = useMemo(() => new Map((products.data?.items ?? []).map((item) => [item.id, item.name])), [products.data]);
  const productName = (id: string) => names.get(id) ?? t('dlt.productFallback', { id });
  const options = useMemo<SelectOption[]>(
    () => (products.data?.items ?? [])
      .filter((item) => item.status === 'ACTIVE')
      .map((item) => ({ value: item.id, label: item.name, description: item.shop?.name ?? undefined })),
    [products.data],
  );

  const requested = params.get(PARAM);
  const selected = tests.find((test) => test.id === requested) ?? pickDefaultTest(tests);
  const select = (id: string) => {
    const next = new URLSearchParams(params);
    next.set(PARAM, id);
    setParams(next, { replace: true });
  };
  const phone = layout === 'phone';
  const period = (test: DeliveryTest) => `${tashkentDateTime(test.startsAt)} – ${tashkentDateTime(test.stoppedAt ?? test.endsAt)}`;

  let body: ReactNode;
  if (query.isError && !query.data) {
    const forbidden = getApiErrorStatus(query.error) === 403;
    body = (
      <LoadError
        error={query.error}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
        title={forbidden ? t('dlt.forbidden') : t('dlt.loadError')}
        text={forbidden ? t('dlt.forbiddenText') : t('dlt.loadErrorText')}
      />
    );
  } else if (query.isPending) {
    body = <LoadingRow />;
  } else if (tests.length === 0) {
    body = (
      <div className={ab.empty} data-testid="ab-empty">
        <p className={ab.emptyTitle}>{t('dlt.emptyTitle')}</p>
        <p className={ab.emptyText}>{t('dlt.emptyText')}</p>
      </div>
    );
  } else if (phone) {
    body = (
      <ul className={ab.list} aria-label={t('dlt.caption')} data-testid="ab-rows">
        {tests.map((test) => {
          const active = selected?.id === test.id;
          return (
            <li key={test.id} className={ab.item} data-selected={active || undefined} data-testid={`ab-row-${test.id}`}>
              <span className={ab.itemTop}>
                <span className={ab.itemName}>{t('dlt.testNo', { id: test.id })} · {productName(test.productId)}</span>
                <StateBadge state={test.state} />
              </span>
              <p className={ab.itemLine}><ArmMark arm="A" />{modeText(test.modeA)} · <ArmMark arm="B" />{modeText(test.modeB)}</p>
              <p className={ab.itemLine}>{period(test)}</p>
              <p className={ab.itemLine}>{t('dlt.pagesSplit', { a: test.pagesA, b: test.pagesB })}</p>
              <button type="button" className={`${base.button} ${base.secondary} ${ab.itemButton} ${ab.selectButton}`} aria-pressed={active} onClick={() => select(test.id)} data-testid={`ab-open-${test.id}`}>
                <FileChartColumn aria-hidden />{t('dlt.openReport')}
              </button>
            </li>
          );
        })}
      </ul>
    );
  } else {
    body = (
      <div className={styles.tableBox}>
        <table className={styles.table} data-testid="ab-rows">
          <caption className={base.srOnly}>{t('dlt.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('dlt.colTest')}</th>
              <th scope="col">{t('dlt.colModes')}</th>
              <th scope="col">{t('dlt.colPeriod')}</th>
              <th scope="col" className={styles.right}>{t('dlt.colPages')}</th>
              <th scope="col" className={styles.right}><span className={base.srOnly}>{t('dlt.openReport')}</span></th>
            </tr>
          </thead>
          <tbody>
            {tests.map((test) => {
              const active = selected?.id === test.id;
              return (
                <tr key={test.id} className={active ? ab.rowSelected : undefined} data-testid={`ab-row-${test.id}`}>
                  <td>
                    <span className={ab.testName}>{t('dlt.testNo', { id: test.id })} · {productName(test.productId)}</span>
                    <StateBadge state={test.state} />
                  </td>
                  <td>
                    <span className={ab.modes}>
                      <span><ArmMark arm="A" /><strong>{modeText(test.modeA)}</strong></span>
                      <span><ArmMark arm="B" /><strong>{modeText(test.modeB)}</strong></span>
                    </span>
                  </td>
                  <td className={styles.num}>{tashkentDateTime(test.startsAt)}<span className={styles.cellSub}>{t('dlt.until', { at: tashkentDateTime(test.stoppedAt ?? test.endsAt) })}</span></td>
                  <td className={`${styles.num} ${styles.right}`}>{t('dlt.pagesSplit', { a: test.pagesA, b: test.pagesB })}</td>
                  <td className={styles.right}>
                    <button type="button" className={`${base.button} ${base.secondary} ${ab.selectButton}`} aria-pressed={active} onClick={() => select(test.id)} data-testid={`ab-open-${test.id}`}>
                      <FileChartColumn aria-hidden />{t('dlt.openReport')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  const busy = tests.some((test) => test.state === 'RUNNING' || test.state === 'SCHEDULED');
  return (
    <>
      <section className={styles.card} data-layout={layout} data-gap="14" aria-labelledby="ab-title" data-testid="ab-card">
        <div className={base.head}>
          <div className={styles.headText}>
            <h2 id="ab-title" className={base.title}>{t('dlt.title')}</h2>
            <p className={base.desc}>{t('dlt.desc')}</p>
          </div>
          <button
            type="button"
            className={`${base.button} ${base.primary} ${phone ? base.large : ''}`}
            aria-haspopup="dialog"
            onClick={() => setDialog({ kind: 'start' })}
            disabled={query.isError && !query.data}
            data-testid="ab-start"
          >
            <FlaskConical aria-hidden />{t('dlt.startButton')}
          </button>
        </div>
        {busy ? <p className={styles.smallNote}>{t('dlt.runningNote')}</p> : null}
        {body}
      </section>
      {selected ? (
        <DeliveryTestReport
          key={selected.id}
          test={selected}
          productName={productName(selected.productId)}
          layout={layout}
          onStop={() => setDialog({ kind: 'stop', test: selected })}
          onApply={() => setDialog({ kind: 'apply', test: selected })}
        />
      ) : null}
      {dialog?.kind === 'start' ? (
        <StartTestDialog
          products={options}
          productsLoading={products.isPending}
          layout={layout}
          onClose={() => setDialog(null)}
          onStarted={(test) => select(test.id)}
        />
      ) : null}
      {dialog && dialog.kind !== 'start' ? (
        <StopApplyDialog
          key={`${dialog.kind}-${dialog.test.id}`}
          test={dialog.test}
          productName={productName(dialog.test.productId)}
          mode={dialog.kind}
          layout={layout}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </>
  );
}
