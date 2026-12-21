import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { currentUserLoaded } from '../../auth/model/authSlice';
import { setActiveLanguage } from '../../../shared/i18n/activeLanguage';

export type Language = 'uz' | 'ru' | 'en';

const LANGUAGE_STORAGE_KEY = 'markethub_language';

function readStoredLanguage(): Language {
  try {
    const language = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return language === 'uz' || language === 'ru' || language === 'en'
      ? language
      : 'uz';
  } catch {
    return 'uz';
  }
}

interface PreferencesState {
  language: Language;
}

const initialState: PreferencesState = {
  language: readStoredLanguage(),
};
setActiveLanguage(initialState.language);

function storeLanguage(language: Language) {
  setActiveLanguage(language);
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage bloklangan bo‘lsa tanlov joriy sessiyada Redux orqali ishlaydi.
  }
}

const preferencesSlice = createSlice({
  name: 'preferences',
  initialState,
  reducers: {
    languageChanged(state, action: PayloadAction<Language>) {
      state.language = action.payload;
      storeLanguage(action.payload);
    },
  },
  extraReducers: (builder) => {
    // FE-65 (BE-90): kirgandan keyin til manbai — profil (`/auth/me`, login, profil saqlandi). Boshqa qurilmada yoki
    // admin o'zgartirgan til shu yerda ochiladi. `en` — serverda yo'q, faqat brauzer tanlovi: ustidan yozilmaydi.
    // Backend tilni bermasa (eski versiya) — brauzerdagi tanlov qoladi.
    builder.addCase(currentUserLoaded, (state, action) => {
      const language = action.payload.language;
      if (!language || state.language === 'en' || state.language === language) return;
      state.language = language;
      storeLanguage(language);
    });
  },
});


export const { languageChanged } = preferencesSlice.actions;
export const preferencesReducer = preferencesSlice.reducer;
export const selectLanguage = (state: { preferences: PreferencesState }) =>
  state.preferences.language;
