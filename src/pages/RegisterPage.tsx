import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, User } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import BrandLogo from '@/components/common/BrandLogo';
import { ProgressMorphButton, VerifiedScallopedBadge } from '@/components/common/MicroInteractions';
import { triggerHaptic } from '@/services/mobileService';
import toast from 'react-hot-toast';

export default function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const redirectParam = new URLSearchParams(location.search).get('redirect');
  const from = redirectParam || '/';

  const { user, register, loginWithGoogle, error, clearError, loading } = useAuthStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [registeredSuccess, setRegisteredSuccess] = useState(false);

  // Clear any previous page errors on mount
  useEffect(() => {
    clearError();
  }, [clearError]);

  // If already authenticated, redirect immediately away from register
  useEffect(() => {
    if (user && !registeredSuccess) {
      navigate(from, { replace: true });
    }
  }, [user, registeredSuccess, from, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    triggerHaptic('heavy');
    if (!name || !email || !password) {
      triggerHaptic('error');
      toast.error('Please fill in all fields');
      return;
    }
    if (password.length < 6) {
      triggerHaptic('error');
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      triggerHaptic('error');
      toast.error('Passwords do not match');
      return;
    }

    try {
      await register(email, password, name.trim());
      triggerHaptic('success');
      setRegisteredSuccess(true);
      toast.success('Registration successful! Verification email sent.');
      setTimeout(() => {
        navigate(from, { replace: true });
      }, 1500);
    } catch {
      triggerHaptic('error');
    }
  };

  const handleGoogleLogin = async () => {
    triggerHaptic('medium');
    try {
      await loginWithGoogle();
      triggerHaptic('success');
      navigate(from, { replace: true });
    } catch {
      triggerHaptic('error');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--color-brand-cream)] flex items-center justify-center px-4 py-10 transition-colors">
      <div className="w-full max-w-md rounded-3xl overflow-hidden shadow-elevated border border-[var(--color-brand-border)] bg-[var(--color-brand-surface)]">
        {/* Duet-inspired curved dark cocoa top header */}
        <div className="relative bg-gradient-to-br from-[#2E180E] via-[#4A2717] to-[#1C0D07] text-white px-7 pt-8 pb-12 overflow-hidden">
          <div className="relative z-10 text-center">
            <Link to="/" className="inline-block mb-3">
              <BrandLogo variant="white" size="md" showTagline={false} />
            </Link>
            <h1 className="font-heading text-2xl font-black text-white tracking-tight">
              Create Something Sweet
            </h1>
            <p className="text-xs text-white/75 mt-1">
              Join YOYO CAKES for faster checkout &amp; festive treats
            </p>
          </div>
          <svg
            aria-hidden="true"
            viewBox="0 0 1440 90"
            preserveAspectRatio="none"
            className="absolute bottom-0 left-0 w-full h-8 text-[var(--color-brand-surface)] fill-current"
          >
            <path d="M0,24 C420,96 1020,0 1440,60 L1440,90 L0,90 Z" />
          </svg>
        </div>

        {registeredSuccess ? (
          <div className="bg-[var(--color-brand-surface)] p-8 -mt-4 rounded-t-[28px] text-center relative z-10 transition-colors">
            <div className="flex justify-center mb-4">
              <VerifiedScallopedBadge size={54} />
            </div>
            <h2 className="font-heading text-xl font-bold text-[var(--color-brand-chocolate)] mb-2">
              You're verified &amp; ready!
            </h2>
            <p className="text-sm text-[var(--color-brand-muted)] mb-6">
              A verification email has been dispatched to <strong>{email}</strong>. Please verify your email before logging in.
            </p>
            <Link to="/login" className="btn-primary w-full justify-center">
              Sign In to Your Account
            </Link>
          </div>
        ) : (
          <div className="bg-[var(--color-brand-surface)] p-7 sm:p-8 -mt-4 rounded-t-[28px] relative z-10">
            {error && (
              <div className="bg-[var(--color-brand-error)]/10 border border-[var(--color-brand-error)]/30 text-[var(--color-brand-error)] text-sm rounded-xl p-3 mb-6 flex items-center justify-between">
                <span>{error}</span>
                <button onClick={clearError} className="text-xs font-bold ml-2">Dismiss</button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[var(--color-brand-chocolate)] mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Priya Sharma"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--color-brand-chocolate)] mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="priya@example.com"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--color-brand-chocolate)] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="input-field pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--color-brand-chocolate)] mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-brand-muted)]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              <ProgressMorphButton
                type="submit"
                loading={loading}
                loadingLabel="Creating Account..."
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#FFD814] to-[#F7CA00] hover:from-[#F7CA00] hover:to-[#E5B500] text-[#0F1111] font-bold text-sm shadow-sm transition-all flex items-center justify-center gap-2 border border-[#FCD200] cursor-pointer"
              >
                Create your YOYO CAKES account
              </ProgressMorphButton>
            </form>

            {/* Divider */}
            <div className="flex items-center my-6">
              <div className="flex-1 border-t border-[var(--color-brand-border)]" />
              <span className="px-4 text-[11px] font-bold text-[var(--color-brand-muted)] uppercase tracking-wider">or</span>
              <div className="flex-1 border-t border-[var(--color-brand-border)]" />
            </div>

            {/* Google OAuth Button */}
            <button
              onClick={handleGoogleLogin}
              type="button"
              className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl border border-[var(--color-brand-border)] bg-[var(--color-brand-surface)] hover:bg-[var(--color-brand-surface-elevated)] transition-all text-xs sm:text-sm font-bold text-[var(--color-brand-chocolate)] shadow-xs cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              Sign up with Google
            </button>

            <p className="text-center text-xs text-[var(--color-brand-muted)] mt-6">
              Already have an account?{' '}
              <Link to="/login" className="font-extrabold text-[var(--color-brand-primary-dark)] hover:underline">
                Sign in
              </Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
