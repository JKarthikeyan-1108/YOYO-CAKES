import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';

/**
 * Magnetic cursor-attracted wrapper (#03 Magnetic transition).
 * Gently shifts container + optional inner label toward pointer on desktop hover.
 */
export function MagneticWrapper({
  children,
  strength = 6,
  className = '',
}: {
  children?: ReactNode;
  strength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const relX = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const relY = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    setOffset({
      x: Math.max(-1, Math.min(1, relX)) * strength,
      y: Math.max(-1, Math.min(1, relY)) * (strength * 0.75),
    });
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setOffset({ x: 0, y: 0 })}
      style={{
        transform: `translate3d(${offset.x.toFixed(1)}px, ${offset.y.toFixed(1)}px, 0)`,
        transition:
          offset.x === 0 && offset.y === 0
            ? 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)'
            : 'transform 0.08s ease-out',
      }}
      className={className}
    >
      {children}
    </div>
  );
}

/**
 * Heart SVG with rising liquid wave fill (#10 Liquid Heart transition).
 */
export function LiquidHeart({ filled, size = 16 }: { filled: boolean; size?: number }) {
  const clipId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="overflow-visible"
    >
      <defs>
        <clipPath id={clipId}>
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        <g
          style={{
            transform: filled ? 'translateY(0px)' : 'translateY(24px)',
            transition: 'transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <path
            d="M-6 3 Q 0 1 6 3 T 18 3 T 30 3 V 26 H -6 Z"
            fill="currentColor"
            className={filled ? 'animate-liquid-slosh' : ''}
          />
        </g>
      </g>

      <path
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

/**
 * Press-and-hold safety button (#02 Hold to Confirm) whose fill drains back when released early.
 */
export function HoldToConfirmButton({
  onConfirm,
  holdDurationMs = 700,
  label,
  holdingLabel = 'Keep holding...',
  icon,
  className = '',
}: {
  onConfirm: () => void;
  holdDurationMs?: number;
  label: string;
  holdingLabel?: string;
  icon?: ReactNode;
  className?: string;
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number>(0);

  const stopHold = (reset = true) => {
    setHolding(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (reset) setProgress(0);
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const beginHold = () => {
    if (holding) return;
    setHolding(true);
    startRef.current = performance.now();

    const step = (now: number) => {
      const elapsed = now - startRef.current;
      const pct = Math.min(100, (elapsed / holdDurationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        stopHold(true);
        onConfirm();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  };

  return (
    <button
      type="button"
      onPointerDown={beginHold}
      onPointerUp={() => stopHold(true)}
      onPointerLeave={() => stopHold(true)}
      onPointerCancel={() => stopHold(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          beginHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          stopHold(true);
        }
      }}
      title="Hold to confirm"
      className={`relative overflow-hidden select-none rounded-xl border border-[var(--color-brand-border)] px-3 py-1.5 text-xs font-semibold text-[var(--color-brand-muted)] hover:border-red-300 hover:text-red-600 transition-colors cursor-pointer ${className}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 bg-red-500/20 pointer-events-none"
        style={{
          width: `${progress}%`,
          transition: holding ? 'none' : 'width 0.25s ease-out',
        }}
      />
      <span className="relative z-10 inline-flex items-center gap-1.5">
        {icon}
        <span>{holding ? holdingLabel : label}</span>
      </span>
    </button>
  );
}

/**
 * Rotating scalloped petal loader (Duet OTP checking spinner).
 */
export function PetalSpinner({ size = 28, className = '' }: { size?: number; className?: string }) {
  const petals = Array.from({ length: 8 });
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      aria-hidden="true"
      className={`animate-petal-spin ${className}`}
    >
      {petals.map((_, idx) => (
        <ellipse
          key={idx}
          cx="18"
          cy="6.5"
          rx="2.6"
          ry="4.8"
          fill="currentColor"
          opacity={0.25 + (idx / 8) * 0.75}
          transform={`rotate(${idx * 45} 18 18)`}
        />
      ))}
    </svg>
  );
}

/**
 * Scalloped verified seal badge (Duet verification confirmation pop).
 */
export function VerifiedScallopedBadge({ size = 44 }: { size?: number }) {
  return (
    <div
      style={{ width: size, height: size }}
      className="relative inline-flex items-center justify-center rounded-full bg-emerald-600 text-white shadow-md animate-verified-pop ring-4 ring-emerald-500/20"
    >
      <Check size={Math.round(size * 0.52)} strokeWidth={3} aria-hidden="true" />
    </div>
  );
}

/**
 * Button that smoothly morphs into an animated pill progress indicator when loading (#06 Button to Progress).
 */
export function ProgressMorphButton({
  loading,
  disabled,
  loadingLabel,
  children,
  className = '',
  type = 'submit',
  onClick,
}: {
  loading: boolean;
  disabled?: boolean;
  loadingLabel: string;
  children?: ReactNode;
  className?: string;
  type?: 'button' | 'submit' | 'reset';
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      onClick={onClick}
      className={`relative overflow-hidden transition-all duration-300 ${
        loading ? 'rounded-full opacity-95 cursor-wait' : ''
      } ${className}`}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/2 bg-white/30 rounded-full animate-progress-sweep pointer-events-none"
        />
      )}
      <span className="relative z-10 inline-flex items-center justify-center gap-2">
        {loading ? (
          <>
            <PetalSpinner size={18} />
            <span>{loadingLabel}</span>
          </>
        ) : (
          children
        )}
      </span>
    </button>
  );
}

/**
 * Segmented 6-digit OTP box UI wrapping one accessible input (daisyUI otp pattern + Duet shake/countdown).
 */
export function SegmentedOtpInput({
  value,
  onChange,
  placeholder,
  hasError,
  disabled,
  resendSeconds,
  testId = 'checkout-otp-input',
}: {
  value: string;
  onChange: (nextCode: string) => void;
  placeholder: string;
  hasError?: boolean;
  disabled?: boolean;
  resendSeconds?: number;
  testId?: string;
}) {
  const [focused, setFocused] = useState(false);

  return (
    <div className="space-y-1.5 flex-1 min-w-[200px]">
      <label
        className={`relative block cursor-text select-none ${hasError ? 'animate-shake' : ''}`}
        aria-label={placeholder}
      >
        <div className="grid grid-cols-6 gap-1.5 sm:gap-2">
          {Array.from({ length: 6 }).map((_, idx) => {
            const digit = value[idx] || '';
            const isCurrent = focused && (idx === value.length || (idx === 5 && value.length === 6));
            return (
              <div
                key={idx}
                aria-hidden="true"
                className={`h-11 rounded-xl border-2 flex items-center justify-center font-mono text-base font-extrabold transition-all ${
                  hasError
                    ? 'border-red-500 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                    : isCurrent
                    ? 'border-[var(--color-brand-primary-dark)] dark:border-[var(--color-brand-primary)] bg-[var(--color-brand-surface)] ring-2 ring-[var(--color-brand-primary)]/25 text-[var(--color-brand-chocolate)]'
                    : digit
                    ? 'border-[var(--color-brand-primary)] bg-[var(--color-brand-surface)] text-[var(--color-brand-chocolate)]'
                    : 'border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] text-[var(--color-brand-muted)]'
                }`}
              >
                {digit || (isCurrent ? <span className="w-0.5 h-5 bg-[var(--color-brand-primary-dark)] animate-pulse" /> : '')}
              </div>
            );
          })}
        </div>

        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          data-testid={testId}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-text"
        />
      </label>

      {typeof resendSeconds === 'number' && resendSeconds > 0 && (
        <p className="text-[11px] font-medium text-[var(--color-brand-muted)]">
          Resend code in <span className="font-mono font-bold">{resendSeconds}s</span>
        </p>
      )}
    </div>
  );
}
