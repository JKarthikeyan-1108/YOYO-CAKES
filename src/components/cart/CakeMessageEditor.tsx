import { Sparkles, Eye } from 'lucide-react';
import { useLanguageStore } from '@/stores/languageStore';
import { getTranslations } from '@/i18n/translations';

export const CAKE_MESSAGE_MAX_LENGTH = 30;

interface CakeMessagePreviewInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  label?: string;
  placeholder?: string;
  inputId?: string;
  compact?: boolean;
  'data-testid'?: string;
}

export function CakeMessagePreviewInput({
  value,
  onChange,
  label,
  placeholder,
  inputId,
  compact = false,
  'data-testid': testId,
}: CakeMessagePreviewInputProps) {
  const language = useLanguageStore((s) => s.language);
  const t = getTranslations(language);
  const safeValue = (value || '').slice(0, CAKE_MESSAGE_MAX_LENGTH);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="text-xs font-bold text-[var(--color-brand-chocolate)] flex items-center gap-1.5"
        >
          <Sparkles
            size={13}
            className="text-[var(--color-brand-primary-dark)] dark:text-[var(--color-brand-primary)] flex-shrink-0"
            aria-hidden="true"
          />
          <span>{label || t.cakeMessageTitle}</span>
        </label>
        <span className="text-[11px] font-mono text-[var(--color-brand-muted)]">
          {safeValue.length}/{CAKE_MESSAGE_MAX_LENGTH}
        </span>
      </div>

      <input
        id={inputId}
        type="text"
        maxLength={CAKE_MESSAGE_MAX_LENGTH}
        value={safeValue}
        onChange={(e) => onChange(e.target.value.slice(0, CAKE_MESSAGE_MAX_LENGTH))}
        placeholder={placeholder || t.cakeMessagePlaceholder}
        data-testid={testId}
        className={`w-full px-3 py-2 rounded-xl border border-[var(--color-brand-border)] focus:border-[var(--color-brand-primary)] outline-none text-xs text-[var(--color-brand-chocolate)] placeholder:text-[var(--color-brand-muted)] bg-[var(--color-brand-surface-elevated)] ${
          compact ? '' : 'sm:text-sm'
        }`}
      />

      {/* Live Cake Plaque Preview */}
      <div
        data-testid={testId ? `${testId}-preview` : undefined}
        className="rounded-xl border border-[var(--color-brand-border)] bg-gradient-to-r from-[#2D1810] to-[#4A2818] text-amber-100 px-3.5 py-2.5 shadow-inner"
      >
        <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-amber-300/80 font-bold mb-1">
          <span className="inline-flex items-center gap-1">
            <Eye size={11} aria-hidden="true" />
            {t.cakeMessagePreviewLabel}
          </span>
          <span>{t.cakeMessageMaxChars}</span>
        </div>
        <p className="font-heading italic text-sm text-center min-h-[20px] break-words text-amber-50">
          {safeValue ? `"${safeValue}"` : t.cakeMessagePreviewEmpty}
        </p>
      </div>
    </div>
  );
}
