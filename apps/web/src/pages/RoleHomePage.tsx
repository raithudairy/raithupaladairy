import { useNavigate } from 'react-router-dom';
import { formatIndianPhone, type UserRole } from '@raithupaladairy/shared';
import NotificationBell from '../components/NotificationBell';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

const ROLE_LABEL_KEYS: Record<
  UserRole,
  {
    title: 'roleAdminTitle' | 'roleCustomerTitle' | 'roleDeliveryTitle' | 'roleGrazingTitle' | 'roleFarmerTitle' | 'roleBuffaloTitle';
    note: 'roleAdminNote' | 'roleCustomerNote' | 'roleDeliveryNote' | 'roleGrazingNote' | 'roleFarmerNote' | 'roleBuffaloNote';
  }
> = {
  admin: { title: 'roleAdminTitle', note: 'roleAdminNote' },
  customer: { title: 'roleCustomerTitle', note: 'roleCustomerNote' },
  delivery: { title: 'roleDeliveryTitle', note: 'roleDeliveryNote' },
  grazing: { title: 'roleGrazingTitle', note: 'roleGrazingNote' },
  farmer: { title: 'roleFarmerTitle', note: 'roleFarmerNote' },
  buffalo: { title: 'roleBuffaloTitle', note: 'roleBuffaloNote' },
};

export default function RoleHomePage({ role }: { role: UserRole }) {
  const { user, logout } = useAuth();
  const { lang, toggleLang, t } = useLanguage();
  const navigate = useNavigate();
  const meta = ROLE_LABEL_KEYS[role];

  return (
    <div className="min-h-screen bg-background text-on-background flex flex-col">
      <header className="bg-surface border-b border-outline-variant px-gutter-md h-16 flex items-center justify-between gap-2">
        <div className="flex items-center gap-gutter-sm">
          <span className="w-10 h-10 rounded-md bg-primary text-on-primary flex items-center justify-center shadow-sm">
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              water_drop
            </span>
          </span>
          <span className="font-headline text-title-md text-on-surface">{t('brand')}</span>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <button
            type="button"
            onClick={toggleLang}
            className="min-h-[40px] px-3 rounded-full bg-surface-container border border-outline-variant font-label text-label-sm text-on-surface hover:border-primary"
          >
            {lang === 'en' ? 'తెలుగు' : 'EN'}
          </button>
          <NotificationBell compact />
          <button
            type="button"
            onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
            className="inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-md rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-md hover:bg-success-container"
          >
            <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
              logout
            </span>
            <span>{t('signOut')}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-gutter-md">
        <article className="max-w-lg w-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <span className="self-start px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
            {t('signedInLabel')} · {t(meta.title)}
          </span>
          <h1 className="font-headline text-headline-md text-on-surface">
            {t('welcomePrefix')}, {user?.name}
          </h1>
          <p className="font-body text-body-md text-on-surface-variant tabular-nums">
            {user ? formatIndianPhone(user.phone) : ''}
          </p>
          <p className="font-body text-body-lg text-on-surface-variant bg-surface-container rounded-md p-gutter-md">
            {t(meta.note)}
          </p>
        </article>
      </main>
    </div>
  );
}
