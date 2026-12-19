import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  OTP_LENGTH,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  getUtf8ByteLength,
  normalizeIndianPhone,
  type OtpRequestResponse,
} from '@raithupaladairy/shared';
import OtpCodeInput from '../components/OtpCodeInput';
import { getHomePathForRole, useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';

function formatRateLimitMessage(retryAfterSeconds?: number): string {
  const minutes = Math.max(1, Math.ceil((retryAfterSeconds ?? 60) / 60));
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

type ForgotStep = 'closed' | 'phone' | 'otp' | 'password';

export default function LoginPage() {
  const { login } = useAuth();
  const { toggleLang, t } = useLanguage();
  const navigate = useNavigate();

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<{
    kind: 'deactivated' | 'general';
    message: string;
  } | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Forgot-password state (OTP reset for customers/admins with verified email)
  const [forgotStep, setForgotStep] = useState<ForgotStep>('closed');
  const [resetPhone, setResetPhone] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const openForgot = () => {
    setResetPhone(phone);
    setResetOtp('');
    setResetNewPassword('');
    setResetNotice(null);
    setBannerError(null);
    setSuccessBanner(null);
    setForgotStep('phone');
  };

  const closeForgot = () => {
    setForgotStep('closed');
    setResetNotice(null);
  };

  const handleRequestResetOtp = async (e: FormEvent) => {
    e.preventDefault();
    setResetNotice(null);
    const normalized = normalizeIndianPhone(resetPhone);
    if (!normalized) {
      setResetNotice({ ok: false, text: 'Enter a valid 10-digit Indian mobile number.' });
      return;
    }

    setResetBusy(true);
    try {
      const res = await apiFetch<OtpRequestResponse>('/auth/forgot-password/request', {
        method: 'POST',
        skipAuth: true,
        skipRefresh: true,
        body: JSON.stringify({ phone: normalized }),
      });
      setResetPhone(normalized);
      setResetOtp('');
      setResetNotice({ ok: true, text: res.message });
      setForgotStep('otp');
    } catch (err) {
      setResetNotice({
        ok: false,
        text:
          err instanceof ApiError && err.statusCode === 429
            ? formatRateLimitMessage(err.retryAfterSeconds)
            : err instanceof ApiError
              ? err.message
              : 'Could not request OTP. Please try again.',
      });
    } finally {
      setResetBusy(false);
    }
  };

  const handleVerifyResetOtp = async (e: FormEvent) => {
    e.preventDefault();
    setResetNotice(null);
    if (resetOtp.length !== OTP_LENGTH) {
      setResetNotice({ ok: false, text: 'Enter the 6-digit OTP code from your email.' });
      return;
    }

    setResetBusy(true);
    try {
      await apiFetch<{ ok: boolean }>('/auth/forgot-password/verify', {
        method: 'POST',
        skipAuth: true,
        skipRefresh: true,
        body: JSON.stringify({ phone: resetPhone, code: resetOtp }),
      });
      setResetNotice({ ok: true, text: 'OTP verified. Choose a new password below.' });
      setForgotStep('password');
    } catch (err) {
      setResetNotice({
        ok: false,
        text:
          err instanceof ApiError && err.statusCode === 429
            ? formatRateLimitMessage(err.retryAfterSeconds)
            : err instanceof ApiError
              ? err.message
              : 'Invalid or expired OTP code.',
      });
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmReset = async (e: FormEvent) => {
    e.preventDefault();
    setResetNotice(null);
    if (resetNewPassword.length < PASSWORD_MIN_LENGTH) {
      setResetNotice({
        ok: false,
        text: `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`,
      });
      return;
    }
    if (getUtf8ByteLength(resetNewPassword) > PASSWORD_MAX_BYTES) {
      setResetNotice({
        ok: false,
        text: `Password must be at most ${PASSWORD_MAX_BYTES} bytes.`,
      });
      return;
    }

    setResetBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        '/auth/forgot-password/confirm',
        {
          method: 'POST',
          skipAuth: true,
          skipRefresh: true,
          body: JSON.stringify({
            phone: resetPhone,
            code: resetOtp,
            newPassword: resetNewPassword,
          }),
        },
      );
      setPhone(resetPhone);
      setPassword('');
      setForgotStep('closed');
      setResetNotice(null);
      setSuccessBanner(res.message || 'Password updated. You can now log in.');
    } catch (err) {
      setResetNotice({
        ok: false,
        text:
          err instanceof ApiError && err.statusCode === 429
            ? formatRateLimitMessage(err.retryAfterSeconds)
            : err instanceof ApiError
              ? err.message
              : 'Could not reset password. Please try again.',
      });
    } finally {
      setResetBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setBannerError(null);
    setSuccessBanner(null);

    const normalizedPhone = normalizeIndianPhone(phone);
    if (!normalizedPhone) {
      setBannerError({ kind: 'general', message: 'Enter a valid 10-digit Indian mobile number' });
      return;
    }
    if (!password) {
      setPasswordError('Enter your password');
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(normalizedPhone, password);
      if (user.mustChangePassword) {
        navigate('/change-password', { replace: true });
      } else {
        navigate(getHomePathForRole(user.role), { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'ACCOUNT_DEACTIVATED') {
          setBannerError({ kind: 'deactivated', message: t('deactivatedMsg') });
        } else if (err.code === 'INVALID_CREDENTIALS') {
          setPasswordError(t('wrongPassword'));
        } else if (
          err.statusCode === 429 &&
          (err.code === 'ACCOUNT_LOCKED' || err.code === 'RATE_LIMITED')
        ) {
          setBannerError({
            kind: 'general',
            message: formatRateLimitMessage(err.retryAfterSeconds),
          });
        } else {
          setBannerError({ kind: 'general', message: err.message });
        }
      } else {
        setBannerError({ kind: 'general', message: 'Unable to log in. Please try again.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-background text-on-background font-body min-h-screen flex flex-col justify-between p-gutter-md">
      <header className="w-full max-w-md mx-auto flex items-center justify-between pt-gutter-sm">
        <Link
          to="/"
          className="inline-flex items-center gap-gutter-xs min-h-[48px] px-2 text-on-surface-variant hover:text-primary transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            arrow_back
          </span>
          <span className="font-label text-label-md">{t('backHome')}</span>
        </Link>

        <button
          type="button"
          onClick={toggleLang}
          className="inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-md hover:border-primary transition-colors duration-state-change ease-state-change"
          aria-label="Switch language between English and Telugu"
        >
          <span className="material-symbols-outlined text-body-md" aria-hidden="true">
            translate
          </span>
          <span>EN / తె</span>
        </button>
      </header>

      <main className="w-full max-w-md mx-auto my-gutter-lg flex flex-col gap-gutter-md">
        <article className="bg-surface-container-lowest text-on-surface rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-lg">
          <header className="flex flex-col items-center text-center gap-gutter-sm">
            {forgotStep === 'closed' ? (
              <img
                src="/images/logo-512.png"
                alt="RaithuPalaDairy logo"
                className="w-16 h-16 rounded-lg object-contain shadow-sm"
              />
            ) : (
              <div className="w-14 h-14 rounded-lg bg-primary text-on-primary flex items-center justify-center shadow-sm">
                <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                  lock_reset
                </span>
              </div>
            )}
            <span className="font-label text-label-md text-primary">RaithuPalaDairy</span>
            <h1 className="font-headline text-headline-md text-on-surface">
              {forgotStep === 'closed' ? t('welcome') : 'Reset password'}
            </h1>
          </header>

          {forgotStep === 'closed' ? (
            <>
              {successBanner && (
                <div
                  role="status"
                  className="rounded-md bg-success-container text-on-success-container p-gutter-md flex items-start gap-gutter-sm"
                >
                  <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
                    check_circle
                  </span>
                  <p className="font-body text-body-md">{successBanner}</p>
                </div>
              )}

              {bannerError && (
                <div
                  role="alert"
                  className="rounded-md bg-error-container text-on-error-container p-gutter-md flex items-start gap-gutter-sm"
                >
                  <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
                    {bannerError.kind === 'deactivated' ? 'block' : 'error'}
                  </span>
                  <p className="font-body text-body-md">{bannerError.message}</p>
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-gutter-md" noValidate>
                {/* Phone Number */}
                <label className="flex flex-col gap-gutter-xs w-full">
                  <span className="font-label text-label-md text-on-surface">{t('phoneLabel')}</span>
                  <div className="relative flex items-center">
                    <span
                      className="absolute left-gutter-md font-label text-label-lg text-on-surface-variant select-none"
                      aria-hidden="true"
                    >
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        setBannerError(null);
                      }}
                      placeholder="98480 12345"
                      autoComplete="username"
                      className="w-full min-h-[48px] pl-14 pr-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none tabular-nums"
                    />
                  </div>
                </label>

                {/* Password */}
                <div className="flex flex-col gap-gutter-xs w-full">
                  <label htmlFor="loginPassword" className="font-label text-label-md text-on-surface">
                    {t('passwordLabel')}
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="loginPassword"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setPasswordError(null);
                      }}
                      placeholder={t('passwordPlaceholderEnter')}
                      autoComplete="current-password"
                      aria-invalid={Boolean(passwordError)}
                      aria-describedby={passwordError ? 'password-error' : undefined}
                      className={
                        passwordError
                          ? 'w-full min-h-[48px] pl-gutter-md pr-12 py-3 rounded-md bg-error-container/40 border border-error text-body-lg text-on-surface focus:border-error focus:ring-2 focus:ring-error/20 focus:outline-none'
                          : 'w-full min-h-[48px] pl-gutter-md pr-12 py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none'
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label="Show or hide password"
                      className="absolute right-1 inline-flex items-center justify-center w-11 h-11 rounded-full text-on-surface-variant hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors duration-state-change"
                    >
                      <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                        {showPassword ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                  {passwordError && (
                    <span
                      id="password-error"
                      role="alert"
                      className="font-body text-label-sm text-error flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                        error
                      </span>
                      {passwordError}
                    </span>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center min-h-[48px] px-gutter-lg py-3 mt-gutter-xs rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-opacity duration-state-change ease-state-change disabled:opacity-60"
                >
                  <span>{submitting ? 'Signing in...' : t('loginBtn')}</span>
                </button>
              </form>

              <div className="flex flex-col items-center text-center gap-gutter-sm pt-gutter-xs border-t border-outline-variant">
                <button
                  type="button"
                  onClick={openForgot}
                  className="font-label text-label-md text-secondary hover:underline"
                >
                  Forgot password?
                </button>
                <p className="font-body text-body-md text-on-surface-variant">
                  <span>{t('newCustomer')}</span>
                  <Link
                    to="/register"
                    className="font-label text-label-lg text-primary hover:underline ml-1"
                  >
                    {t('registerLink')}
                  </Link>
                </p>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-gutter-md">
              {resetNotice && (
                <div
                  role={resetNotice.ok ? 'status' : 'alert'}
                  className={
                    resetNotice.ok
                      ? 'rounded-md bg-success-container text-on-success-container p-gutter-md font-body text-body-md'
                      : 'rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md'
                  }
                >
                  {resetNotice.text}
                </div>
              )}

              {forgotStep === 'phone' && (
                <form
                  onSubmit={(e) => void handleRequestResetOtp(e)}
                  className="flex flex-col gap-gutter-md"
                >
                  <p className="font-body text-body-md text-on-surface-variant">
                    Enter your registered mobile number. If your account has a verified email, we
                    will send a 6-digit OTP.
                  </p>
                  <label className="flex flex-col gap-gutter-xs w-full">
                    <span className="font-label text-label-md text-on-surface">
                      {t('phoneLabel')}
                    </span>
                    <div className="relative flex items-center">
                      <span
                        className="absolute left-gutter-md font-label text-label-lg text-on-surface-variant select-none"
                        aria-hidden="true"
                      >
                        +91
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        value={resetPhone}
                        onChange={(e) => setResetPhone(e.target.value)}
                        placeholder="98480 12345"
                        className="w-full min-h-[48px] pl-14 pr-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none tabular-nums"
                      />
                    </div>
                  </label>
                  <button
                    type="submit"
                    disabled={resetBusy}
                    className="w-full min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-60"
                  >
                    {resetBusy ? 'Sending OTP...' : 'Send OTP'}
                  </button>
                </form>
              )}

              {forgotStep === 'otp' && (
                <form
                  onSubmit={(e) => void handleVerifyResetOtp(e)}
                  className="flex flex-col gap-gutter-md"
                >
                  <span className="font-label text-label-md text-on-surface">
                    Enter the 6-digit OTP sent to your verified email
                  </span>
                  <div className="flex justify-center">
                    <OtpCodeInput
                      value={resetOtp}
                      onChange={setResetOtp}
                      disabled={resetBusy}
                      idPrefix="reset-otp"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={resetBusy || resetOtp.length !== OTP_LENGTH}
                    className="w-full min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-60"
                  >
                    {resetBusy ? 'Verifying...' : 'Verify OTP'}
                  </button>
                  <button
                    type="button"
                    disabled={resetBusy}
                    onClick={() => setForgotStep('phone')}
                    className="font-label text-label-sm text-secondary hover:underline"
                  >
                    Use a different phone number
                  </button>
                </form>
              )}

              {forgotStep === 'password' && (
                <form
                  onSubmit={(e) => void handleConfirmReset(e)}
                  className="flex flex-col gap-gutter-md"
                >
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-on-surface">New password</span>
                    <input
                      type="password"
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder={`Minimum ${PASSWORD_MIN_LENGTH} characters`}
                      className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={resetBusy}
                    className="w-full min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-60"
                  >
                    {resetBusy ? 'Updating password...' : 'Set new password'}
                  </button>
                </form>
              )}

              <p className="font-body text-label-sm text-on-surface-variant bg-surface-container rounded-md p-gutter-sm text-center">
                No verified email on file (or a worker/farmer account)? Contact the admin to reset
                your password.
              </p>

              <div className="pt-gutter-xs border-t border-outline-variant text-center">
                <button
                  type="button"
                  onClick={closeForgot}
                  className="font-label text-label-md text-primary hover:underline"
                >
                  Back to login
                </button>
              </div>
            </div>
          )}
        </article>
      </main>

      <footer className="w-full max-w-md mx-auto text-center pb-gutter-sm">
        <span className="font-body text-label-sm text-on-surface-variant">{t('rolesFooter')}</span>
      </footer>
    </div>
  );
}
