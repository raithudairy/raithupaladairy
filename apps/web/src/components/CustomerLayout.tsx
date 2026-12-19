import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { formatIstShortDate, formatMonthLabel, shiftMonth } from '@raithupaladairy/shared';
import { useAuth } from '../context/AuthContext';
import NotificationBell from './NotificationBell';

const NAV_ITEMS = [
  { to: '/customer', label: 'Home', mobileLabel: 'Home', icon: 'home', end: true },
  { to: '/customer/milk', label: 'Daily Milk', mobileLabel: 'Milk', icon: 'water_drop', end: false },
  {
    to: '/customer/bills',
    label: 'Bills & Payments',
    mobileLabel: 'Bills',
    icon: 'receipt_long',
    end: false,
  },
  { to: '/customer/profile', label: 'Profile', mobileLabel: 'Profile', icon: 'person', end: false },
] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CU';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

interface CustomerLayoutProps {
  title: string;
  month?: string;
  onMonthChange?: (nextMonth: string) => void;
  children: ReactNode;
}

export default function CustomerLayout({
  title,
  month,
  onMonthChange,
  children,
}: CustomerLayoutProps) {
  const { user } = useAuth();
  const initials = getInitials(user?.name ?? 'Customer');
  const todayIst = formatIstShortDate(new Date());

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
              <span className="font-headline text-title-md text-on-surface">RaithuPalaDairy</span>
              <span className="font-body text-label-sm text-on-surface-variant">
                Customer Portal
              </span>
            </div>
          </Link>

          <nav className="flex flex-col gap-gutter-xs" aria-label="Customer navigation">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  isActive
                    ? 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm'
                    : 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md text-on-surface-variant hover:bg-surface-container font-label text-label-lg transition-colors duration-state-change'
                }
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="p-gutter-sm rounded-md bg-surface-container text-on-surface flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">Today · IST</span>
          <span className="font-label text-label-md text-on-surface tabular-nums">{todayIst}</span>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 lg:pb-0">
        <header className="sticky top-0 z-20 bg-surface border-b border-outline-variant px-gutter-md lg:px-gutter-xl h-16 lg:h-20 flex items-center justify-between gap-gutter-sm">
          <h1 className="font-headline text-title-lg lg:text-headline-md text-on-surface truncate">
            {title}
          </h1>

          <div className="flex items-center gap-gutter-xs sm:gap-gutter-md shrink-0">
            {month && onMonthChange && (
              <div className="inline-flex items-center gap-0.5 min-h-[40px] lg:min-h-[44px] px-1 rounded-full bg-surface-container border border-outline-variant">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => onMonthChange(shiftMonth(month, -1))}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    chevron_left
                  </span>
                </button>
                <span className="font-label text-label-sm lg:text-label-md text-on-surface px-1 sm:px-2 tabular-nums whitespace-nowrap">
                  {formatMonthLabel(month)}
                </span>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => onMonthChange(shiftMonth(month, 1))}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    chevron_right
                  </span>
                </button>
              </div>
            )}

            <NotificationBell compact />

            <Link
              to="/customer/profile"
              aria-label="Customer profile"
              className="inline-flex items-center justify-center w-10 h-10 lg:w-11 lg:h-11 rounded-full bg-primary text-on-primary font-headline text-label-lg lg:text-title-md shadow-sm shrink-0"
            >
              <span>{initials}</span>
            </Link>
          </div>
        </header>

        <div className="flex-1">{children}</div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface-container-lowest border-t border-outline-variant grid grid-cols-4"
        aria-label="Customer mobile navigation"
      >
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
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
                <span>{item.mobileLabel}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
