import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { normalizeIndianPhone } from '@raithupaladairy/shared';
import { getHomePathForRole, useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError } from '../lib/api';

function formatRateLimitMessage(retryAfterSeconds?: number): string {
  const minutes = Math.max(1, Math.ceil((retryAfterSeconds ?? 60) / 60));
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

export default function LoginPage() {
  const { login } = useAuth();
  const { toggleLang, t } = useLanguage();
  const navigate = useNavigate();

  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<{ kind: 'deactivated' | 'general'; message: string } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setBannerError(null);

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
            <div className="w-14 h-14 rounded-lg bg-primary text-on-primary flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                water_drop
              </span>
            </div>
            <span className="font-label text-label-md text-primary">RaithuPalaDairy</span>
            <h1 className="font-headline text-headline-md text-on-surface">{t('welcome')}</h1>
          </header>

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
            <span className="font-label text-label-md text-secondary">
              {t('forgotLink')}
            </span>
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
        </article>
      </main>

      <footer className="w-full max-w-md mx-auto text-center pb-gutter-sm">
        <span className="font-body text-label-sm text-on-surface-variant">
          {t('rolesFooter')}
        </span>
      </footer>
    </div>
  );
}
