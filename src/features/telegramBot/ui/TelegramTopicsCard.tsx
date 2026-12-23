import { App, Skeleton } from 'antd';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { useTelegramConnectionQuery, useTelegramTopicMutation } from '../api/telegramQueries';
import { topicTexts } from '../lib/telegramRules';
import s from './telegram.module.css';

/**
 * «Xabar turlari» — kanal va hodisa jadvali (umumiy-bildirishnoma-sozlama №51: «qaysi xabar qaysi kanalga»): har
 * hodisa kabinetda doim ko'rinadi, Telegram’da — belgi bo'yicha (`PATCH /notifications/telegram/topics/{topic}`).
 * O'chirilgan tur faqat Telegram’ga ketmaydi; SMS va kabinet xabari o'zgarmaydi (BE-84). Turlar ro'yxati — serverdan,
 * rolga qarab (sotuvchi va optovikniki har xil).
 */
export function TelegramTopicsCard() {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const query = useTelegramConnectionQuery();
  const mutation = useTelegramTopicMutation();
  const data = query.data;

  const toggle = (key: string, enabled: boolean, title: string) => {
    mutation.mutate(
      { key, enabled },
      {
        onSuccess: () => void message.success(enabled ? t('tg.topics.on', { name: title }) : t('tg.topics.off', { name: title })),
        onError: (error) => void message.error(getApiErrorMessage(error)),
      },
    );
  };

  return (
    <section className={s.card} aria-labelledby="tg-topics-title" data-testid="tg-topics">
      <div className={s.head}>
        <div className={s.headText}>
          <h2 id="tg-topics-title">{t('tg.topics.title')}</h2>
          <p className={s.sub}>{t('tg.topics.sub')}</p>
        </div>
      </div>

      {data ? (
        <>
          <table className={s.table}>
            <caption>{t('tg.topics.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('tg.topics.col.event')}</th>
                <th scope="col" data-channel>{t('tg.topics.col.cabinet')}</th>
                <th scope="col" data-channel>{t('tg.topics.col.telegram')}</th>
              </tr>
            </thead>
            <tbody>
              {data.topics.map((topic) => {
                const { title, description } = topicTexts(topic, t);
                return (
                  <tr key={topic.key} data-testid="tg-topic" data-key={topic.key} data-enabled={topic.enabled}>
                    <th scope="row">
                      <span className={s.topic}>
                        <span className={s.topicTitle}>{title}</span>
                        {description ? <span className={s.sub}>{description}</span> : null}
                      </span>
                    </th>
                    <td>
                      <label className={s.check} data-disabled title={t('tg.topics.cabinetAlways')}>
                        <span className={s.cellLabel}>{t('tg.topics.col.cabinet')}</span>
                        <CheckBox checked disabled aria-label={t('tg.topics.cabinetAria', { name: title })} />
                      </label>
                    </td>
                    <td>
                      <label className={s.check}>
                        <span className={s.cellLabel}>{t('tg.topics.col.telegram')}</span>
                        <CheckBox
                          checked={topic.enabled}
                          onChange={(event) => toggle(topic.key, event.target.checked, title)}
                          aria-label={t('tg.topics.telegramAria', { name: title })}
                          data-testid="tg-topic-telegram"
                        />
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {data.status === 'ACTIVE' ? null : <p className={s.note} data-testid="tg-topics-pending">{t('tg.topics.notLinked')}</p>}
          <p className={s.note}>{t('tg.topics.note')}</p>
        </>
      ) : query.isError ? (
        <LoadError variant="row" error={query.error} title={t('tg.topics.loadFailed')} onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton active title={false} paragraph={{ rows: 4 }} />
      )}
    </section>
  );
}
