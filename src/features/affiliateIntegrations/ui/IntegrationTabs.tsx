import { BookOpen, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { usePageBack } from '../../../shared/ui/PageHeader/pageTitle';
import ui from './integrationUi.module.css';

export type IntegrationTab = 'settings' | 'log' | 'keys';

const TABS: readonly { value: IntegrationTab; path: string; label: 'pb.tab.settings' | 'pb.tab.log' | 'pb.tab.keys' }[] = [
  { value: 'settings', path: '/affiliate/postback', label: 'pb.tab.settings' },
  { value: 'log', path: '/affiliate/postback/log', label: 'pb.tab.log' },
  { value: 'keys', path: '/affiliate/postback/keys', label: 'pb.tab.keys' },
];

export const DOCS_PATH = '/affiliate/postback/docs';

/**
 * «Postback va piksellar · Yuborilganlar jurnali · API kalitlari» (sotuvchi-postback-piksel, -yuborish-jurnali,
 * -api-kalitlar): har tab — alohida manzil va havola (saqlanmagan o'zgarish bo'lsa `useLeaveGuard` so'raydi), yuqori
 * qatorda «orqaga» yo'q (bitta bo'lim). O'ngda «Lid API hujjati» va tabning amali (kalitlarda «Yangi kalit»);
 * telefonda hujjat — tablar ostidagi ko'k havola.
 */
export function IntegrationTabs({ current, actions }: { current: IntegrationTab; actions?: ReactNode }) {
  const { t } = useTranslation();
  usePageBack('none');
  return (
    <>
      <div className={ui.topRow}>
        <div role="tablist" aria-label={t('pb.tabs')} className={ui.tabs}>
          {TABS.map((tab) => (
            <Link
              key={tab.value}
              to={tab.path}
              role="tab"
              aria-selected={current === tab.value}
              className={ui.tab}
            >
              {t(tab.label)}
            </Link>
          ))}
        </div>
        <div className={ui.topActions} data-docs-only={actions ? undefined : true}>
          <Link to={DOCS_PATH} className={ui.btn} data-size="sm" data-desktop-docs>
            <BookOpen aria-hidden />
            {t('pb.docsLink')}
          </Link>
          {actions}
        </div>
      </div>
      <Link to={DOCS_PATH} className={ui.docsLinkPhone}>
        <BookOpen aria-hidden />
        {t('pb.docsLink')}
        <ChevronRight aria-hidden />
      </Link>
    </>
  );
}
