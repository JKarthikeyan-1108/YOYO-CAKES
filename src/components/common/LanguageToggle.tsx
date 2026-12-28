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
      <button
        type="button"
        onClick={() => handleSelect('en')}
        aria-pressed={language === 'en'}
        className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
          language === 'en'
            ? 'bg-[var(--color-brand-primary-dark)] text-white shadow-2xs'
            : 'text-[var(--color-brand-chocolate)] hover:bg-[var(--color-brand-cream-dark)]'
        }`}
      >
        {t.langEnglish}
      </button>
      <button
        type="button"
        onClick={() => handleSelect('ta')}
        aria-pressed={language === 'ta'}
        className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
          language === 'ta'
            ? 'bg-[var(--color-brand-primary-dark)] text-white shadow-2xs'
            : 'text-[var(--color-brand-chocolate)] hover:bg-[var(--color-brand-cream-dark)]'
        }`}
      >
        {t.langTamil}
      </button>
    </div>
  );
}
