import { App } from 'antd';
import { useCallback } from 'react';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import { useUpdateAuthProfileMutation } from '../../auth/api/useUpdateAuthProfileMutation';
import { selectAuthUser, selectImpersonation } from '../../auth/model/authSlice';
import { isUserLanguage } from '../../auth/model/authTypes';
import { isSessionEnded } from '../../../shared/api/apiError';
import { translate } from '../../../shared/i18n/useTranslation';
import { languageChanged, selectLanguage, type Language } from './preferencesSlice';

interface ChangeOptions {
  /**
   * Profilga yozish. Sukut: oddiy sessiyada — ha; boshqa foydalanuvchi nomidan kirilganda (admin) — yo'q: tez tugma
   * o'sha odamning tilini (va lid kartasidagi skriptini) jimgina almashtirmasin. Profil sahifasi aniq so'raydi.
   */
  persist?: boolean;
}

/**
 * Til almashtirish (FE-65, BE-90): ekran darhol yangi tilda; kirgan foydalanuvchida `uz`/`ru` profilga ham yoziladi
 * (`PATCH /auth/profile`) — keyingi kirishda va boshqa qurilmada shu til ochiladi, operator lid kartasidagi skriptni
 * shu tilda oladi. `en` va backend tilni bermasa (eski versiya) — faqat brauzerda. Saqlanmasa — oldingi til qaytadi.
 */
export function useChangeLanguage() {
  const dispatch = useAppDispatch();
  const { message } = App.useApp();
  const profileLanguage = useAppSelector(selectAuthUser)?.language;
  const impersonating = useAppSelector(selectImpersonation) !== null;
  const current = useAppSelector(selectLanguage);
  const update = useUpdateAuthProfileMutation();
  const { mutateAsync } = update;

  const change = useCallback(async (next: Language, { persist = !impersonating }: ChangeOptions = {}): Promise<boolean> => {
    if (next !== current) dispatch(languageChanged(next));
    if (!persist || !profileLanguage || !isUserLanguage(next) || profileLanguage === next) return true;
    try {
      await mutateAsync({ language: next });
      return true;
    } catch (error) {
      dispatch(languageChanged(current));
      // Sessiya tugagan bo'lsa «Sessiya tugadi» oynasi o'zi chiqadi.
      if (!isSessionEnded(error)) void message.error(translate(current, 'prf.lang.saveFailed'));
      return false;
    }
  }, [current, dispatch, impersonating, message, mutateAsync, profileLanguage]);

  return { change, saving: update.isPending };
}
