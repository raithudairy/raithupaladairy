import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatIstShortDate,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type FarmerPaymentsResponse,
  type FarmerSupplyResponse,
  getInitials,
  type PaymentMethod,
} from '@raithupaladairy/shared';
import NotificationBell from '../components/NotificationBell';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch, downloadAuthorizedFile } from '../lib/api';

type FarmerTab = 'overview' | 'supply' | 'payments';

const METHOD_LABEL_KEYS: Record<PaymentMethod, 'methodCash' | 'methodUpi' | 'methodBankTransfer' | 'methodOther'> = {
  cash: 'methodCash',
  upi: 'methodUpi',
  bank: 'methodBankTransfer',
  other: 'methodOther',
};

export default function FarmerDashboardPage() {
  const { user, logout, updateLanguagePreference } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const navigate = useNavigate();

  const handleToggleLang = () => {
    const next = lang === 'en' ? 'te' : 'en';
    setLang(next);
    void updateLanguagePreference(next);
  };

  const [tab, setTab] = useState<FarmerTab>('overview');
  const [month, setMonth] = useState(getIstMonth());
  const [supplyData, setSupplyData] = useState<FarmerSupplyResponse | null>(null);
  const [paymentsData, setPaymentsData] = useState<FarmerPaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [sup, pay] = await Promise.all([
        apiFetch<FarmerSupplyResponse>(
          `/farmers/${user.id}/supply?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<FarmerPaymentsResponse>(`/farmers/${user.id}/payments`),
      ]);
      setSupplyData(sup);
      setPaymentsData(pay);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('failedLoadFarmer'));
    } finally {
      setLoading(false);
    }
  }, [user, month, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const monthSummary = paymentsData?.monthSummaries.find((m) => m.month === month);
  const earnedThisMonth = supplyData?.earnedPaise ?? 0;
  const paidThisMonth = monthSummary?.paidPaise ?? 0;
  const remainingThisMonth = earnedThisMonth - paidThisMonth;
  const availableMonths = supplyData?.availableMonths ?? [getIstMonth()];
  const todayEntry = supplyData?.entries[0] ?? null;

  const navItems: { id: FarmerTab; label: string; icon: string }[] = [
    { id: 'overview', label: t('tabOverview'), icon: 'home' },
    { id: 'supply', label: t('tabSupply'), icon: 'agriculture' },
    { id: 'payments', label: t('tabPayments'), icon: 'payments' },
  ];

  return (
    <div className="bg-background text-on-background font-body min-h-screen flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-surface-container-lowest border-r border-outline-variant min-h-screen p-gutter-md justify-between">
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm px-gutter-sm pt-gutter-xs">
            <span className="w-10 h-10 rounded-md bg-primary text-on-primary flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                water_drop
              </span>
            </span>
            <div className="flex flex-col">
              <span className="font-headline text-title-md text-on-surface">{t('brand')}</span>
              <span className="font-body text-label-sm text-on-surface-variant">{t('farmerPortal')}</span>
            </div>
          </div>

          <nav className="flex flex-col gap-gutter-xs" aria-label="Farmer navigation">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={
                  tab === item.id
                    ? 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm text-left'
                    : 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md text-on-surface-variant hover:bg-surface-container font-label text-label-lg text-left transition-colors duration-state-change'
                }
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
              className="flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md text-on-surface-variant hover:bg-surface-container font-label text-label-lg text-left transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                logout
              </span>
              <span>{t('signOut')}</span>
            </button>
          </nav>
        </div>

        <div className="p-gutter-sm rounded-md bg-surface-container text-on-surface flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">{t('todayIstLabel')}</span>
          <span className="font-label text-label-md text-on-surface tabular-nums">
            {formatIstShortDate(new Date())}
          </span>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 lg:pb-0">
        <header className="sticky top-0 z-20 bg-surface border-b border-outline-variant px-gutter-md lg:px-gutter-xl h-16 lg:h-20 flex items-center justify-between gap-gutter-sm">
          <h1 className="font-headline text-title-lg lg:text-headline-md text-on-surface truncate">
            {t('myMilkSupply')}
          </h1>

          <div className="flex items-center gap-gutter-xs sm:gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={handleToggleLang}
              className="min-h-[40px] px-3 rounded-full bg-surface-container border border-outline-variant font-label text-label-sm text-on-surface hover:border-primary whitespace-nowrap"
            >
              {lang === 'en' ? 'తెలుగు' : 'EN'}
            </button>
            <select
              aria-label={t('selectMonthLabel')}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="min-h-[40px] px-3 rounded-full bg-surface-container border border-outline-variant font-label text-label-sm text-on-surface tabular-nums"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
            <NotificationBell compact />
            <span className="inline-flex items-center justify-center w-10 h-10 lg:w-11 lg:h-11 rounded-full bg-secondary text-on-secondary font-headline text-label-lg shadow-sm">
              {getInitials(user?.name ?? 'FM')}
            </span>
          </div>
        </header>

        <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
          {error && (
            <div
              role="alert"
              className="rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md"
            >
              {error}
            </div>
          )}

          {/* Summary Cards (always shown on Overview and above tab views) */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
            <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface-variant">
                {t('suppliedLabel')} ({formatMonthLabel(month)})
              </span>
              <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                {loading ? '—' : formatLitres(supplyData?.totalMl ?? 0)}
              </span>
              <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                {todayEntry
                  ? `${t('latestLabel')}: ${formatLitres(todayEntry.quantityMl)} · ${todayEntry.lactometer} CLR · ${todayEntry.thermometer}°C`
                  : t('noSupplyEntriesMonth')}
              </span>
            </article>

            <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface-variant">
                {t('totalEarnedLabel')} ({formatMonthLabel(month)})
              </span>
              <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                {loading ? '—' : formatInr(earnedThisMonth)}
              </span>
              <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                {formatInr(paidThisMonth)} {t('receivedLabel')} · {formatInr(Math.max(0, remainingThisMonth))}{' '}
                {t('pendingLabel')}
              </span>
            </article>

            <article className="h-full bg-surface-container rounded-lg p-gutter-lg flex flex-col justify-between gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface-variant">
                {t('balanceToReceive')} ({formatMonthLabel(month)})
              </span>
              <div className="flex items-baseline justify-between gap-gutter-sm">
                <span className="font-headline text-headline-lg text-on-success-container tabular-nums">
                  {loading ? '—' : formatInr(Math.max(0, remainingThisMonth))}
                </span>
                <span
                  className={
                    remainingThisMonth <= 0 && earnedThisMonth > 0
                      ? 'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm whitespace-nowrap'
                      : paidThisMonth > 0
                        ? 'px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm whitespace-nowrap'
                        : 'px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm whitespace-nowrap'
                  }
                >
                  {earnedThisMonth === 0
                    ? t('noSupplyStatus')
                    : remainingThisMonth <= 0
                      ? t('statusPaid')
                      : paidThisMonth > 0
                        ? t('statusPartiallyPaid')
                        : t('statusUnpaid')}
                </span>
              </div>
              <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                {user?.name} · {user ? formatIndianPhone(user.phone) : ''}
              </span>
              {user && (
                <button
                  type="button"
                  onClick={() => {
                    void downloadAuthorizedFile(
                      `/farmers/${user.id}/slip/pdf?month=${encodeURIComponent(month)}`,
                      `${user.name}-Slip-${month}.pdf`,
                    ).catch(() => undefined);
                  }}
                  className="mt-2 self-start inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-sm hover:border-primary"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    download
                  </span>
                  <span>Download Statement PDF</span>
                </button>
              )}
            </article>
          </section>

          {/* Overview shows both recent supply & payments side-by-side */}
          {(tab === 'overview' || tab === 'supply') && (
            <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
              <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between gap-gutter-sm">
                <h2 className="font-headline text-title-lg text-on-surface">
                  {t('milkSupplyReadings')} · {formatMonthLabel(month)}
                </h2>
                <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                  {supplyData?.entries.length ?? 0} {t('entriesCountLabel')}
                </span>
              </header>

              {loading ? (
                <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                  {t('loadingSupplyEntries')}
                </p>
              ) : (supplyData?.entries.length ?? 0) === 0 ? (
                <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                  {t('noSupplyEntriesFor')} {formatMonthLabel(month, true)}.
                </p>
              ) : (
                <div className="divide-y divide-outline-variant">
                  {supplyData!.entries.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
                    >
                      <div className="flex items-center gap-gutter-sm">
                        <span
                          className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${
                            entry.session === 'morning'
                              ? 'bg-accent-container text-on-accent-container'
                              : 'bg-surface-container text-on-surface'
                          }`}
                        >
                          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                            {entry.session === 'morning' ? 'wb_sunny' : 'dark_mode'}
                          </span>
                        </span>
                        <div>
                          <p className="font-headline text-title-md text-on-surface tabular-nums">
                            {formatBusinessDate(entry.date)} ·{' '}
                            {entry.session === 'morning' ? t('morning') : t('evening')}
                          </p>
                          <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                            {t('tempLabel')} {entry.thermometer}°C · {t('lactometerLabel')} {entry.lactometer} CLR · {t('rateLabel')}{' '}
                            {formatInr(entry.pricePaisePerLitre)} {t('ratePerLitre')}
                          </p>
                        </div>
                      </div>
                      <span className="font-headline text-title-md text-on-surface tabular-nums whitespace-nowrap">
                        {formatLitres(entry.quantityMl)} · {formatInr(entry.amountPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {(tab === 'overview' || tab === 'payments') && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-lg items-start">
              {/* All Previous Months Summary */}
              <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
                <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between gap-gutter-sm">
                  <h2 className="font-headline text-title-lg text-on-surface">{t('monthlySummary')}</h2>
                  <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                    {t('allMonthsLabel')}
                  </span>
                </header>
                {loading ? (
                  <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                    {t('loadingSummary')}
                  </p>
                ) : (paymentsData?.monthSummaries.length ?? 0) === 0 ? (
                  <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                    {t('noMonthlyHistory')}
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-surface-container text-on-surface">
                        <tr>
                          <th className="px-gutter-md py-3 font-label text-label-sm">{t('monthLabel')}</th>
                          <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                            {t('litresLabel')}
                          </th>
                          <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                            {t('earnedLabel')}
                          </th>
                          <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                            {t('paidLabel')}
                          </th>
                          <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                            {t('remainingLabel')}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant">
                        {paymentsData!.monthSummaries.map((m) => (
                          <tr key={m.month}>
                            <td className="px-gutter-md py-3">
                              <button
                                type="button"
                                onClick={() => setMonth(m.month)}
                                className="font-label text-label-md text-primary hover:underline tabular-nums"
                              >
                                {formatMonthLabel(m.month)}
                              </button>
                            </td>
                            <td className="px-gutter-md py-3 font-body text-body-md text-on-surface tabular-nums">
                              {formatLitres(m.totalMl)}
                            </td>
                            <td className="px-gutter-md py-3 font-body text-body-md text-on-surface tabular-nums">
                              {formatInr(m.earnedPaise)}
                            </td>
                            <td className="px-gutter-md py-3 font-body text-body-md text-primary tabular-nums">
                              {formatInr(m.paidPaise)}
                            </td>
                            <td className="px-gutter-md py-3 font-label text-label-md text-on-surface tabular-nums">
                              {formatInr(Math.max(0, m.remainingPaise))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Payments Received */}
              <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
                <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between">
                  <h2 className="font-headline text-title-lg text-on-surface">{t('paymentReceipts')}</h2>
                  <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                    {t('totalLabel')} {formatInr(paymentsData?.totals.paidPaise ?? 0)}
                  </span>
                </header>
                {loading ? (
                  <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                    {t('loadingPayments')}
                  </p>
                ) : (paymentsData?.payments.length ?? 0) === 0 ? (
                  <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                    {t('noPaymentsRecordedYet')}
                  </p>
                ) : (
                  <div className="divide-y divide-outline-variant">
                    {paymentsData!.payments.map((p) => (
                      <div
                        key={p.id}
                        className="p-gutter-lg flex items-center justify-between gap-gutter-md"
                      >
                        <div>
                          <p className="font-headline text-title-md text-on-surface tabular-nums">
                            {formatBusinessDate(p.paidOn)} · {t(METHOD_LABEL_KEYS[p.method])}
                          </p>
                          <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                            {t('forLabel')} {formatMonthLabel(p.month)}
                            {p.reference ? ` · ${p.reference}` : ''}
                          </p>
                        </div>
                        <span className="font-headline text-title-md text-on-success-container tabular-nums">
                          {formatInr(p.amountPaise)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface-container-lowest border-t border-outline-variant grid grid-cols-4"
        aria-label="Farmer mobile navigation"
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={
              tab === item.id
                ? 'flex flex-col items-center justify-center py-2 text-primary font-label text-label-sm'
                : 'flex flex-col items-center justify-center py-2 text-on-surface-variant font-label text-label-sm'
            }
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              {item.icon}
            </span>
            <span>{item.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
          className="flex flex-col items-center justify-center py-2 text-on-surface-variant font-label text-label-sm"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            logout
          </span>
          <span>{t('signOut')}</span>
        </button>
      </nav>
    </div>
  );
}
