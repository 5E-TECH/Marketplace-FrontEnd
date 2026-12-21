import { App } from 'antd';
import { useState } from 'react';
import { useLegalCountsQueries, useLegalDocumentsQueries } from '../../../features/legalDocuments/api/legalDocumentsQueries';
import { LEGAL_TYPES, type LegalType } from '../../../features/legalDocuments/model/legalTypes';
import { downloadLegalDocumentPdf } from '../../../features/sellerAuth/api/sellerAuthApi';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import type { useShellLayout } from '../../../layouts/AppShell/useShellLayout';
import type { SettingsLayout } from '../components/FraudSection';
import type { NavInfos } from './LegalNav';

/** Joriy versiya PDF i (`GET /legal/documents/{type}/pdf` — backend faqat joriy versiyani beradi). */
export function useLegalPdf() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const download = async (type: LegalType, version: string) => {
    setBusy(`${type}@${version}`);
    try {
      await downloadLegalDocumentPdf(type, version);
    } catch (error) {
      notification.error({ title: t('lgd.pdfError'), description: getApiErrorMessage(error), placement: 'bottomRight', duration: 5 });
    } finally {
      setBusy(null);
    }
  };
  return { busy, download, isBusy: (type: LegalType, version: string) => busy === `${type}@${version}` };
}

export const layoutOf = (layout: ReturnType<typeof useShellLayout>): SettingsLayout => (layout === 'phone' ? 'phone' : layout === 'desktop' ? 'desktop' : 'tablet');

/** Chap ro'yxat va tanlov uchun: joriy versiya, matnsizmi, qayta qabul kerak bo'lganlar (jurnal bo'lsa). */
export function useNavInfos(): NavInfos {
  const docs = useLegalDocumentsQueries();
  const counts = useLegalCountsQueries();
  const infos: NavInfos = {};
  LEGAL_TYPES.forEach((type, index) => {
    const doc = docs[index]?.data;
    infos[type] = { version: doc?.version ?? null, noText: doc ? doc.sections.length === 0 : false, reaccept: counts[index]?.data?.counts.reaccept ?? null };
  });
  return infos;
}
