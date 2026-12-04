import { App } from 'antd';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { useDocumentLinkMutation } from '../api/cabinetQueries';
import type { CabinetDocument } from '../model/cabinetTypes';

/** «Ochish»: imzolangan havola (10 daqiqa) yangi oynada. */
export function useOpenDocument() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const link = useDocumentLinkMutation();
  return (document: CabinetDocument) =>
    link.mutate(document.id, {
      onSuccess: ({ url }) => window.open(url, '_blank', 'noopener'),
      onError: (error) => notification.error({ title: t('wc.doc.linkFailed'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }),
    });
}
