import { useNavigate } from 'react-router-dom';
import { formatIndianPhone } from '@raithupaladairy/shared';
import CustomerLayout from '../components/CustomerLayout';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CU';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export default function CustomerProfilePage() {
  const { user, logout, updateLanguagePreference } = useAuth();
  const { lang, setLang } = useLanguage();
  const navigate = useNavigate();

  const handleLanguage = async (next: 'en' | 'te') => {
    setLang(next);
    await updateLanguagePreference(next);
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

        {/* Account & Language */}
        <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-headline text-title-lg text-on-surface">Account &amp; Language</h2>
          <p className="font-body text-body-md text-on-surface-variant bg-surface-container rounded-md p-gutter-sm">
            Adding and verifying your email address (OTP) and changing your password will be
            available in Phase 3.
          </p>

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
