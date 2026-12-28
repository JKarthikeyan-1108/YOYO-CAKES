import { Languages } from 'lucide-react';
import { useLanguageStore, type Language } from '@/stores/languageStore';
import { getTranslations } from '@/i18n/translations';
import { triggerHaptic } from '@/services/mobileService';

interface LanguageToggleProps {
  compact?: boolean;
  className?: string;
}

export default function LanguageToggle({ compact = false, className = '' }: LanguageToggleProps) {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  const t = getTranslations(language);

  const handleSelect = (lang: Language) => {
    triggerHaptic('light');
    setLanguage(lang);
  };

  return (
    <div
      role="group"
      aria-label={t.langToggleLabel}
      className={`inline-flex items-center rounded-lg border border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] p-0.5 ${className}`}
    >
      {!compact && (
        <Languages
          size={13}
          className="mx-1 text-[var(--color-brand-muted)] hidden md:block"
          aria-hidden="true"
        />
      )}
      <div className="relative grid grid-cols-2 items-center">
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/2 rounded-md bg-[var(--color-brand-primary-dark)] shadow-2xs tab-pill-glide"
          style={{ transform: language === 'ta' ? 'translateX(100%)' : 'translateX(0%)' }}
        />
        <button
          type="button"
          onClick={() => handleSelect('en')}
          aria-pressed={language === 'en'}
          className={`relative z-10 px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
            language === 'en'
              ? 'text-white'
              : 'text-[var(--color-brand-chocolate)] hover:opacity-80'
          }`}
        >
          {t.langEnglish}
        </button>
        <button
          type="button"
          onClick={() => handleSelect('ta')}
          aria-pressed={language === 'ta'}
          className={`relative z-10 px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
            language === 'ta'
              ? 'text-white'
              : 'text-[var(--color-brand-chocolate)] hover:opacity-80'
          }`}
        >
          {t.langTamil}
        </button>
      </div>
    </div>
  );
}
