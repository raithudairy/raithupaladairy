import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { formatIstShortDate, formatMonthLabel, getInitials, shiftMonth } from '@raithupaladairy/shared';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import NotificationBell from './NotificationBell';

const NAV_ITEMS = [
  { to: '/admin/overview', labelKey: 'tabOverview', icon: 'dashboard' },
  { to: '/admin/people', labelKey: 'tabPeople', icon: 'groups' },
  { to: '/admin/buffalo', labelKey: 'tabBuffalo', icon: 'agriculture' },
  { to: '/admin/expenses', labelKey: 'tabExpenses', icon: 'account_balance_wallet' },
  { to: '/admin/global', labelKey: 'tabGlobal', icon: 'tune' },
  { to: '/admin/profile', labelKey: 'tabProfile', icon: 'person' },
] as const;

const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((item) => item.to !== '/admin/profile');

interface AdminLayoutProps {
  title: string;
  month: string;
  onMonthChange?: (nextMonth: string) => void;
  children: ReactNode;
}

export default function AdminLayout({
  title,
  month,
  onMonthChange,
  children,
}: AdminLayoutProps) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const initials = getInitials(user?.name ?? 'Admin');
  const todayIst = formatIstShortDate(new Date());
  const monthLabel = formatMonthLabel(month);

  return (
    <div className="bg-background text-on-background font-body min-h-screen flex">
      {/* Left Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-surface-container-lowest border-r border-outline-variant min-h-screen p-gutter-md justify-between">
        <div className="flex flex-col gap-gutter-lg">
          <Link to="/" className="flex items-center gap-gutter-sm px-gutter-sm pt-gutter-xs">
            <span className="w-10 h-10 rounded-md bg-primary text-on-primary flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                water_drop
              </span>
            </span>
            <div className="flex flex-col">
              <span className="font-headline text-title-md text-on-surface">{t('brand')}</span>
              <span className="font-body text-label-sm text-on-surface-variant">{t('adminPortal')}</span>
            </div>
          </Link>

          <nav className="flex flex-col gap-gutter-xs" aria-label="Admin navigation">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  isActive
                    ? 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm'
                    : 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md text-on-surface-variant hover:bg-surface-container font-label text-label-lg transition-colors duration-state-change'
                }
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{t(item.labelKey)}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="p-gutter-sm rounded-md bg-surface-container text-on-surface flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">{t('todayIstLabel')}</span>
          <span className="font-label text-label-md text-on-surface tabular-nums">{todayIst}</span>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 lg:pb-0">
        {/* Top Bar — Desktop matches admin_people, Mobile matches mobile_admin_people */}
        <header className="sticky top-0 z-20 bg-surface border-b border-outline-variant px-gutter-md lg:px-gutter-xl h-16 lg:h-20 flex items-center justify-between gap-gutter-sm">
          <h1 className="font-headline text-title-lg lg:text-headline-md text-on-surface truncate">
            {title}
          </h1>

          {/* Mobile compact controls */}
          <div className="flex lg:hidden items-center gap-gutter-xs shrink-0">
            {onMonthChange ? (
              <div className="inline-flex items-center gap-0.5 min-h-[36px] px-1 rounded-full bg-surface-container border border-outline-variant">
                <button
                  type="button"
                  aria-label={t('prevMonth')}
                  onClick={() => onMonthChange(shiftMonth(month, -1))}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest"
                >
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                    chevron_left
                  </span>
                </button>
                <span className="font-label text-label-sm text-on-surface px-0.5 tabular-nums whitespace-nowrap">
                  {monthLabel}
                </span>
                <button
                  type="button"
                  aria-label={t('nextMonth')}
                  onClick={() => onMonthChange(shiftMonth(month, 1))}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest"
                >
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                    chevron_right
                  </span>
                </button>
              </div>
            ) : (
              <span className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-label text-label-sm tabular-nums">
                {monthLabel}
              </span>
            )}
            <NotificationBell viewAllTo="/admin/global#notifications" compact />
            <Link
              to="/admin/profile"
              aria-label="Admin profile"
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-primary text-on-primary font-headline text-label-lg shrink-0"
            >
              <span>{initials}</span>
            </Link>
          </div>

          {/* Desktop full controls */}
          <div className="hidden lg:flex items-center gap-gutter-md shrink-0">
            <div className="inline-flex items-center gap-0.5 min-h-[44px] px-1.5 rounded-full bg-surface-container border border-outline-variant">
              <button
                type="button"
                aria-label={t('prevMonth')}
                onClick={() => onMonthChange?.(shiftMonth(month, -1))}
                className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  chevron_left
                </span>
              </button>
              <span className="font-label text-label-md text-on-surface px-2 tabular-nums whitespace-nowrap">
                {monthLabel}
              </span>
              <button
                type="button"
                aria-label={t('nextMonth')}
                onClick={() => onMonthChange?.(shiftMonth(month, 1))}
                className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  chevron_right
                </span>
              </button>
            </div>

            <NotificationBell viewAllTo="/admin/global#notifications" />

            <Link
              to="/admin/profile"
              aria-label="Admin profile"
              className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-primary text-on-primary font-headline text-title-md shadow-sm shrink-0"
            >
              <span>{initials}</span>
            </Link>
          </div>
        </header>

        <div className="flex-1">{children}</div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface-container-lowest border-t border-outline-variant grid grid-cols-5"
        aria-label="Admin mobile navigation"
      >
        {MOBILE_NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              isActive
                ? 'flex flex-col items-center justify-center py-2 text-primary font-label text-label-sm'
                : 'flex flex-col items-center justify-center py-2 text-on-surface-variant font-label text-label-sm'
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className="material-symbols-outlined text-title-lg"
                  style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span>{t(item.labelKey)}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
