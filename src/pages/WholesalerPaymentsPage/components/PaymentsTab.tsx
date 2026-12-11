import type { UseQueryResult } from '@tanstack/react-query';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useCabinetDashboardQuery, useCabinetProductsQuery, useCabinetProfileQuery, useCabinetSettlementQuery } from '../../../features/wholesalerCabinet/api/cabinetQueries';
import { formulaText, salesFormula, writtenTotal, type FormulaPart } from '../../../features/wholesalerCabinet/lib/moneyView';
import { accountTail, dayLabel, nextSettlementDay } from '../../../features/wholesalerCabinet/lib/panelStats';
import type { CabinetMoney, CabinetSettlement, WholesalerProfile } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import type { MoneyExtras } from '../../../features/wholesalerCabinet/model/paymentTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../WholesalerPaymentsPage.module.css';
import { ActCard } from './ActCard';
import { MovementsCard } from './MovementsCard';

const PROFILE_PATH = '/wholesaler/profile';
const REQUISITES = ['bankName', 'bankMfo', 'bankAccount', 'tin'] as const;

type PanelMoney = CabinetMoney & MoneyExtras;

/** «To'lovlar» (optovik-tolovlar): rekvizit ogohlantirishi, pul holati, keyingi akt, oxirgi akt-sverka, pul harakatlari. */
export function PaymentsTab({ settlements }: { settlements: UseQueryResult<CabinetSettlement[]> }) {
  const profile = useCabinetProfileQuery();
  const dashboard = useCabinetDashboardQuery();
  const products = useCabinetProductsQuery();
  const latest = settlements.data?.[0];
  const act = useCabinetSettlementQuery(latest?.id);
  const money: PanelMoney | undefined = dashboard.data?.money;
  const nextAct = nextSettlementDay();

  const formula = useMemo<FormulaPart[] | null>(() => {
    if (!money || !dashboard.data) return null;
    const written = writtenTotal(money);
    // Taklif §2: backend formulasi (yig'indi mos bo'lsa); bo'lmasa sotilgan dona × hozirgi bazaviy narx.
    const given = money.formula?.map((part) => ({ quantity: part.quantity, price: part.basePrice })) ?? null;
    if (given?.length && given.reduce((sum, part) => sum + part.quantity * part.price, 0) === written) return given;
    const prices = new Map((products.data ?? []).map((item) => [item.id, item.basePrice] as const));
    return salesFormula(dashboard.data.stock, prices, written);
  }, [money, dashboard.data, products.data]);

  const productOptions = useMemo(() => {
    const seen = new Map<string, string>();
    (dashboard.data?.stock ?? []).forEach((row) => seen.set(row.productId, row.productName));
    return [...seen.entries()].map(([value, label]) => ({ value, label }));
  }, [dashboard.data]);

  return (
    <>
      <RequisitesBanner profile={profile.data ?? null} />
      <div className={styles.moneyRow}>
        <div className={styles.moneyCol}>
          <MoneyCard
            money={money ?? null}
            soldUnits={dashboard.data ? dashboard.data.stockTotals.sold : null}
            formula={formula}
            updatedAt={dashboard.dataUpdatedAt}
            error={dashboard.isError && !dashboard.data ? dashboard.error : null}
            onRetry={() => void dashboard.refetch()}
          />
        </div>
        <div className={styles.whenCol}>
          <WhenCard nextAct={nextAct} returnDays={latest?.returnWindowDays ?? null} account={profile.data?.bankAccount ?? null} />
        </div>
      </div>
      <ActCard settlement={latest ?? null} loading={settlements.isPending} error={settlements.isError && !settlements.data ? settlements.error : null} onRetry={() => void settlements.refetch()} act={act.data ?? null} account={profile.data?.bankAccount ?? null} />
      <MovementsCard products={productOptions} nextAct={nextAct} />
    </>
  );
}

/** «Bank rekvizitlari to'liq emas» (holatlar 4): bank fayli tuzilmaydi — pul «to'lanadigan»da qoladi (BE-33 409). */
function RequisitesBanner({ profile }: { profile: WholesalerProfile | null }) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  if (!profile) return null;
  const missing = REQUISITES.filter((key) => !String(profile[key] ?? '').trim());
  if (!missing.length) return null;
  const fields = missing.map((key) => t(`wp.req.field.${key}`)).join(', ');
  return (
    <div className={cabinet.banner} data-tone="warning" role="status" data-testid="payments-requisites">
      <div className={cabinet.bannerBody}>
        <TriangleAlert aria-hidden />
        <div>
          <p className={cabinet.bannerTitle}>{t(phone ? 'wp.req.titleShort' : 'wp.req.title')}</p>
          <p className={cabinet.bannerText}>{t('wp.req.missing', { fields })} {t(phone ? 'wp.req.textShort' : 'wp.req.text')}</p>
        </div>
      </div>
      <Link to={PROFILE_PATH} className={cabinet.bannerAction}>{t('wp.when.profile')}<ChevronRight aria-hidden /></Link>
    </div>
  );
}

interface MoneyCardProps {
  /** `null` — yuklanmoqda (yoki xato). */
  money: PanelMoney | null;
  /** Panel `stockTotals.sold` (BE-30: sotilgan = yozilgan dona) — «Jami yozilgan: … · 187 dona». */
  soldUnits: number | null;
  formula: FormulaPart[] | null;
  updatedAt: number;
  error: unknown;
  onRetry: () => void;
}

/**
 * «Pul holati» (OPT-3): to'lanadigan, ushlab turilgan, to'langan — `GET /wholesaler/dashboard` → `money` (moliya
 * hisobi, BE-30); jami yozilgan — uchalasining yig'indisi. Sahifa summani o'zi hisoblamaydi.
 */
