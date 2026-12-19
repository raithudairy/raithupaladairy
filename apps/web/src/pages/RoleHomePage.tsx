import { useNavigate } from 'react-router-dom';
import { formatIndianPhone, type UserRole } from '@raithupaladairy/shared';
import NotificationBell from '../components/NotificationBell';
import { useAuth } from '../context/AuthContext';

const ROLE_LABELS: Record<UserRole, { title: string; note: string }> = {
  admin: { title: 'Admin Portal', note: 'Use the Admin dashboard.' },
  customer: {
    title: 'Customer Dashboard',
    note: 'Daily milk entries, bills, and payment receipts are coming in Phase 2.',
  },
  delivery: {
    title: 'Delivery Dashboard',
    note: 'Today’s milk entry logging and customer lookup are coming in Phase 2.',
  },
  grazing: {
    title: 'Grazing Worker Dashboard',
    note: 'Daily photo check-ins, attendance, and wages are coming in Phase 4.',
  },
  farmer: {
    title: 'Farmer Supplier Dashboard',
    note: 'Milk supply records and payments are coming in Phase 4.',
  },
  buffalo: {
    title: 'Buffalo Worker Dashboard',
    note: 'Active buffalo list and daily production logging are coming in Phase 5.',
  },
};

export default function RoleHomePage({ role }: { role: UserRole }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const meta = ROLE_LABELS[role];

  return (
    <div className="min-h-screen bg-background text-on-background flex flex-col">
      <header className="bg-surface border-b border-outline-variant px-gutter-md h-16 flex items-center justify-between">
        <div className="flex items-center gap-gutter-sm">
          <span className="w-10 h-10 rounded-md bg-primary text-on-primary flex items-center justify-center shadow-sm">
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              water_drop
            </span>
          </span>
          <span className="font-headline text-title-md text-on-surface">RaithuPalaDairy</span>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <NotificationBell compact />
          <button
            type="button"
            onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
            className="inline-flex items-center gap-gutter-xs min-h-[40px] px-gutter-md rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-md hover:bg-success-container"
          >
            <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
              logout
            </span>
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-gutter-md">
        <article className="max-w-lg w-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <span className="self-start px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
            Signed in · {meta.title}
          </span>
          <h1 className="font-headline text-headline-md text-on-surface">
            Welcome, {user?.name}
          </h1>
          <p className="font-body text-body-md text-on-surface-variant tabular-nums">
            {user ? formatIndianPhone(user.phone) : ''}
          </p>
          <p className="font-body text-body-lg text-on-surface-variant bg-surface-container rounded-md p-gutter-md">
            {meta.note}
          </p>
        </article>
      </main>
    </div>
  );
}
