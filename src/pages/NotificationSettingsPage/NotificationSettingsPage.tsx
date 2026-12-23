import { TelegramCard } from '../../features/telegramBot/ui/TelegramCard';
import { TelegramTopicsCard } from '../../features/telegramBot/ui/TelegramTopicsCard';
import styles from './NotificationSettingsPage.module.css';

/**
 * «Bildirishnoma sozlamalari» (FE-59; umumiy-bildirishnoma-sozlama №51 — taxta chizilmagan, sotuvchi-profil /
 * optovik-profil kartalari uslubida): Telegram ulash, holat va uzish; kanal va hodisa jadvali. Sotuvchi — `/profile`
 * ichida, optovik — `/wholesaler/profile` ichida (yuqori qatorda «‹ Profil»).
 */
export default function NotificationSettingsPage() {
  return (
    <div className={styles.page} data-testid="tg-settings-page">
      <div className={styles.main}>
        <TelegramTopicsCard />
      </div>
      <div className={styles.side}>
        <TelegramCard variant="page" />
      </div>
    </div>
  );
}