function MoneyCard({ money, soldUnits, formula, updatedAt, error, onRetry }: MoneyCardProps) {
  const { t } = useTranslation();
  const sum = (value: number) => t('wp.sum', { amount: formatMoney(value) });
  const withQty = (count: number | null | undefined, text: string) => (typeof count === 'number' ? t('wp.money.qty', { count: formatMoney(count), text }) : text);
  const loading = !money && !error;
  const written = money ? writtenTotal(money) : 0;
  const empty = money !== null && written === 0;

  const payableSub = !money ? '' : empty ? t('wp.money.payableNone') : withQty(money.payableQty, t(money.paid > 0 ? 'wp.money.payableSubPaid' : 'wp.money.payableSub'));
  const heldSub = !money ? '' : money.held > 0 && typeof money.heldQty === 'number' ? withQty(money.heldQty, t('wp.money.heldSub')) : t('wp.money.heldNone');

  return (
    <section className={cabinet.card} aria-labelledby="wp-money-title" aria-busy={loading || undefined} data-testid="payments-money">
      <div className={styles.head}>
        <div className={styles.headTitle}>
          <h2 id="wp-money-title">{t('wp.money.title')}</h2>
          <span>{money && updatedAt ? t('wp.money.sub', { time: tashkentClock(updatedAt) }) : t('wp.money.subLoading')}</span>
        </div>
      </div>
      {error ? (
        <LoadError error={error} onRetry={onRetry} variant="row" text={t('wp.money.error')} />
      ) : (
        <>
          <div className={styles.amount}>
            <span className={styles.amountLabel}>{t('wp.money.payable')}</span>
            {money ? (
              <>
                <span className={styles.amountValue} data-testid="payments-payable">{formatMoney(money.payable)}<span>{t('wp.currency')}</span></span>
                <span className={styles.sub}>{payableSub}</span>
              </>
            ) : <span className={styles.bone} data-size="money" aria-hidden />}
          </div>
          {money && !empty ? (
            <div className={styles.barBlock}>
              <div className={styles.bar} role="img" aria-label={t('wp.money.barAria', { payable: formatMoney(money.payable), held: formatMoney(money.held) })}>
                {money.payable > 0 ? <span data-part="payable" style={{ flexGrow: money.payable }} /> : null}
                {money.held > 0 ? <span data-part="held" style={{ flexGrow: money.held }} /> : null}
              </div>
              <ul className={styles.legend}>
                <li><span data-part="payable" aria-hidden />{t('wp.money.legendPayable')}</li>
                <li><span data-part="held" aria-hidden />{t('wp.money.legendHeld')}</li>
              </ul>
            </div>
          ) : null}
          {money ? (
            <div className={styles.stats}>
              <div className={styles.stat}>
                <div><span className={styles.statLabel}>{t('wp.money.held')}</span><span className={styles.statValue} data-testid="payments-held">{sum(money.held)}</span></div>
                <p>{heldSub}</p>
              </div>
              <div className={styles.stat}>
                <div><span className={styles.statLabel}>{t('wp.money.paid')}</span><span className={styles.statValue} data-testid="payments-paid">{sum(money.paid)}</span></div>
                <p>{money.paid > 0 ? t('wp.money.paidSub') : t('wp.money.paidNone')}</p>
              </div>
            </div>
          ) : null}
          {money && !empty ? (
            <>
              <p className={styles.written} data-testid="payments-written">
                {t('wp.money.written')} <strong>{sum(written)}</strong>
                {typeof soldUnits === 'number' ? t('wp.money.writtenQty', { count: formatMoney(soldUnits) }) : t('wp.money.writtenTail')}
              </p>
              {formula ? <p className={styles.note}>{formulaText(formula)}</p> : null}
            </>
          ) : null}
          <p className={styles.note}>{t('wp.money.note')}</p>
        </>
      )}
    </section>
  );
}

/** «Pul qachon keladi»: har dushanba 09:00 akt (BE-33 cron), qaytarish muddati — aktdan, o'tkazma hisobi — profildan. */
function WhenCard({ nextAct, returnDays, account }: { nextAct: string; returnDays: number | null; account: string | null }) {
  const { t } = useTranslation();
  const tail = accountTail(account);
  return (
    <section className={cabinet.card} aria-labelledby="wp-when-title" data-testid="payments-when">
      <div className={styles.head}>
        <div className={styles.headTitle}><h2 id="wp-when-title">{t('wp.when.title')}</h2></div>
      </div>
      <dl className={styles.facts}>
        <div><dt>{t('wp.when.act')}</dt><dd>{t('wp.when.actValue')}</dd></div>
        <div><dt>{t('wp.when.next')}</dt><dd>{t('wp.when.nextValue', { date: dayLabel(nextAct) })}</dd></div>
        <div><dt>{t('wp.when.includes')}</dt><dd>{t('wp.when.includesValue')}</dd></div>
        <div>
          <dt>{t('wp.when.window')}</dt>
          <dd>{returnDays ? t('wp.when.windowValue', { days: returnDays }) : <span className={styles.tbd}>{t('wp.when.windowTbd')}</span>}</dd>
        </div>
        <div><dt>{t('wp.when.transfer')}</dt><dd>{tail ? t('wp.when.transferValue', { last4: tail }) : t('wp.dash')}</dd></div>
        <div><dt>{t('wp.when.payDay')}</dt><dd><span className={styles.tbd}>{t('wp.when.payDayTbd')}</span></dd></div>
      </dl>
      <p className={styles.note}>{t('wp.when.note')}</p>
      <div>
        <Link to={PROFILE_PATH} className={cabinet.link}>{t('wp.when.profile')}<ChevronRight aria-hidden /></Link>
      </div>
    </section>
  );
}
