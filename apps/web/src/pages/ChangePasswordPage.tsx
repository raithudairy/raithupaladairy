import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  getUtf8ByteLength,
  type AuthResponse,
} from '@raithupaladairy/shared';
import { getHomePathForRole, useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';

export default function ChangePasswordPage() {
  const { user, setSession, logout } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setError(t('minCharsHint'));
      return;
    }
    if (getUtf8ByteLength(newPassword) > PASSWORD_MAX_BYTES) {
      setError(`Max ${PASSWORD_MAX_BYTES} bytes`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('passwordsDoNotMatch'));
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<AuthResponse>('/me/password', {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setSession(data);
      navigate(getHomePathForRole(data.user.role), { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('passwordUpdateError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-background text-on-background font-body min-h-screen flex items-center justify-center p-gutter-md">
      <article className="w-full max-w-md bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-lg">
        <header className="flex flex-col items-center text-center gap-gutter-sm">
          <div className="w-14 h-14 rounded-lg bg-primary text-on-primary flex items-center justify-center shadow-sm">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              lock_reset
            </span>
          </div>
          <h1 className="font-headline text-headline-md text-on-surface">{t('setNewPasswordTitle')}</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            {user?.name}, {t('setNewPasswordGreeting')}
          </p>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md"
          >
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-gutter-md">
          <input
            type="text"
            name="username"
            autoComplete="username"
            value={user?.phone ?? ''}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-on-surface">{t('newPasswordLabel')}</span>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={t('minCharsHint')}
              autoComplete="new-password"
              className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-md text-on-surface">{t('confirmPasswordLabel')}</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder={t('confirmPasswordPlaceholder')}
              autoComplete="new-password"
              className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-md bg-primary text-on-primary font-label text-label-lg disabled:opacity-60"
          >
            {submitting ? t('commonSaving') : t('savePasswordContinue')}
          </button>
        </form>

        <button
          type="button"
          onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
          className="font-label text-label-md text-on-surface-variant hover:text-primary"
        >
          {t('signOut')}
        </button>
      </article>
    </div>
  );
}
