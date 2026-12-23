import { TelegramCard } from '../../features/telegramBot/ui/TelegramCard';
import { useProfileViewQuery } from '../../features/wholesalerCabinet/api/profileQueries';
import type { CabinetProfileView } from '../../features/wholesalerCabinet/model/profileTypes';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { AccessSection } from './components/AccessSection';
import { BankSection } from './components/BankSection';
import { ContractSection } from './components/ContractSection';
import { DocumentsSection } from './components/DocumentsSection';
import { HeaderCard } from './components/HeaderCard';
import { SectionLoading } from './components/ProfileUi';
import { RequisitesSection } from './components/RequisitesSection';
import { SessionsSection } from './components/SessionsSection';
import styles from './WholesalerProfilePage.module.css';

/**
 * Optovik profili (FE-23, optovik-profil; TZ 8, BE-30): bosh karta va ikki ustun — chapda kompaniya va bank
 * rekvizitlari, hujjatlar; o'ngda komissiya shartnomasi, kabinetga kirish, faol sessiyalar. Rekvizit, bank va kirish
 * raqamini optovik o'zi o'zgartirmaydi — so'rov yuboradi, admin tasdiqlaydi (taklif endpointlari, profileApi).
 */
export default function WholesalerProfilePage() {
  const { t } = useTranslation();
  const profile = useProfileViewQuery();

  if (profile.isPending) {
    return (
      <div className={styles.page} aria-busy="true" data-testid="profile-loading">
        <div className={styles.columns}>
          <div className={styles.left}>
            <SectionLoading id="profile-loading-requisites" order="requisites" rows={5} title={t('wc.profile.req.loading')} />
            <SectionLoading id="profile-loading-bank" order="bank" rows={3} title={t('wc.profile.bank.loading')} />
          </div>
          <div className={styles.right}>
            <SectionLoading id="profile-loading-contract" order="contract" rows={3} title={t('wc.profile.contract.title')} />
            <SectionLoading id="profile-loading-access" order="access" rows={2} title={t('wc.profile.access.title')} />
          </div>
        </div>
      </div>
    );
  }

  if (!profile.data) {
    return (
      <div className={styles.page}>
        <section className={styles.section} data-gap="16" aria-labelledby="profile-error" data-testid="profile-error">
          <h2 id="profile-error" className={styles.loadingTitle}>{t('wc.profile.profile')}</h2>
          <LoadError variant="row" error={profile.error} title={t('wc.profile.loadFailed')} onRetry={() => void profile.refetch()} />
        </section>
      </div>
    );
  }

  const data: CabinetProfileView = profile.data;
  return (
    <div className={styles.page} data-testid="profile-page">
      <HeaderCard profile={data} />
      <div className={styles.columns}>
        <div className={styles.left}>
          <RequisitesSection profile={data} />
          <BankSection profile={data} />
          <DocumentsSection name={data.name} />
        </div>
        <div className={styles.right}>
          <ContractSection profile={data} />
          <AccessSection profile={data} />
          <SessionsSection />
          {/* Telegram xabarlari (FE-59, SOT-10): ulash, holat, uzish; xabar turlari — alohida sahifa. */}
          <TelegramCard variant="profile" settingsPath="/wholesaler/profile/notifications" />
        </div>
      </div>
    </div>
  );
}
