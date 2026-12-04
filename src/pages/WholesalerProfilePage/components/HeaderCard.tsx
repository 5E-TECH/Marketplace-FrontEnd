import { CircleAlert, CircleCheck } from 'lucide-react';
import type { WholesalerProfile } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { initials } from '../../../shared/lib/initials';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { useWhen } from '../model/profileFormat';
import styles from '../WholesalerProfilePage.module.css';

/** Bosh karta: avatar, nom, holat va shartnoma belgilari, «Yuridik shaxs · STIR · kabinet … dan · oxirgi faollik …». */
export function HeaderCard({ profile }: { profile: WholesalerProfile }) {
  const { t } = useTranslation();
  const when = useWhen();
  const signed = Boolean(profile.contractVersion || profile.contractNumber);
  const since = profile.cabinet?.openedAt ?? profile.contractAcceptedAt ?? profile.createdAt;
  const lastActive = profile.cabinet?.lastActiveAt;
  const line = [
    profile.legalType ? t(`wc.profile.legal.${profile.legalType}`) : null,
    profile.tin ? t('wc.profile.tinLine', { tin: profile.tin }) : null,
    since ? t('wc.profile.since', { date: tashkentDay(since) }) : null,
    lastActive ? t('wc.profile.lastActive', { time: when(lastActive) }) : null,
  ].filter(Boolean).join(' · ');

  return (
    <section className={styles.hero} aria-labelledby="profile-name" data-testid="profile-hero">
      <span className={styles.avatar} aria-hidden>{initials(profile.name)}</span>
      <div className={styles.heroText}>
        <div className={styles.heroTitle}>
          <h2 id="profile-name">{profile.name}</h2>
          <StatusBadge family="wholesaler" code={profile.status} />
          {signed ? (
            <Badge tone="success" icon={CircleCheck}>{t('wc.profile.contractSigned')}</Badge>
          ) : (
            <Badge tone="warning" icon={CircleAlert}>{t('wc.profile.contractMissing')}</Badge>
          )}
        </div>
        {line ? <p className={styles.heroLine}>{line}</p> : null}
      </div>
    </section>
  );
}
