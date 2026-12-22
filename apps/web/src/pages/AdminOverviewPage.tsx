import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type AdminOverviewResponse,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import { ApiError, apiFetch } from '../lib/api';

export default function AdminOverviewPage() {
  const [month, setMonth] = useState(getIstMonth());
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [milkExpanded, setMilkExpanded] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<AdminOverviewResponse>(
        `/admin/overview?month=${encodeURIComponent(month)}`,
      );
      setOverview(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load overview metrics');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  const monthLabel = formatMonthLabel(month);
  const billsTotal = overview?.bills.totalCount ?? 0;
  const billsPaid = overview?.bills.paidCount ?? 0;
  const billsPending = (overview?.bills.partiallyPaidCount ?? 0) + (overview?.bills.unpaidCount ?? 0);
  const paidPct = billsTotal > 0 ? Math.round((billsPaid / billsTotal) * 100) : 0;
  const dashOffset = Math.round((paidPct / 100) * 88);

  return (
    <AdminLayout title="Overview" month={month} onMonthChange={setMonth}>
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        {error && (
          <div
            role="alert"
            className="rounded-md bg-error-container text-on-error-container p-gutter-md flex items-center justify-between"
          >
            <span className="font-body text-body-md">{error}</span>
            <button type="button" onClick={() => void load()} className="font-label text-label-md underline">
              Retry
            </button>
          </div>
        )}

        {/* Top Summary Row (matches docs/design/admin_overview/code.html) */}
        <section
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch"
          aria-label="Monthly and daily summary"
        >
          {/* (1) Today's Milk Entries */}
          <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface-variant">
                  Today&apos;s Milk Entries
                </span>
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {loading ? '—' : formatLitres(overview?.todayMilk.totalMl ?? 0)}
                </span>
              </div>
              <span className="w-11 h-11 rounded-md bg-success-container text-on-success-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  water_drop
                </span>
              </span>
            </div>

            <button
              type="button"
              aria-expanded={milkExpanded}
              onClick={() => setMilkExpanded((prev) => !prev)}
              className="inline-flex items-center justify-between w-full min-h-[40px] px-3 py-1.5 rounded-md bg-surface-container text-on-surface font-label text-label-sm hover:border-primary border border-outline-variant"
            >
              <span>Breakdown by size &amp; session</span>
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                {milkExpanded ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {milkExpanded && (
              <div className="flex flex-col gap-gutter-sm pt-2 border-t border-outline-variant">
                {/* Morning breakdown */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-body-md">
                    <span className="inline-flex items-center gap-1 text-on-surface-variant">
                      <span className="material-symbols-outlined text-body-lg text-accent" aria-hidden="true">
                        wb_sunny
                      </span>{' '}
                      Morning
                    </span>
                    <span className="font-label text-label-md text-on-surface tabular-nums">
                      {formatLitres(overview?.todayMilk.morningMl ?? 0)}
                      <span className="text-on-surface-variant font-body text-label-sm ml-1">
                        ({overview?.todayMilk.morningEntryCount ?? 0})
                      </span>
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1 text-center">
                    <div className="rounded-sm bg-surface-container p-1.5">
                      <span className="block font-label text-label-sm text-on-surface-variant">¼ L</span>
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {overview?.todayMilk.morningBySize?.ml250 ?? 0}
                      </span>
                    </div>
                    <div className="rounded-sm bg-surface-container p-1.5">
                      <span className="block font-label text-label-sm text-on-surface-variant">½ L</span>
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {overview?.todayMilk.morningBySize?.ml500 ?? 0}
                      </span>
                    </div>
                    <div className="rounded-sm bg-surface-container p-1.5">
                      <span className="block font-label text-label-sm text-on-surface-variant">¾ L</span>
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {overview?.todayMilk.morningBySize?.ml750 ?? 0}
                      </span>
                    </div>
                    <div className="rounded-sm bg-surface-container p-1.5">
                      <span className="block font-label text-label-sm text-on-surface-variant">1 L</span>
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {overview?.todayMilk.morningBySize?.ml1000 ?? 0}
                      </span>
                    </div>
                    <div className="rounded-sm bg-surface-container p-1.5">
                      <span className="block font-label text-label-sm text-on-surface-variant">Other</span>
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {overview?.todayMilk.morningBySize?.other ?? 0}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Evening breakdown */}
                <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant">
                  <div className="flex items-center justify-between text-body-md">
                    <span className="inline-flex items-center gap-1 text-on-surface-variant">
                      <span className="material-symbols-outlined text-body-lg text-secondary" aria-hidden="true">
                        dark_mode
                      </span>{' '}
                      Evening
                    </span>
                    <span className="font-label text-label-md text-on-surface tabular-nums">
                      {formatLitres(overview?.todayMilk.eveningMl ?? 0)}
                      <span className="text-on-surface-variant font-body text-label-sm ml-1">
                        ({overview?.todayMilk.eveningEntryCount ?? 0})
                      </span>
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1 text-center">
                    <div className="rounded-sm bg-surface-container p-1.5">
                      <span className="block font-label text-label-sm text-on-surface-variant">¼ L</span>
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {overview?.todayMilk.eveningBySize?.ml250 ?? 0}
                      </span>
                    </div>
                    <div className="rounded-sm bg-surface-container p-1.5">
                      <span className="block font-label text-label-sm text-on-surface-variant">½ L</span>
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {overview?.todayMilk.eveningBySize?.ml500 ?? 0}
                      </span>
                    </div>
                    <div className="rounded-sm bg-surface-container p-1.5">
                      <span className="block font-label text-label-sm text-on-surface-variant">¾ L</span>
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {overview?.todayMilk.eveningBySize?.ml750 ?? 0}
                      </span>
                    </div>
                    <div className="rounded-sm bg-surface-container p-1.5">
                      <span className="block font-label text-label-sm text-on-surface-variant">1 L</span>
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {overview?.todayMilk.eveningBySize?.ml1000 ?? 0}
                      </span>
                    </div>
                    <div className="rounded-sm bg-surface-container p-1.5">
                      <span className="block font-label text-label-sm text-on-surface-variant">Other</span>
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {overview?.todayMilk.eveningBySize?.other ?? 0}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </article>

          {/* (2) Payments */}
          <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface-variant">
                  Payments ({monthLabel})
                </span>
                <span className="font-headline text-headline-lg text-primary tabular-nums">
                  {loading ? '—' : formatInr(overview?.payments.receivedThisMonthPaise ?? 0)}
                </span>
                <span className="font-body text-label-sm text-on-surface-variant">
                  Received this month
                </span>
              </div>
              <span className="w-11 h-11 rounded-md bg-success-container text-on-success-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  payments
                </span>
              </span>
            </div>

            <div className="rounded-md bg-warning-container p-3 flex items-center justify-between">
              <span className="font-label text-label-md text-on-warning-container">
                Still to receive
              </span>
              <span className="font-headline text-title-md text-on-warning-container tabular-nums">
                {formatInr(overview?.payments.stillToReceivePaise ?? 0)}
              </span>
            </div>
          </article>

          {/* (3) Bills Donut (uses currentColor with token classes — zero hex literals) */}
          <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface-variant">
                  Monthly Bills
                </span>
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {loading ? '—' : billsTotal}
                </span>
                <span className="font-body text-label-sm text-on-surface-variant">
                  Total generated
                </span>
              </div>

              <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 36 36" className="w-16 h-16 -rotate-90" aria-label={`${paidPct}% bills paid`}>
                  <circle
                    cx="18"
                    cy="18"
                    r="14"
                    fill="none"
                    className="text-warning-container"
                    stroke="currentColor"
                    strokeWidth="4.5"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r="14"
                    fill="none"
                    className="text-primary"
                    stroke="currentColor"
                    strokeWidth="4.5"
                    strokeDasharray={`${dashOffset} 88`}
                    strokeLinecap="round"
                  />
                </svg>
                <span className="absolute font-label text-label-sm text-on-surface tabular-nums">
                  {paidPct}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="rounded-md bg-success-container px-3 py-2 flex items-center justify-between">
                <span className="font-label text-label-sm text-on-success-container">Paid</span>
                <span className="font-label text-label-lg text-on-success-container tabular-nums">
                  {billsPaid}
                </span>
              </div>
              <div className="rounded-md bg-warning-container px-3 py-2 flex items-center justify-between">
                <span className="font-label text-label-sm text-on-warning-container">Pending</span>
                <span className="font-label text-label-lg text-on-warning-container tabular-nums">
                  {billsPending}
                </span>
              </div>
            </div>
          </article>

          {/* (4) Monthly Revenue */}
          <article className="h-full bg-surface-container rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface-variant">
                  Monthly Revenue
                </span>
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {loading ? '—' : formatInr(overview?.revenueThisMonthPaise ?? 0)}
                </span>
              </div>
              <span className="w-11 h-11 rounded-md bg-surface-container-lowest text-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  trending_up
                </span>
              </span>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-outline-variant">
              <span className="font-body text-body-md text-on-surface-variant">
                Payments received in {monthLabel}
              </span>
            </div>
          </article>
        </section>

        {/* Three Small Stat Tiles */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md" aria-label="Active counts">
          <Link
            to="/admin/people"
            className="bg-surface-container-lowest rounded-lg p-gutter-md border border-outline-variant shadow-sm flex items-center justify-between hover:border-primary transition-colors"
          >
            <div className="flex items-center gap-gutter-md">
              <span className="w-11 h-11 rounded-md bg-success-container text-on-success-container flex items-center justify-center">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  home
                </span>
              </span>
              <div>
                <span className="block font-body text-body-md text-on-surface-variant">
                  Customers
                </span>
                <span className="font-headline text-headline-md text-on-surface tabular-nums">
                  {overview?.counts.customers ?? 0}
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-on-surface-variant" aria-hidden="true">
              chevron_right
            </span>
          </Link>

          <Link
            to="/admin/people"
            className="bg-surface-container-lowest rounded-lg p-gutter-md border border-outline-variant shadow-sm flex items-center justify-between hover:border-primary transition-colors"
          >
            <div className="flex items-center gap-gutter-md">
              <span className="w-11 h-11 rounded-md bg-secondary-container text-on-secondary-container flex items-center justify-center">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  badge
                </span>
              </span>
              <div>
                <span className="block font-body text-body-md text-on-surface-variant">
                  Workers &amp; Farmers
                </span>
                <span className="font-headline text-headline-md text-on-surface tabular-nums">
                  {overview?.counts.workers ?? 0}
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-on-surface-variant" aria-hidden="true">
              chevron_right
            </span>
          </Link>

          <Link
            to="/admin/buffalo"
            className="bg-surface-container-lowest rounded-lg p-gutter-md border border-outline-variant shadow-sm flex items-center justify-between hover:border-primary transition-colors"
          >
            <div className="flex items-center gap-gutter-md">
              <span className="w-11 h-11 rounded-md bg-warning-container text-on-warning-container flex items-center justify-center">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  agriculture
                </span>
              </span>
              <div>
                <span className="block font-body text-body-md text-on-surface-variant">
                  Active Buffaloes
                </span>
                <span className="font-headline text-headline-md text-on-surface tabular-nums">
                  {overview?.counts.activeBuffaloes ?? 0}
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-on-surface-variant" aria-hidden="true">
              chevron_right
            </span>
          </Link>
        </section>

        {/* Needs Attention */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between">
            <h2 className="font-headline text-title-lg text-on-surface">Needs attention</h2>
            <span className="px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm tabular-nums">
              {overview?.needsAttention.highBalanceCustomers.length ?? 0} items
            </span>
          </header>

          {(overview?.needsAttention.highBalanceCustomers.length ?? 0) === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant">
              No overdue customer balances right now. Grazing worker absence alerts arrive in Phase
              4.
            </p>
          ) : (
            <ul className="flex flex-col gap-gutter-sm">
              {overview!.needsAttention.highBalanceCustomers.map((c) => (
                <li
                  key={c.customerId}
                  className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-between gap-gutter-sm"
                >
                  <div className="flex items-center gap-gutter-sm min-w-0">
                    <span className="w-10 h-10 rounded-full bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        account_balance_wallet
                      </span>
                    </span>
                    <div className="min-w-0">
                      <p className="font-label text-label-lg text-on-surface truncate">{c.name}</p>
                      <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                        Balance due: {formatInr(c.balancePaise)}
                      </p>
                    </div>
                  </div>
                  <Link
                    to={`/admin/people/customers/${c.customerId}`}
                    className="font-label text-label-md text-primary hover:underline shrink-0"
                  >
                    View
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>
      </main>
    </AdminLayout>
  );
}
