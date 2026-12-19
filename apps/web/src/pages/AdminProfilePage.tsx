import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  formatIndianPhone,
  getIstMonth,
  getUtf8ByteLength,
  type AuthResponse,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import EmailVerificationCard from '../components/EmailVerificationCard';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export default function AdminProfilePage() {
  const { user, logout, setSession, updateUser, updateLanguagePreference } = useAuth();
  const { lang, setLang } = useLanguage();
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
      setPwMessage({ ok: true, text: 'Password updated. Older sessions have been signed out.' });
    } catch (err) {
      setPwMessage({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Could not change password',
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
    <AdminLayout title="Profile" month={month} onMonthChange={setMonth}>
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
                Admin · {user ? formatIndianPhone(user.phone) : ''}
              </p>
            </div>
          </div>

          <div className="pt-gutter-md border-t border-outline-variant">
            <EmailVerificationCard
              user={user}
              onUserUpdated={updateUser}
              label="Email address"
              placeholder="admin@raithupaladairy.in"
              helperNote="Verify your email to receive new customer registration alerts and enable OTP password recovery."
            />
          </div>
        </article>

        {/* Language */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-title-lg text-on-surface">Language</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Switch interface text between English and Telugu.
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
          <h2 className="font-headline text-title-lg text-on-surface">Change password</h2>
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
              <span className="font-label text-label-md text-on-surface">Current password</span>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none"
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
                className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <div>
              <button
                type="submit"
                disabled={pwSaving}
                className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg disabled:opacity-60"
              >
                {pwSaving ? 'Updating...' : 'Update password'}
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
            <span>Sign out</span>
          </button>
        </div>
      </main>
    </AdminLayout>
  );
}
