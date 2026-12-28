import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Language = 'en' | 'ta';

interface LanguageState {
  language: Language;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => Language;
}

function syncDocumentLang(lang: Language) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
}

export const useLanguageStore = create<LanguageState>()(
  persist(
    (set, get) => ({
      language: 'en',

      setLanguage: (language: Language) => {
        syncDocumentLang(language);
        set({ language });
      },

      toggleLanguage: () => {
        const next: Language = get().language === 'en' ? 'ta' : 'en';
        syncDocumentLang(next);
        set({ language: next });
        return next;
      },
    }),
    {
      name: 'yoyo-cakes-language',
      onRehydrateStorage: () => (state) => {
        if (state?.language) {
          syncDocumentLang(state.language);
        }
      },
    }
  )
);
