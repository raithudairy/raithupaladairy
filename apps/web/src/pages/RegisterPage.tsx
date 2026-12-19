import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  getUtf8ByteLength,
  normalizeIndianPhone,
} from '@raithupaladairy/shared';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError } from '../lib/api';

function formatRateLimitMessage(retryAfterSeconds?: number): string {
  const minutes = Math.max(1, Math.ceil((retryAfterSeconds ?? 60) / 60));
  return `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

function computeStrength(password: string): 0 | 1 | 2 | 3 {
  if (!password) return 0;
  let score = 0;
  if (password.length >= PASSWORD_MIN_LENGTH) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) && password.length >= PASSWORD_MIN_LENGTH) score += 1;
  return score as 0 | 1 | 2 | 3;
}

export default function RegisterPage() {
  const { register } = useAuth();
  const { toggleLang, t } = useLanguage();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const strength = computeStrength(password);
  const strengthLabel =
    strength >= 3
      ? t('strengthStrong')
      : strength === 2
        ? t('strengthGood')
        : t('strengthWeak');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setNameError(null);
    setPhoneError(null);
    setPasswordError(null);
    setFormError(null);

    let valid = true;
    if (name.trim().length < 2) {
      setNameError('Name must be at least 2 characters');
      valid = false;
    }
    const normalizedPhone = normalizeIndianPhone(phone);
    if (!normalizedPhone) {
      setPhoneError('Enter a valid 10-digit Indian mobile number');
      valid = false;
    }
    if (password.length < PASSWORD_MIN_LENGTH) {
      setPasswordError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
      valid = false;
    } else if (getUtf8ByteLength(password) > PASSWORD_MAX_BYTES) {
      setPasswordError(`Password must be at most ${PASSWORD_MAX_BYTES} bytes`);
      valid = false;
    }
    if (!valid || !normalizedPhone) return;

    setSubmitting(true);
    try {
      await register(name.trim(), normalizedPhone, password);
      navigate('/customer', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.statusCode === 429 && err.code === 'RATE_LIMITED') {
          setFormError(formatRateLimitMessage(err.retryAfterSeconds));
        } else if (err.code === 'PHONE_EXISTS') {
          setPhoneError(t('phoneDuplicateError'));
        } else if (err.fieldErrors?.phone?.[0]) {
          setPhoneError(err.fieldErrors.phone[0]);
        } else if (err.fieldErrors?.name?.[0]) {
          setNameError(err.fieldErrors.name[0]);
        } else if (err.fieldErrors?.password?.[0]) {
          setPasswordError(err.fieldErrors.password[0]);
        } else {
          setFormError(err.message);
        }
      } else {
        setFormError('Could not register. Please try again.');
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

      <main className="w-full max-w-md mx-auto my-gutter-lg">
        <article className="bg-surface-container-lowest text-on-surface rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-lg">
          <header className="flex flex-col items-center text-center gap-gutter-sm">
            <div className="w-14 h-14 rounded-lg bg-primary text-on-primary flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                water_drop
              </span>
            </div>
            <span className="font-label text-label-md text-primary">RaithuPalaDairy</span>
            <h1 className="font-headline text-headline-md text-on-surface">{t('regTitle')}</h1>
          </header>

          {formError && (
            <div
              role="alert"
              className="rounded-md bg-error-container text-on-error-container p-gutter-md flex items-start gap-gutter-sm"
            >
              <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
                error
              </span>
              <p className="font-body text-body-md">{formError}</p>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-gutter-md" noValidate>
            {/* Full Name */}
            <label className="flex flex-col gap-gutter-xs w-full">
              <span className="font-label text-label-md text-on-surface">{t('nameLabel')}</span>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameError(null);
                }}
                placeholder={t('namePlaceholder')}
                autoComplete="name"
                aria-invalid={Boolean(nameError)}
                className={
                  nameError
                    ? 'w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-error-container/40 border border-error text-body-lg text-on-surface focus:border-error focus:ring-2 focus:ring-error/20 focus:outline-none'
                    : 'w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none'
                }
              />
              {nameError && (
                <span role="alert" className="font-body text-label-sm text-error flex items-center gap-1">
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    error
                  </span>
                  {nameError}
                </span>
              )}
            </label>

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
                  id="phoneInput"
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setPhoneError(null);
                  }}
                  placeholder="98480 12345"
                  autoComplete="tel-national"
                  aria-invalid={Boolean(phoneError)}
                  aria-describedby={phoneError ? 'phone-error' : undefined}
                  className={
                    phoneError
                      ? 'w-full min-h-[48px] pl-14 pr-gutter-md py-3 rounded-md bg-error-container/40 border border-error text-body-lg text-on-surface focus:border-error focus:ring-2 focus:ring-error/20 focus:outline-none tabular-nums'
                      : 'w-full min-h-[48px] pl-14 pr-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none tabular-nums'
                  }
                />
              </div>
              {phoneError && (
                <span
                  id="phone-error"
                  role="alert"
                  className="font-body text-label-sm text-error flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    error
                  </span>
                  {phoneError}
                </span>
              )}
            </label>

            {/* Password */}
            <div className="flex flex-col gap-gutter-xs w-full">
              <label htmlFor="passwordInput" className="font-label text-label-md text-on-surface">
                {t('passwordLabel')}
              </label>
              <div className="relative flex items-center">
                <input
                  id="passwordInput"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setPasswordError(null);
                  }}
                  placeholder={t('passwordPlaceholderCreate')}
                  autoComplete="new-password"
                  aria-invalid={Boolean(passwordError)}
                  className={
                    passwordError
                      ? 'w-full min-h-[48px] pl-gutter-md pr-12 py-3 rounded-md bg-error-container/40 border border-error text-body-lg text-on-surface focus:border-error focus:ring-2 focus:ring-error/20 focus:outline-none'
                      : 'w-full min-h-[48px] pl-gutter-md pr-12 py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none'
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
                <span role="alert" className="font-body text-label-sm text-error flex items-center gap-1">
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    error
                  </span>
                  {passwordError}
                </span>
              )}

              {/* Strength bar */}
              <div className="flex flex-col gap-1 pt-1">
                <div className="grid grid-cols-3 gap-1.5 h-1.5">
                  <div
                    className={`rounded-full ${
                      password.length === 0
                        ? 'bg-surface-container-high'
                        : strength >= 1
                          ? 'bg-primary'
                          : 'bg-error'
                    }`}
                  />
                  <div
                    className={`rounded-full ${
                      strength >= 2 ? 'bg-primary' : 'bg-surface-container-high'
                    }`}
                  />
                  <div
                    className={`rounded-full ${
                      strength >= 3 ? 'bg-primary' : 'bg-surface-container-high'
                    }`}
                  />
                </div>
                <span className="font-body text-label-sm text-on-surface-variant">
                  {password.length === 0 ? `Minimum ${PASSWORD_MIN_LENGTH} characters` : strengthLabel}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center min-h-[48px] px-gutter-lg py-3 mt-gutter-xs rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-opacity duration-state-change ease-state-change disabled:opacity-60"
            >
              <span>{submitting ? 'Creating account...' : t('registerBtn')}</span>
            </button>
          </form>

          <div className="flex flex-col items-center text-center gap-gutter-sm pt-gutter-xs border-t border-outline-variant">
            <p className="font-body text-body-md text-on-surface-variant">
              <span>{t('alreadyHave')}</span>
              <Link to="/login" className="font-label text-label-lg text-primary hover:underline ml-1">
                {t('loginLink')}
              </Link>
            </p>

            <p className="font-body text-label-sm text-on-surface-variant bg-surface-container px-3 py-2 rounded-md w-full">
              {t('emailNote')}
            </p>
          </div>
        </article>
      </main>

      <footer className="w-full max-w-md mx-auto text-center pb-gutter-sm">
        <span className="font-body text-label-sm text-on-surface-variant">
          RaithuPalaDairy · Andhra Pradesh
        </span>
      </footer>
    </div>
  );
}
