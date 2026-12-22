import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  formatIndianPhone,
  getUtf8ByteLength,
  getInitials,
  type AuthResponse,
} from '@raithupaladairy/shared';
import CustomerLayout from '../components/CustomerLayout';
import EmailVerificationCard from '../components/EmailVerificationCard';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';
import { ANDROID_APK_URL } from '../lib/appDownload';

export default function CustomerProfilePage() {
  const { user, logout, setSession, updateUser, updateLanguagePreference } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const handleLanguage = async (next: 'en' | 'te') => {
    setLang(next);
    await updateLanguagePreference(next);
  };

  const canChangePassword = Boolean(user?.emailVerified && user?.email);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMessage(null);
    if (!currentPassword) {
      setPwMessage({ ok: false, text: 'Enter your current password' });
      return;
    }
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
      setPwMessage({
        ok: true,
        text: 'Password updated. Older sessions have been signed out.',
      });
    } catch (err) {
      setPwMessage({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Could not change password',
      });
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <CustomerLayout title="Profile">
      <main className="max-w-3xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        {/* Identity Card (read-only name & phone per spec) */}
        <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex items-center gap-gutter-md">
          <span className="w-16 h-16 rounded-full bg-primary-container text-on-primary-container font-headline text-headline-sm flex items-center justify-center shrink-0">
            {getInitials(user?.name ?? 'CU')}
          </span>
          <div className="flex flex-col gap-1 min-w-0">
            <h2 className="font-headline text-title-lg text-on-surface truncate">{user?.name}</h2>
            <p className="font-body text-body-md text-on-surface-variant tabular-nums">
              {user ? formatIndianPhone(user.phone) : ''}
            </p>
            <span className="font-body text-label-sm text-on-surface-variant">
              Contact the admin to update your name or phone number.
            </span>
          </div>
        </section>

        {/* Account Details & Language (matches docs/design/customer_profile/code.html) */}
        <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-headline text-title-lg text-on-surface">Account &amp; Language</h2>

          <EmailVerificationCard
            user={user}
            onUserUpdated={updateUser}
            label="Email address (optional)"
            placeholder="Add your email for bill receipts"
            helperNote="Verify your email with a 6-digit OTP to receive bill PDFs, payment receipts, and unlock password change."
          />

          <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-outline-variant">
            <span className="font-label text-label-md text-on-surface">App Language</span>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <button
                type="button"
                onClick={() => void handleLanguage('en')}
                className={
                  lang === 'en'
                    ? 'min-h-[48px] px-gutter-md py-2 rounded-md bg-primary text-on-primary font-label text-label-lg'
                    : 'min-h-[48px] px-gutter-md py-2 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-lg'
                }
              >
                English (EN)
              </button>
              <button
                type="button"
                onClick={() => void handleLanguage('te')}
                className={
                  lang === 'te'
                    ? 'min-h-[48px] px-gutter-md py-2 rounded-md bg-primary text-on-primary font-label text-label-lg'
                    : 'min-h-[48px] px-gutter-md py-2 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-lg'
                }
              >
                తెలుగు (తె)
              </button>
            </div>
          </div>
        </section>

        {/* Change Password (unlocked once email is verified) */}
        <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-title-lg text-on-surface">Change password</h2>
            {canChangePassword ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  lock_open
                </span>
                <span>Unlocked</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm">
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  lock
                </span>
                <span>Locked</span>
              </span>
            )}
          </div>

          {!canChangePassword ? (
            <p className="font-body text-body-md text-on-surface-variant bg-surface-container rounded-md p-gutter-md">
              Verify your email address with OTP above to unlock password change. If you cannot
              access email, contact the admin to reset your password.
            </p>
          ) : (
            <>
              {pwMessage && (
                <div
                  role={pwMessage.ok ? 'status' : 'alert'}
                  className={
                    pwMessage.ok
                      ? 'rounded-md bg-success-container text-on-success-container p-gutter-sm font-body text-body-md'
                      : 'rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md'
                  }
                >
                  {pwMessage.text}
                </div>
              )}
              <form
                onSubmit={(e) => void handleChangePassword(e)}
                className="flex flex-col gap-gutter-md"
              >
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
                  <span className="font-label text-label-md text-on-surface">
                    Current password
                  </span>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="Enter current password"
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">New password</span>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder={`Minimum ${PASSWORD_MIN_LENGTH} characters`}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                  />
                </label>
                <div>
                  <button
                    type="submit"
                    disabled={pwSaving}
                    className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg hover:opacity-95 disabled:opacity-60"
                  >
                    {pwSaving ? 'Updating...' : 'Update password'}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>

        {/* Android App Download */}
        <section className="bg-surface-container rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-1">
            <h2 className="font-headline text-title-lg text-on-surface">
              {t('downloadApp')}
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              {ANDROID_APK_URL ? t('downloadAppHint') : t('downloadAppUnavailable')}
            </p>
          </div>
          {ANDROID_APK_URL ? (
            <a
              href={ANDROID_APK_URL}
              target="_blank"
              rel="noopener noreferrer"
              download
              className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg hover:opacity-95 shrink-0"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                download
              </span>
              <span>{t('downloadApp')}</span>
            </a>
          ) : null}
        </section>

        {/* Sign Out */}
        <section className="flex justify-end">
          <button
            type="button"
            onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
            className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-error-container text-on-error-container font-label text-label-lg hover:opacity-95"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              logout
            </span>
            <span>Sign out</span>
          </button>
        </section>
      </main>
    </CustomerLayout>
  );
}
