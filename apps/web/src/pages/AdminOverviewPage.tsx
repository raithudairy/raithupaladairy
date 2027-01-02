import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buildWhatsAppPaymentReminderMessage,
  buildWhatsAppUrl,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type AdminOverviewResponse,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import DayBookCard from '../components/DayBookCard';
import ProfitTrendCard from '../components/ProfitTrendCard';
import ReminderQueueModal from '../components/ReminderQueueModal';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiFetch, downloadAuthorizedFile } from '../lib/api';

export default function AdminOverviewPage() {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [month, setMonth] = useState(getIstMonth());
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [milkExpanded, setMilkExpanded] = useState(true);
  const [reminderQueueOpen, setReminderQueueOpen] = useState(false);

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
    <AdminLayout title={t('tabOverview')} month={month} onMonthChange={setMonth}>
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        {error && (
          <div
            role="alert"
            className="rounded-md bg-error-container text-on-error-container p-gutter-md flex items-center justify-between"
          >
            <span className="font-body text-body-md">{error}</span>
            <button type="button" onClick={() => void load()} className="font-label text-label-md underline">
              {t('commonRetry')}
            </button>
          </div>
        )}

        {/* 4-Button Quick-Action Grid */}
        <section
          className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-sm"
          aria-label="Quick actions"
        >
          <Link
            to="/admin/people?section=shop"
            className="rounded-lg p-3.5 bg-success-container/70 border border-primary/20 shadow-sm hover:shadow-md hover:border-primary transition-all flex items-center gap-3"
          >
            <span className="w-10 h-10 rounded-md bg-primary text-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">water_drop</span>
            </span>
            <span className="font-label text-label-md text-on-surface">+ Shop Milk</span>
          </Link>
          <Link
            to="/admin/people?section=shop&tab=products"
            className="rounded-lg p-3.5 bg-secondary-container/70 border border-outline-variant shadow-sm hover:shadow-md hover:border-primary transition-all flex items-center gap-3"
          >
            <span className="w-10 h-10 rounded-md bg-on-secondary-container text-surface flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">shopping_bag</span>
            </span>
            <span className="font-label text-label-md text-on-surface">+ Product Sale</span>
          </Link>
          <Link
            to="/admin/expenses"
            className="rounded-lg p-3.5 bg-warning-container/60 border border-outline-variant shadow-sm hover:shadow-md hover:border-primary transition-all flex items-center gap-3"
          >
            <span className="w-10 h-10 rounded-md bg-on-warning-container text-surface flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">account_balance_wallet</span>
            </span>
            <span className="font-label text-label-md text-on-surface">+ Expense</span>
          </Link>
          <button
            type="button"
            onClick={() => setReminderQueueOpen(true)}
            className="rounded-lg p-3.5 bg-error-container/50 border border-outline-variant shadow-sm hover:shadow-md hover:border-primary transition-all flex items-center gap-3 text-left"
          >
            <span className="w-10 h-10 rounded-md bg-error text-on-error flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">chat</span>
            </span>
            <span className="font-label text-label-md text-on-surface">
              Reminders ({overview?.needsAttention.highBalanceCustomers.length ?? 0})
            </span>
          </button>
        </section>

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
                  {t('todaysMilkEntries')}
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
              <span>{t('breakdownBySizeSession')}</span>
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
                      {t('morning')}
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
                      <span className="block font-label text-label-sm text-on-surface-variant">{t('otherSizeLabel')}</span>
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
                      {t('evening')}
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
                      <span className="block font-label text-label-sm text-on-surface-variant">{t('otherSizeLabel')}</span>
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
                  {t('paymentsLabel')} ({monthLabel})
                </span>
                <span className="font-headline text-headline-lg text-primary tabular-nums">
                  {loading ? '—' : formatInr(overview?.payments.receivedThisMonthPaise ?? 0)}
                </span>
                <span className="font-body text-label-sm text-on-surface-variant">
                  {t('receivedThisMonth')}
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
                {t('stillToReceive')}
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
                  {t('monthlyBills')}
                </span>
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {loading ? '—' : billsTotal}
                </span>
                <span className="font-body text-label-sm text-on-surface-variant">
                  {t('totalGenerated')}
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
                <span className="font-label text-label-sm text-on-success-container">{t('statusPaid')}</span>
                <span className="font-label text-label-lg text-on-success-container tabular-nums">
                  {billsPaid}
                </span>
              </div>
              <div className="rounded-md bg-warning-container px-3 py-2 flex items-center justify-between">
                <span className="font-label text-label-sm text-on-warning-container">{t('pendingLabel')}</span>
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
                  {t('monthlyRevenue')}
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
                {t('paymentsReceivedIn')} {monthLabel}
              </span>
            </div>
          </article>
        </section>

        {/* Stat Tiles */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-gutter-md" aria-label="Active counts">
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
                  {t('customersLabel')}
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
                  {t('workersAndFarmers')}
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
                  {t('activeBuffaloesTitle')}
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

          <Link
            to="/admin/people?section=shop&tab=sales"
            className="bg-surface-container-lowest rounded-lg p-gutter-md border border-outline-variant shadow-sm flex items-center justify-between hover:border-primary transition-colors"
          >
            <div className="flex items-center gap-gutter-md">
              <span className="w-11 h-11 rounded-md bg-primary-container text-on-primary-container flex items-center justify-center">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  storefront
                </span>
              </span>
              <div>
                <span className="block font-body text-body-md text-on-surface-variant">
                  {t('shopSalesOverviewLabel')}
                </span>
                <span className="font-headline text-headline-md text-on-surface tabular-nums">
                  {loading ? '—' : formatInr(overview?.shopSales?.monthAmountPaise ?? 0)}
                </span>
                <span className="block font-body text-label-sm text-on-surface-variant tabular-nums">
                  {formatLitres(overview?.shopSales?.monthMl ?? 0)} · {t('farmerSupplyTodayBtn')}:{' '}
                  {formatInr(overview?.shopSales?.todayAmountPaise ?? 0)}
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-on-surface-variant" aria-hidden="true">
              chevron_right
            </span>
          </Link>

          <Link
            to="/admin/expenses"
            className="bg-surface-container-lowest rounded-lg p-gutter-md border border-outline-variant shadow-sm flex items-center justify-between hover:border-primary transition-colors"
          >
            <div className="flex items-center gap-gutter-md">
              <span className="w-11 h-11 rounded-md bg-error-container text-on-error-container flex items-center justify-center">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  account_balance_wallet
                </span>
              </span>
              <div>
                <span className="block font-body text-body-md text-on-surface-variant">
                  {t('tabExpenses')}
                </span>
                <span className="font-headline text-headline-md text-on-surface tabular-nums">
                  {loading ? '—' : formatInr(overview?.expenses?.monthAmountPaise ?? 0)}
                </span>
                <span className="block font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('farmerSupplyTodayBtn')}:{' '}
                  {formatInr(overview?.expenses?.todayAmountPaise ?? 0)}
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-on-surface-variant" aria-hidden="true">
              chevron_right
            </span>
          </Link>
        </section>

        {/* Monthly Profit & Cash Flow + Daily Milk Balance */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-title-lg text-on-surface">
                  {t('profitSummaryTitle')}
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">{monthLabel}</p>
              </div>
              <span
                className={`px-3 py-1 rounded-full font-label text-label-md tabular-nums ${
                  (overview?.profitSummary?.netProfitPaise ?? 0) >= 0
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-error-container text-on-error-container'
                }`}
              >
                {t('profitNetLabel')}:{' '}
                {loading ? '—' : formatInr(overview?.profitSummary?.netProfitPaise ?? 0)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="rounded-md bg-success-container/60 p-3">
                <span className="block font-label text-label-sm text-on-surface-variant">
                  {t('profitIncomeLabel')}
                </span>
                <span className="font-headline text-title-lg text-on-surface tabular-nums">
                  {loading ? '—' : formatInr(overview?.profitSummary?.totalIncomePaise ?? 0)}
                </span>
                <span className="block font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('profitCustomerPayments')}:{' '}
                  {formatInr(overview?.profitSummary?.customerPaymentsPaise ?? 0)}
                </span>
                <span className="block font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('profitShopSales')}: {formatInr(overview?.profitSummary?.shopSalesPaise ?? 0)}
                </span>
                <span className="block font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('profitProductSales')}:{' '}
                  {formatInr(overview?.profitSummary?.productSalesPaise ?? 0)}
                </span>
              </div>

              <div className="rounded-md bg-error-container/50 p-3">
                <span className="block font-label text-label-sm text-on-surface-variant">
                  {t('profitOutflowLabel')}
                </span>
                <span className="font-headline text-title-lg text-on-surface tabular-nums">
                  {loading ? '—' : formatInr(overview?.profitSummary?.totalOutflowPaise ?? 0)}
                </span>
                <span className="block font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('profitFarmerPayments')}:{' '}
                  {formatInr(overview?.profitSummary?.farmerPaymentsPaise ?? 0)}
                </span>
                <span className="block font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('profitWorkerPayments')}:{' '}
                  {formatInr(overview?.profitSummary?.workerPaymentsPaise ?? 0)}
                </span>
                <span className="block font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('profitBusinessExpenses')}:{' '}
                  {formatInr(overview?.profitSummary?.businessExpensesPaise ?? 0)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-xs pt-2 border-t border-outline-variant">
              <div className="rounded-md bg-surface-container px-3 py-2">
                <span className="block font-label text-label-sm text-on-surface-variant">
                  {t('profitCashInHand')}
                </span>
                <span className="font-label text-label-md text-on-surface tabular-nums">
                  {formatInr(overview?.profitSummary?.netCashPaise ?? 0)}
                </span>
              </div>
              <div className="rounded-md bg-surface-container px-3 py-2">
                <span className="block font-label text-label-sm text-on-surface-variant">
                  {t('profitNetUpi')}
                </span>
                <span className="font-label text-label-md text-on-surface tabular-nums">
                  {formatInr(overview?.profitSummary?.netUpiPaise ?? 0)}
                </span>
              </div>
              <div className="rounded-md bg-surface-container px-3 py-2 col-span-2 sm:col-span-1">
                <span className="block font-label text-label-sm text-on-surface-variant">
                  {t('profitHouseSeparate')}
                </span>
                <span className="font-label text-label-md text-on-surface tabular-nums">
                  {formatInr(overview?.profitSummary?.houseExpensesPaise ?? 0)}
                </span>
              </div>
            </div>

            <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
              {t('profitFarmerPayableNote')}:{' '}
              {formatInr(overview?.profitSummary?.farmerSupplyPayablePaise ?? 0)}
            </span>
          </article>

          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-title-lg text-on-surface">
                  {t('milkBalanceTitle')}
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  {overview?.todayIst ?? '—'}
                </p>
              </div>
              {(() => {
                const diff = overview?.dailyMilkBalance?.differenceMl ?? 0;
                return (
                  <span
                    className={`px-3 py-1 rounded-full font-label text-label-md tabular-nums ${
                      diff >= 0
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {diff >= 0 ? t('milkLeftoverLabel') : t('milkShortageLabel')}:{' '}
                    {formatLitres(Math.abs(diff))}
                  </span>
                );
              })()}
            </div>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="rounded-md bg-success-container/60 p-3 flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">
                  {t('milkInLabel')}
                </span>
                <span className="font-headline text-title-lg text-on-surface tabular-nums">
                  {loading ? '—' : formatLitres(overview?.dailyMilkBalance?.totalInMl ?? 0)}
                </span>
                <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('milkBuffaloProd')}:{' '}
                  {formatLitres(overview?.dailyMilkBalance?.buffaloProductionMl ?? 0)}
                </span>
                <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('milkFarmerSupply')}:{' '}
                  {formatLitres(overview?.dailyMilkBalance?.farmerSupplyMl ?? 0)}
                </span>
              </div>

              <div className="rounded-md bg-secondary-container/60 p-3 flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">
                  {t('milkOutLabel')}
                </span>
                <span className="font-headline text-title-lg text-on-surface tabular-nums">
                  {loading ? '—' : formatLitres(overview?.dailyMilkBalance?.totalOutMl ?? 0)}
                </span>
                <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('milkCustomerDel')}:{' '}
                  {formatLitres(overview?.dailyMilkBalance?.customerDeliveryMl ?? 0)}
                </span>
                <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('milkShopSales')}:{' '}
                  {formatLitres(overview?.dailyMilkBalance?.shopSalesMl ?? 0)}
                </span>
              </div>
            </div>
          </article>
        </section>

        {/* Needs Attention */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-headline text-title-lg text-on-surface">{t('needsAttentionTitle')}</h2>
            <div className="flex items-center gap-2">
              {(overview?.needsAttention.highBalanceCustomers.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setReminderQueueOpen(true)}
                  className="inline-flex items-center gap-1 min-h-[34px] px-3 rounded-full bg-primary text-on-primary font-label text-label-sm hover:opacity-95"
                >
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">chat</span>
                  <span>Send Queue</span>
                </button>
              )}
              <span className="px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm tabular-nums">
                {overview?.needsAttention.highBalanceCustomers.length ?? 0} {t('itemsSuffix')}
              </span>
            </div>
          </header>

          {(overview?.needsAttention.highBalanceCustomers.length ?? 0) === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant">
              {t('noOverdueBalances')}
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
                        {t('balanceDuePrefix')}: {formatInr(c.balancePaise)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-gutter-sm shrink-0">
                    {(() => {
                      const waUrl = buildWhatsAppUrl(
                        c.phone,
                        buildWhatsAppPaymentReminderMessage({
                          lang: 'en',
                          customerName: c.name,
                          customerCode: c.customerCode,
                          duePaise: c.balancePaise,
                          bill: c.latestBill
                            ? {
                                month: c.latestBill.month,
                                totalMl: c.latestBill.totalMl,
                                pricePaisePerLitre: c.latestBill.priceSnapshotPaise,
                                milkChargesPaise: c.latestBill.milkChargesPaise,
                                previousDuePaise: c.latestBill.previousDuePaise,
                                advanceAppliedPaise: c.latestBill.advanceAppliedPaise,
                                finalAmountPaise: c.latestBill.finalAmountPaise,
                                paidForMonthPaise: c.latestBill.paidForMonthPaise,
                                remainingForMonthPaise: c.latestBill.remainingForMonthPaise,
                              }
                            : null,
                        }),
                      );
                      if (!waUrl) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            if (c.latestBill) {
                              void downloadAuthorizedFile(
                                `/bills/${c.latestBill.billId}/pdf`,
                                `${c.name}-${c.latestBill.month}.pdf`,
                              ).catch((err) => {
                                showToast(
                                  err instanceof ApiError ? err.message : 'Could not download PDF',
                                  'error',
                                );
                              });
                            }
                            window.open(waUrl, '_blank', 'noopener,noreferrer');
                          }}
                          className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-full bg-success-container text-on-success-container font-label text-label-sm hover:opacity-90"
                        >
                          <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                            chat
                          </span>
                          <span>{t('whatsappReminderBtn')}</span>
                        </button>
                      );
                    })()}
                    <Link
                      to={`/admin/people/customers/${c.customerId}`}
                      className="font-label text-label-md text-primary hover:underline shrink-0"
                    >
                      {t('viewBtn')}
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>

        <DayBookCard />
        <ProfitTrendCard month={month} />
      </main>

      {reminderQueueOpen && (
        <ReminderQueueModal
          customers={overview?.needsAttention.highBalanceCustomers ?? []}
          onClose={() => setReminderQueueOpen(false)}
        />
      )}
    </AdminLayout>
  );
}
