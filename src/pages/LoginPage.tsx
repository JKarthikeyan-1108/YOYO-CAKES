import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  ShieldCheck,
  Sparkles,
  Truck,
  Star,
  Heart,
  CheckCircle2,
  X,
  User,
  ChevronLeft,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuthStore } from '@/stores/authStore';
import { useThemeStore } from '@/stores/themeStore';
import { motion, AnimatePresence, stagger, useReducedMotion } from 'motion/react';
import BrandLogo from '@/components/common/BrandLogo';
import {
  ProgressMorphButton,
  VerifiedScallopedBadge,
  PetalSpinner,
} from '@/components/common/MicroInteractions';
import { triggerHaptic, syncMobileStatusBar } from '@/services/mobileService';

type AuthPanelMode = 'login' | 'signup' | 'admin' | 'forgot';

interface LoginPageProps {
  initialMode?: 'login' | 'signup';
}

const LIQUID_EASE = [0.65, 0, 0.35, 1] as const;

// Matched 2-cubic-Bezier command sequences so motion.path morphs `d` smoothly without snapping
const LOGIN_WAVE_PATH =
  'M0,48 C240,86 480,76 720,56 C960,36 1200,32 1440,42 L1440,120 L0,120 Z';
const SIGNUP_WAVE_PATH =
  'M0,56 C160,104 380,10 720,42 C1040,72 1260,8 1440,26 L1440,120 L0,120 Z';

const RIBBON_LAYERS = [
  {
    color: 'rgba(91, 59, 45, 0.62)',
    path: 'M0,58 C240,12 520,108 920,34 C1180,-10 1320,76 1440,36 L1440,120 L0,120 Z',
  },
  {
    color: 'rgba(166, 123, 91, 0.56)',
    path: 'M0,70 C300,110 620,16 1020,60 C1220,84 1340,20 1440,48 L1440,120 L0,120 Z',
  },
  {
    color: 'rgba(220, 188, 161, 0.52)',
    path: 'M0,44 C380,96 760,24 1140,78 C1290,98 1380,34 1440,56 L1440,120 L0,120 Z',
  },
  {
    color: 'rgba(243, 226, 208, 0.45)',
    path: 'M0,66 C420,26 840,96 1120,68 C1280,52 1360,44 1440,40 L1440,120 L0,120 Z',
  },
] as const;

const ribbonContainerVariants = {
  hidden: {},
  visible: {
    transition: {
      delayChildren: stagger(0.055),
    },
  },
  exit: {
    transition: {
      delayChildren: stagger(0.04, { from: 'last' }),
    },
  },
};

const ribbonLayerVariants = {
  hidden: (dir: 'forward' | 'reverse') => ({
    opacity: 0,
    y: dir === 'forward' ? 34 : -24,
    scaleY: 0.78,
  }),
  visible: (dir: 'forward' | 'reverse') => ({
    opacity: [0, 0.92, 0.72, 0],
    y: dir === 'forward' ? [34, -10, -18, -28] : [-24, 10, 16, 28],
    scaleY: [0.78, 1.18, 1.06, 0.85],
    transition: {
      duration: 0.74,
      times: [0, 0.3, 0.7, 1],
      ease: LIQUID_EASE,
    },
  }),
  exit: {
    opacity: 0,
    transition: { duration: 0.15 },
  },
};

/**
 * Custom split-merge dual-lobe interlocking emblem (recreates the Duet-style lockup for YOYO).
 */
function SplitMergeEmblem({ size = 30, reduceMotion = false }: { size?: number; reduceMotion?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className="flex-shrink-0 overflow-visible"
    >
      <circle cx="20" cy="20" r="19" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
      <motion.g
        initial={reduceMotion ? false : { opacity: 0, x: -18, y: -10, rotate: -32, scale: 0.8 }}
        animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.7, ease: [0.22, 1, 0.36, 1] }}
        style={{ transformOrigin: '20px 20px' }}
      >
        <path
          d="M20 7C13.5 7 9.5 11.5 9.5 17C9.5 21.8 13.8 23.6 18.6 21C21.2 19.6 22.8 17.5 21.4 13.2C20.6 10.6 22.4 7.5 20 7Z"
          fill="#FFF8F0"
        />
      </motion.g>
      <motion.g
        initial={reduceMotion ? false : { opacity: 0, x: 18, y: 10, rotate: 32, scale: 0.8 }}
        animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.7, ease: [0.22, 1, 0.36, 1] }}
        style={{ transformOrigin: '20px 20px' }}
      >
        <path
          d="M20 33C26.5 33 30.5 28.5 30.5 23C30.5 18.2 26.2 16.4 21.4 19C18.8 20.4 17.2 22.5 18.6 26.8C19.4 29.4 17.6 32.5 20 33Z"
          fill="#E5B88F"
          fillOpacity="0.88"
        />
      </motion.g>
    </svg>
  );
}

