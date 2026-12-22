import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  formatIndianPhone,
  getIstMonth,
  getUtf8ByteLength,
  getInitials,
  type AuthResponse,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import EmailVerificationCard from '../components/EmailVerificationCard';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';

export default function AdminProfilePage() {
  const { user, logout, setSession, updateUser, updateLanguagePreference } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const navigate = useNavigate();
  const [month, setMonth] = useState(getIstMonth());

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const handleLanguage = async (next: 'en' | 'te') => {
    setLang(next);
    await updateLanguagePreference(next);
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMessage(null);
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setPwMessage({
        ok: false,
        text: `New password must be at least ${PASSWORD_MIN_LENGTH} characters`,
      });
      return;
    }
    if (getUtf8ByteLength(newPassword) > PASSWORD_MAX_BYTES) {
      setPwMessage({
        ok: false,
        text: `New password must be at most ${PASSWORD_MAX_BYTES} bytes`,
      });
      return;
    }
    setPwSaving(true);
    try {
      const data = await apiFetch<AuthResponse>('/me/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setSession(data);
      setCurrentPassword('');
      setNewPassword('');
      setPwMessage({ ok: true, text: t('passwordUpdatedWeb') });
    } catch (err) {
      setPwMessage({
        ok: false,
        text: err instanceof ApiError ? err.message : t('passwordUpdateError'),
      });
    } finally {
      setPwSaving(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <AdminLayout title={t('tabProfile')} month={month} onMonthChange={setMonth}>
      <main className="max-w-3xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        {/* Admin Identity & Email OTP (matches docs/design/admin_profile/code.html) */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-lg">
          <div className="flex items-center gap-gutter-md">
            <span className="w-16 h-16 rounded-full bg-primary text-on-primary font-headline text-headline-md flex items-center justify-center shrink-0">
              {getInitials(user?.name ?? 'Admin')}
            </span>
            <div>
              <h2 className="font-headline text-headline-sm text-on-surface">{user?.name}</h2>
              <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                {t('administratorLabel')} · {user ? formatIndianPhone(user.phone) : ''}
              </p>
            </div>
          </div>

          <div className="pt-gutter-md border-t border-outline-variant">
            <EmailVerificationCard
              user={user}
              onUserUpdated={updateUser}
              label={t('emailAddressLabel')}
              placeholder="admin@raithupaladairy.in"
              helperNote={t('adminEmailHelper')}
            />
          </div>
        </article>

        {/* Language */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-title-lg text-on-surface">{t('appLanguage')}</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              {t('languageSwitchDesc')}
            </p>
          </div>
          <div className="flex items-center gap-gutter-xs shrink-0">
            <button
              type="button"
              onClick={() => void handleLanguage('en')}
              className={
                lang === 'en'
                  ? 'min-h-[44px] px-gutter-md rounded-full bg-primary text-on-primary font-label text-label-md'
                  : 'min-h-[44px] px-gutter-md rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-md'
              }
            >
              English
            </button>
            <button
              type="button"
              onClick={() => void handleLanguage('te')}
              className={
                lang === 'te'
                  ? 'min-h-[44px] px-gutter-md rounded-full bg-primary text-on-primary font-label text-label-md'
                  : 'min-h-[44px] px-gutter-md rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-md'
              }
            >
              తెలుగు
            </button>
          </div>
        </article>

        {/* Change Password */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-headline text-title-lg text-on-surface">{t('passwordSectionTitle')}</h2>
          {pwMessage && (
            <div
              role="alert"
              className={
                pwMessage.ok
                  ? 'rounded-md bg-success-container text-on-success-container p-gutter-sm font-body text-body-md'
                  : 'rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md'
              }
            >
              {pwMessage.text}
            </div>
          )}
          <form onSubmit={(e) => void handleChangePassword(e)} className="flex flex-col gap-gutter-md">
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
              <span className="font-label text-label-md text-on-surface">{t('currentPasswordLabel')}</span>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">{t('newPasswordLabel')}</span>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder={t('minCharsHint')}
                className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <div>
              <button
                type="submit"
                disabled={pwSaving}
                className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg disabled:opacity-60"
              >
                {pwSaving ? t('commonUpdating') : t('updatePasswordBtn')}
              </button>
            </div>
          </form>
        </article>

        {/* Sign Out */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest text-error border border-error font-label text-label-lg hover:bg-error-container"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              logout
            </span>
            <span>{t('signOut')}</span>
          </button>
        </div>
      </main>
    </AdminLayout>
  );
}