export default function LoginPage({ initialMode = 'login' }: LoginPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const redirectParam = new URLSearchParams(location.search).get('redirect');
  const from = redirectParam || (location.state as any)?.from?.pathname || '/';

  const { user, isAdmin, login, register, adminLogin, loginWithGoogle, resetPassword, error, clearError, loading } =
    useAuthStore();

  const isAdminIntent =
    new URLSearchParams(location.search).get('admin') === 'true' || location.pathname.includes('/admin');

  const [selectedMode, setSelectedMode] = useState<AuthPanelMode | null>(null);
  const mode: AuthPanelMode = selectedMode ?? (isAdminIntent ? 'admin' : initialMode);
  const [morphKey, setMorphKey] = useState(0);
  const [morphDirection, setMorphDirection] = useState<'forward' | 'reverse' | null>(null);
  const morphTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (morphTimerRef.current !== null) window.clearTimeout(morphTimerRef.current);
    };
  }, []);

  // Clear any previous errors on mount
  useEffect(() => {
    clearError();
  }, [clearError]);

  const [signupVerified, setSignupVerified] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  // If already authenticated, redirect away (unless showing signup verified celebration)
  useEffect(() => {
    if (user && !signupVerified) {
      if (isAdmin && isAdminIntent) {
        navigate('/admin/products', { replace: true });
      } else {
        navigate(from, { replace: true });
      }
    }
  }, [user, isAdmin, isAdminIntent, signupVerified, from, navigate]);

  // Customer Login / Sign Up fields (Email & Password stay mounted across in-place morph)
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Admin fields
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  const switchMode = (nextMode: AuthPanelMode) => {
    if (nextMode === mode) return;
    triggerHaptic('selection');
    clearError();
    setSignupVerified(false);
    setResetSent(false);

    const goingToSignup = nextMode === 'signup';
    const leavingSignup = mode === 'signup' && nextMode !== 'signup';
    if (goingToSignup || leavingSignup) {
      setMorphDirection(goingToSignup ? 'forward' : 'reverse');
      setMorphKey((k) => k + 1);
      if (morphTimerRef.current !== null) window.clearTimeout(morphTimerRef.current);
      morphTimerRef.current = window.setTimeout(() => setMorphDirection(null), 780);
    }

    setSelectedMode(nextMode);
  };

  const handleCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    triggerHaptic('heavy');

    if (mode === 'forgot') {
      if (!email.trim()) {
        triggerHaptic('error');
        toast.error('Please enter your email address first.');
        return;
      }
      try {
        await resetPassword(email.trim());
        triggerHaptic('success');
        setResetSent(true);
        toast.success('Password reset instructions dispatched to your email!');
      } catch {
        triggerHaptic('error');
      }
      return;
    }

    if (mode === 'signup') {
      if (!name.trim() || !email.trim() || !password) {
        triggerHaptic('error');
        toast.error('Please fill in all fields.');
        return;
      }
      if (password.length < 6) {
        triggerHaptic('error');
        toast.error('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        triggerHaptic('error');
        toast.error('Passwords do not match.');
        return;
      }
      try {
        await register(email.trim(), password, name.trim());
        triggerHaptic('success');
        setSignupVerified(true);
        toast.success('Account created! Verification email sent.');
        window.setTimeout(() => {
          navigate(from, { replace: true });
        }, 1400);
      } catch {
        triggerHaptic('error');
      }
      return;
    }

    try {
      await login(email, password);
      triggerHaptic('success');
      toast.success('Welcome back to YOYO CAKES!');
      navigate(from, { replace: true });
    } catch {
      triggerHaptic('error');
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    triggerHaptic('heavy');
    if (!adminEmail.trim() || !adminPassword) {
      triggerHaptic('error');
      toast.error('Please enter both administrator email and password.');
      return;
    }
    try {
      await adminLogin(adminEmail, adminPassword);
      triggerHaptic('success');
      toast.success('Administrator verified! Redirecting to Management Panel...', { icon: '🛡️' });
      navigate('/admin/products', { replace: true });
    } catch {
      triggerHaptic('error');
    }
  };

  const handleGoogleLogin = async () => {
    triggerHaptic('medium');
    try {
      await loginWithGoogle();
      triggerHaptic('success');
      toast.success('Signed in with Google!');
      navigate(from, { replace: true });
    } catch {
      triggerHaptic('error');
    }
  };

  const motionReduced = Boolean(useReducedMotion());
  const shouldReduceMotion =
    motionReduced ||
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const isSignUp = mode === 'signup';
  const isAdminTab = mode === 'admin';
  const isForgot = mode === 'forgot';

  // Dynamically sync browser theme-color & Capacitor StatusBar with active curved header
  useEffect(() => {
    void syncMobileStatusBar(!isSignUp, isSignUp ? '#B08463' : '#6A4636');
    return () => {
      void syncMobileStatusBar(useThemeStore.getState().resolvedTheme === 'dark');
    };
  }, [isSignUp]);

  // Curved Bezier divider geometry morphs gently on Login vs steeper diagonal wave on Sign Up
  const dividerPath = isSignUp ? SIGNUP_WAVE_PATH : LOGIN_WAVE_PATH;

  return (
    <div className="min-h-[calc(100vh-80px)] bg-[var(--color-brand-cream)] flex flex-col justify-center items-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-5xl mx-auto">
        <div className="bg-[var(--color-brand-surface)] rounded-3xl shadow-2xl border border-[var(--color-brand-border)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* LEFT HERO SHOWCASE PANEL (Desktop Only) */}
          <div className="hidden lg:flex lg:col-span-5 bg-gradient-to-br from-[#2E180E] via-[#3E2114] to-[#1C0D07] text-white p-8 sm:p-10 flex-col justify-between relative overflow-hidden">
            <div className="absolute -top-16 -left-16 w-56 h-56 bg-[#FFD814]/15 rounded-full blur-3xl pointer-events-none" />
            <div className="absolute -bottom-16 -right-16 w-56 h-56 bg-amber-700/20 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10">
              <Link to="/" className="inline-block group mb-8">
                <BrandLogo variant="white" size="lg" showTagline={true} />
              </Link>

              <div className="space-y-4 mb-8">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFD814]/20 text-[#FFD814] text-xs font-bold border border-[#FFD814]/30 backdrop-blur-xs">
                  <Star size={12} className="fill-[#FFD814]" />
                  <span>Coimbatore's Artisanal Patisserie</span>
                </span>
                <h2 className="font-heading text-3xl font-black leading-tight tracking-tight text-white">
                  Handcrafted Celebration Bakes
                </h2>
                <p className="text-xs text-white/80 leading-relaxed">
                  Join thousands of dessert lovers enjoying cakes, rich cocoa brownies, and signature jar treats made fresh daily.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 backdrop-blur-sm mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl overflow-hidden bg-white/10 flex-shrink-0">
                    <img
                      src="/images/products/dream-cake.jpg"
                      alt="Dream Cake"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-[#FFD814] font-extrabold">
                      ⭐ Viral Bestseller
                    </span>
                    <h4 className="text-xs font-bold text-white font-heading">
                      5-in-1 Chocolate Dream Cake
                    </h4>
                    <p className="text-[11px] text-white/70 line-clamp-1">
                      Freshly baked cracked chocolate shell torte
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3 text-xs text-white/80">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0 text-[#FFD814]">
                    <Truck size={13} />
                  </div>
                  <span>Fast Kitchen Counter Pickup in Coimbatore</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0 text-[#FFD814]">
                    <Sparkles size={13} />
                  </div>
                  <span>100% Belgian Cocoa &amp; Rich Dairy Cream</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0 text-[#FFD814]">
                    <CheckCircle2 size={13} />
                  </div>
                  <span>FSSAI Certified Artisanal Kitchen</span>
                </div>
              </div>
            </div>

            <div className="relative z-10 pt-6 mt-6 border-t border-white/10 text-xs text-white/60 italic flex items-center gap-2">
              <Heart size={14} className="text-red-400 fill-red-400 flex-shrink-0" />
              <span>"The freshest, richest brownies and dream cakes in Coimbatore."</span>
            </div>
          </div>

          {/* RIGHT SINGLE-SCREEN MORPH AUTH PANEL (Mobile & Desktop) */}
          <div className="lg:col-span-7 flex flex-col justify-between bg-[var(--color-brand-surface)]">
            {/* Curved Liquid-Wave Morph Header (All Viewports) */}
            <motion.div
              className={`relative px-6 sm:px-9 pt-6 pb-14 overflow-hidden ${isSignUp ? 'text-[#2B150C]' : 'text-white'}`}
              initial={false}
              animate={{
                background: isSignUp
                  ? 'linear-gradient(135deg, #B08463 0%, #C9A184 55%, #A67B5B 100%)'
                  : 'linear-gradient(135deg, #6A4636 0%, #7F5643 55%, #5B3B2D 100%)',
              }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.68, ease: LIQUID_EASE }}
            >
              {/* Top-left Brand Lockup <-> Back Chevron Morph */}
              <div className="relative z-20 flex items-center justify-between mb-5 min-h-[34px]">
                <AnimatePresence mode="popLayout" initial={false}>
                  {isSignUp || isForgot ? (
                    <motion.button
                      key="back-chevron"
                      type="button"
                      onClick={() => switchMode('login')}
                      aria-label="Back to Log in"
                      initial={shouldReduceMotion ? false : { opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={shouldReduceMotion ? undefined : { opacity: 0, x: -8 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 -ml-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        isSignUp
                          ? 'bg-[#2B150C]/10 hover:bg-[#2B150C]/18 text-[#2B150C]'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      <ChevronLeft size={17} />
                      <span>Back</span>
                    </motion.button>
                  ) : (
                    <motion.div
                      key="brand-lockup"
                      initial={shouldReduceMotion ? false : { opacity: 0, x: 8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={shouldReduceMotion ? undefined : { opacity: 0, x: 10 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <Link to="/" className="inline-flex items-center gap-2.5">
                        <SplitMergeEmblem size={30} reduceMotion={shouldReduceMotion} />
                        <span className="font-heading text-base font-black tracking-tight text-[#FFF8F0]">
                          YOYO CAKES
                        </span>
                      </Link>
                    </motion.div>
                  )}
                </AnimatePresence>

                {!isSignUp && !isForgot && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-bold tracking-wider uppercase text-[#F3E2D0]">
                    {isAdminTab ? 'Staff Portal' : 'Member Access'}
                  </span>
                )}
              </div>

              {/* Headline Cross-Fade / Slide Morph */}
              <div className="relative z-20 min-h-[76px] flex flex-col justify-end">
                <AnimatePresence mode="popLayout" initial={false}>
                  {isSignUp ? (
                    <motion.div
                      key="headline-signup"
                      layoutId={shouldReduceMotion ? undefined : 'auth-headline'}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? undefined : { opacity: 0, y: -10 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <h1 className="font-heading text-3xl sm:text-4xl font-black leading-[1.04] tracking-tight text-[#2B150C]">
                        <span className="block">Create</span>
                        <span className="block">Your Sweet</span>
                        <span className="block">Account</span>
                      </h1>
                    </motion.div>
                  ) : isForgot ? (
                    <motion.div
                      key="headline-forgot"
                      layoutId={shouldReduceMotion ? undefined : 'auth-headline'}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? undefined : { opacity: 0, y: -10 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <h1 className="font-heading text-2xl sm:text-3xl font-black text-white tracking-tight">
                        Reset Password
                      </h1>
                      <p className="text-xs text-white/85 mt-1">
                        Enter your email and we will send you a password reset link.
                      </p>
                    </motion.div>
                  ) : (
                    <motion.div
                      key={`headline-login-${isAdminTab ? 'admin' : 'member'}`}
                      layoutId={shouldReduceMotion ? undefined : 'auth-headline'}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? undefined : { opacity: 0, y: -10 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <h1 className="font-heading text-2xl sm:text-3xl font-black text-white tracking-tight">
                        {isAdminTab ? 'Administrator Login' : 'Welcome Back'}
                      </h1>
                      <p className="text-xs text-white/85 mt-1">
                        {isAdminTab
                          ? 'Secure dashboard access to manage products, pricing & orders.'
                          : 'Pick up right where your cravings left off.'}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Stacked Semi-Translucent Sweeping Bezier Ribbon Waves (Mid-Transition Sweep) */}
              <AnimatePresence>
                {!shouldReduceMotion && morphDirection && (
                  <motion.div
                    key={`ribbons-${morphKey}`}
                    aria-hidden="true"
                    data-testid="liquid-wave-ribbons"
                    className="absolute inset-x-0 -bottom-2 h-24 pointer-events-none z-10"
                    custom={morphDirection}
                    variants={ribbonContainerVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                  >
                    {RIBBON_LAYERS.map((ribbon, idx) => (
                      <motion.svg
                        key={idx}
                        viewBox="0 0 1440 120"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full"
                        custom={morphDirection}
                        variants={ribbonLayerVariants}
                      >
                        <path d={ribbon.path} fill={ribbon.color} />
                      </motion.svg>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Smooth Curved Base Wave Divider into White Surface Sheet */}
              <svg
                aria-hidden="true"
                viewBox="0 0 1440 120"
                preserveAspectRatio="none"
                className="absolute bottom-0 left-0 w-full h-9 sm:h-11 z-10 text-[var(--color-brand-surface)] fill-current"
              >
                <motion.path
                  initial={false}
                  animate={{ d: dividerPath }}
                  transition={{ duration: shouldReduceMotion ? 0 : 0.7, ease: LIQUID_EASE }}
                />
              </svg>
            </motion.div>

            {/* White / Surface Rounded Card Body */}
            <div className="p-6 sm:p-9 -mt-4 rounded-t-[28px] bg-[var(--color-brand-surface)] flex-1 flex flex-col justify-between relative z-20">
              {signupVerified ? (
                <div className="py-8 text-center space-y-4 animate-fade-in">
                  <div className="flex justify-center">
                    <VerifiedScallopedBadge size={58} />
                  </div>
                  <h2 className="font-heading text-xl font-black text-[var(--color-brand-chocolate)]">
                    You're verified &amp; ready!
                  </h2>
                  <p className="text-xs text-[var(--color-brand-muted)] max-w-sm mx-auto">
                    A verification email was sent to <strong>{email}</strong>. Redirecting you back to YOYO CAKES...
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate(from, { replace: true })}
                    className="btn btn-neutral rounded-xl text-xs font-bold px-6"
                  >
                    Continue Now
                  </button>
                </div>
              ) : resetSent && isForgot ? (
                <div className="py-8 text-center space-y-4 animate-fade-in">
                  <div className="flex justify-center">
                    <VerifiedScallopedBadge size={56} />
                  </div>
                  <h2 className="font-heading text-xl font-black text-[var(--color-brand-chocolate)]">
                    Check your email
                  </h2>
                  <p className="text-xs text-[var(--color-brand-muted)] max-w-sm mx-auto">
                    We sent reset instructions to <strong>{email}</strong>. Follow the link there to set a new password.
                  </p>
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FFD814] to-[#F7CA00] hover:from-[#F7CA00] hover:to-[#E5B500] text-[#0F1111] font-bold text-sm shadow-md cursor-pointer"
                  >
                    Back to Log in
                  </button>
                </div>
              ) : (
                <div>
                  {/* Segmented Tab Switcher in Login/Admin Modes (#04 Tab Pill Glide) */}
                  {!isSignUp && !isForgot && (
                    <div className="relative grid grid-cols-2 p-1.5 bg-[var(--color-brand-cream-dark)] rounded-2xl mb-6 border border-[var(--color-brand-border)] shadow-xs">
                      <span
                        aria-hidden="true"
                        className="absolute top-1.5 bottom-1.5 left-1.5 w-[calc(50%-0.375rem)] rounded-xl shadow-sm tab-pill-glide"
                        style={{
                          transform: isAdminTab ? 'translateX(100%)' : 'translateX(0%)',
                          backgroundColor: isAdminTab ? 'var(--color-brand-primary)' : 'var(--color-brand-surface)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className={`relative z-10 py-2.5 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                          !isAdminTab
                            ? 'text-[var(--color-brand-chocolate)]'
                            : 'text-[var(--color-brand-muted)] hover:text-[var(--color-brand-chocolate)]'
                        }`}
                      >
                        <Mail size={14} />
                        <span>Customer Login</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMode('admin')}
                        className={`relative z-10 py-2.5 text-xs font-black rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                          isAdminTab
                            ? 'text-[#1E1008]'
                            : 'text-[var(--color-brand-muted)] hover:text-[var(--color-brand-chocolate)]'
                        }`}
                      >
                        <ShieldCheck size={15} className={isAdminTab ? 'text-amber-900' : ''} />
                        <span>Admin Staff</span>
                      </button>
                    </div>
                  )}

                  {/* Error Alert Display */}
                  {error && (
                    <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 mb-5 flex items-start gap-2.5 animate-shake">
                      <AlertCircle size={16} className="text-[var(--color-brand-error)] flex-shrink-0 mt-0.5" />
                      <div className="flex-1 text-xs text-[var(--color-brand-error)] font-medium leading-relaxed">
                        {error}
                      </div>
                      <button
                        type="button"
                        onClick={clearError}
                        className="text-red-400 hover:text-red-700 text-sm font-bold cursor-pointer"
                        aria-label="Dismiss error"
                      >
                        ×
                      </button>
                    </div>
                  )}

                  {/* Customer Login / Sign Up / Forgot Form (In-Place Expansion) */}
                  {!isAdminTab && (
                    <form onSubmit={handleCustomerSubmit} className="space-y-3.5" autoComplete="off">
                      {/* Full Name — expands cleanly above Email on Sign Up */}
                      <div
                        className="grid transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{
                          gridTemplateRows: isSignUp ? '1fr' : '0fr',
                          opacity: isSignUp ? 1 : 0,
                          marginBottom: isSignUp ? '0.25rem' : '-0.5rem',
                        }}
                        aria-hidden={!isSignUp}
                      >
                        <div className="overflow-hidden">
                          <label
                            htmlFor="auth-full-name"
                            className="text-xs font-bold uppercase tracking-wider text-[var(--color-brand-chocolate)] mb-1.5 block"
                          >
                            Full name
                          </label>
                          <div className="relative">
                            <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]" />
                            <input
                              id="auth-full-name"
                              type="text"
                              value={name}
                              onChange={(e) => setName(e.target.value)}
                              disabled={loading || !isSignUp}
                              required={isSignUp}
                              tabIndex={isSignUp ? 0 : -1}
                              className="w-full pl-10 pr-4 py-3.5 rounded-xl bg-[var(--color-brand-surface-elevated)] border border-[var(--color-brand-border)] focus:border-[var(--color-brand-primary)] focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 outline-none text-base sm:text-sm text-[var(--color-brand-chocolate)] transition-all font-medium shadow-xs disabled:opacity-60"
                              placeholder="Full name"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Email stays mounted cleanly in place */}
                      <div>
                        <label
                          htmlFor="auth-email"
                          className="text-xs font-bold uppercase tracking-wider text-[var(--color-brand-chocolate)] mb-1.5 block"
                        >
                          Email
                        </label>
                        <div className="relative">
                          <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]" />
                          <input
                            id="auth-email"
                            type="email"
                            autoComplete="off"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            disabled={loading}
                            required
                            className="w-full pl-10 pr-10 py-3.5 rounded-xl bg-[var(--color-brand-surface-elevated)] border border-[var(--color-brand-border)] focus:border-[var(--color-brand-primary)] focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 outline-none text-base sm:text-sm text-[var(--color-brand-chocolate)] transition-all font-medium shadow-xs disabled:opacity-60"
                            placeholder="Email"
                          />
                          {email && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                setEmail('');
                              }}
                              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)] hover:text-[var(--color-brand-chocolate)] cursor-pointer"
                              title="Clear email"
                            >
                              <X size={15} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Password stays mounted cleanly in Login & Sign Up */}
                      {!isForgot && (
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label
                              htmlFor="auth-password"
                              className="text-xs font-bold uppercase tracking-wider text-[var(--color-brand-chocolate)]"
                            >
                              Password
                            </label>
                            {!isSignUp && (
                              <button
                                type="button"
                                onClick={() => switchMode('forgot')}
                                className="text-xs text-[var(--color-brand-primary-dark)] dark:text-[var(--color-brand-primary)] font-semibold hover:underline cursor-pointer"
                              >
                                Forgot password?
                              </button>
                            )}
                          </div>
                          <div className="relative">
                            <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]" />
                            <input
                              id="auth-password"
                              type={showPassword ? 'text' : 'password'}
                              autoComplete="off"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              disabled={loading}
                              required
                              className="w-full pl-10 pr-11 py-3.5 rounded-xl bg-[var(--color-brand-surface-elevated)] border border-[var(--color-brand-border)] focus:border-[var(--color-brand-primary)] focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 outline-none text-base sm:text-sm text-[var(--color-brand-chocolate)] transition-all font-medium shadow-xs disabled:opacity-60"
                              placeholder="Password"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                setShowPassword(!showPassword);
                              }}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)] hover:text-[var(--color-brand-chocolate)] cursor-pointer"
                            >
                              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Confirm Password — expands cleanly below Password on Sign Up */}
                      <div
                        className="grid transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{
                          gridTemplateRows: isSignUp ? '1fr' : '0fr',
                          opacity: isSignUp ? 1 : 0,
                          marginTop: isSignUp ? '0.25rem' : '-0.5rem',
                        }}
                        aria-hidden={!isSignUp}
                      >
                        <div className="overflow-hidden">
                          <label
                            htmlFor="auth-confirm-password"
                            className="text-xs font-bold uppercase tracking-wider text-[var(--color-brand-chocolate)] mb-1.5 block"
                          >
                            Confirm password
                          </label>
                          <div className="relative">
                            <ShieldCheck size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]" />
                            <input
                              id="auth-confirm-password"
                              type={showPassword ? 'text' : 'password'}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              disabled={loading || !isSignUp}
                              required={isSignUp}
                              tabIndex={isSignUp ? 0 : -1}
                              className="w-full pl-10 pr-4 py-3.5 rounded-xl bg-[var(--color-brand-surface-elevated)] border border-[var(--color-brand-border)] focus:border-[var(--color-brand-primary)] focus:ring-2 focus:ring-[var(--color-brand-primary)]/20 outline-none text-base sm:text-sm text-[var(--color-brand-chocolate)] transition-all font-medium shadow-xs disabled:opacity-60"
                              placeholder="Confirm password"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Remember Me Toggle (#01 Toggle Squash) in Login mode */}
                      {mode === 'login' && (
                        <div className="flex items-center justify-between text-xs pt-0.5">
                          <label className="flex items-center gap-2.5 text-[var(--color-brand-muted)] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={rememberMe}
                              onChange={(e) => {
                                triggerHaptic('light');
                                setRememberMe(e.target.checked);
                              }}
                              className="toggle toggle-xs toggle-warning toggle-squash"
                            />
                            <span>Remember this browser</span>
                          </label>
                        </div>
                      )}

                      <ProgressMorphButton
                        type="submit"
                        loading={loading}
                        loadingLabel={
                          isForgot ? 'Sending reset link...' : isSignUp ? 'Creating account...' : 'Signing in...'
                        }
                        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FFD814] to-[#F7CA00] hover:from-[#F7CA00] hover:to-[#E5B500] text-[#0F1111] font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 border border-[#FCD200] disabled:opacity-60 cursor-pointer"
                      >
                        {isForgot ? 'Send reset code link' : isSignUp ? 'Create account' : 'Log in'}
                      </ProgressMorphButton>
                    </form>
                  )}

                  {/* Admin Portal Form */}
                  {isAdminTab && (
                    <form onSubmit={handleAdminSubmit} className="space-y-4 animate-fade-in" autoComplete="off">
                      <div className="p-3.5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-800/40 flex items-start gap-3 shadow-xs">
                        <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 flex-shrink-0">
                          <ShieldCheck size={18} />
                        </div>
                        <div>
                          <h3 className="text-xs font-bold text-amber-950 dark:text-amber-200 uppercase tracking-wider">
                            Bakery Operations &amp; Catalog Management
                          </h3>
                          <p className="text-[11px] text-amber-800 dark:text-amber-300/80 mt-0.5 leading-relaxed">
                            Authorized staff portal to manage products, pricing, stock levels, and customer orders.
                          </p>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="admin-email"
                          className="text-xs font-bold uppercase tracking-wider text-[var(--color-brand-chocolate)] mb-1.5 block"
                        >
                          Admin Email Address
                        </label>
                        <div className="relative">
                          <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]" />
                          <input
                            id="admin-email"
                            type="email"
                            autoComplete="off"
                            value={adminEmail}
                            onChange={(e) => setAdminEmail(e.target.value)}
                            disabled={loading}
                            required
                            className="w-full pl-10 pr-10 py-3 rounded-xl bg-[var(--color-brand-input-bg)] border border-[var(--color-brand-border)] focus:border-[#D4A373] focus:ring-2 focus:ring-[#D4A373]/25 outline-none text-base sm:text-sm text-[var(--color-brand-chocolate)] transition-all font-medium shadow-xs disabled:opacity-60"
                            placeholder="Enter administrator email"
                          />
                          {adminEmail && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                setAdminEmail('');
                              }}
                              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)] hover:text-[var(--color-brand-chocolate)] cursor-pointer"
                              title="Clear admin email"
                            >
                              <X size={15} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="admin-password"
                          className="text-xs font-bold uppercase tracking-wider text-[var(--color-brand-chocolate)] mb-1.5 block"
                        >
                          Admin Password
                        </label>
                        <div className="relative">
                          <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]" />
                          <input
                            id="admin-password"
                            type={showAdminPassword ? 'text' : 'password'}
                            autoComplete="off"
                            value={adminPassword}
                            onChange={(e) => setAdminPassword(e.target.value)}
                            disabled={loading}
                            required
                            className="w-full pl-10 pr-11 py-3 rounded-xl bg-[var(--color-brand-input-bg)] border border-[var(--color-brand-border)] focus:border-[#D4A373] focus:ring-2 focus:ring-[#D4A373]/25 outline-none text-base sm:text-sm text-[var(--color-brand-chocolate)] transition-all font-medium shadow-xs disabled:opacity-60"
                            placeholder="Enter your administrator password"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              setShowAdminPassword(!showAdminPassword);
                            }}
                            aria-label={showAdminPassword ? 'Hide admin password' : 'Show admin password'}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)] hover:text-[var(--color-brand-chocolate)] cursor-pointer"
                          >
                            {showAdminPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </div>

                      <ProgressMorphButton
                        type="submit"
                        loading={loading}
                        loadingLabel="Verifying staff access..."
                        className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#D4A373] to-[#E5B88F] hover:from-[#C79361] hover:to-[#D9A779] active:scale-[0.99] text-[#1E1008] font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 border border-[#C59262] disabled:opacity-60 cursor-pointer min-h-[48px]"
                      >
                        <>
                          <ShieldCheck size={16} className="text-[#1E1008]" />
                          <span>Sign In to Admin Dashboard</span>
                        </>
                      </ProgressMorphButton>
                    </form>
                  )}

                  {/* Customer Google OAuth */}
                  {!isAdminTab && !isForgot && (
                    <>
                      <p className="text-center text-xs text-[var(--color-brand-muted)] my-5 font-medium">
                        or continue with
                      </p>

                      <button
                        type="button"
                        onClick={handleGoogleLogin}
                        disabled={loading}
                        className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-[var(--color-brand-border)] bg-[var(--color-brand-surface-elevated)] hover:bg-[var(--color-brand-cream-dark)] transition-all text-xs sm:text-sm font-bold text-[var(--color-brand-chocolate)] shadow-xs active:scale-[0.99] cursor-pointer"
                      >
                        {loading ? (
                          <PetalSpinner size={18} />
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                            <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" fill="#4285F4" />
                            <path d="M9 18c2.43 0 4.467-.806 5.956-2.183l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z" fill="#34A853" />
                            <path d="M3.964 10.707A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.707V4.961H.957A8.996 8.996 0 000 9c0 1.452.348 2.827.957 4.04l3.007-2.332z" fill="#FBBC05" />
                            <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.96L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335" />
                          </svg>
                        )}
                        <span>{isSignUp ? 'Sign up with Google' : 'Continue with Google'}</span>
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Bottom In-Place Mode Switch Footer */}
              <div className="mt-7 pt-5 border-t border-[var(--color-brand-primary-light)]/20 text-center">
                {isAdminTab ? (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="text-xs text-[var(--color-brand-muted)] hover:text-[var(--color-brand-chocolate)] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    ← Return to Customer Sign In
                  </button>
                ) : isSignUp ? (
                  <p className="text-xs text-[var(--color-brand-muted)]">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="text-[var(--color-brand-primary-dark)] dark:text-[var(--color-brand-primary)] font-extrabold hover:underline cursor-pointer"
                    >
                      Log in
                    </button>
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-[var(--color-brand-muted)]">
                      New here?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('signup')}
                        className="text-[var(--color-brand-primary-dark)] dark:text-[var(--color-brand-primary)] font-extrabold hover:underline cursor-pointer"
                      >
                        Sign up
                      </button>
                    </p>
                    <p className="text-[11px] text-[var(--color-brand-muted)]">
                      Bakery staff or store owner?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('admin')}
                        className="text-[var(--color-brand-chocolate)] font-bold underline hover:text-[var(--color-brand-primary-dark)] cursor-pointer"
                      >
                        Sign in via Admin Portal
                      </button>
                    </p>
                  </div>
                )}

                <p className="text-[10px] text-[var(--color-brand-muted)] mt-4">
                  By signing in, you agree to YOYO CAKES'{' '}
                  <Link to="/terms" className="underline hover:text-[var(--color-brand-chocolate)]">
                    Conditions of Use
                  </Link>{' '}
                  and{' '}
                  <Link to="/privacy-policy" className="underline hover:text-[var(--color-brand-chocolate)]">
                    Privacy Notice
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
