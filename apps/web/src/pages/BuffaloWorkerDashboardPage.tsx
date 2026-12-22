import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  formatBusinessDate,
  formatInr,
  formatIstShortDate,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type BuffaloWorkerSummaryResponse,
  type MilkSession,
  type MinimalBuffaloDTO,
  getInitials,
  type PaymentMethod,
} from '@raithupaladairy/shared';
import NotificationBell from '../components/NotificationBell';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';

const QUICK_AMOUNTS_ML = [2000, 2500, 3000, 3500, 4000, 4500, 5000] as const;
const METHOD_LABEL_KEYS: Record<PaymentMethod, 'methodCash' | 'methodUpi' | 'methodBankTransfer' | 'methodOther'> = {
  cash: 'methodCash',
  upi: 'methodUpi',
  bank: 'methodBankTransfer',
  other: 'methodOther',
};

export default function BuffaloWorkerDashboardPage() {
  const { user, logout, updateLanguagePreference } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const navigate = useNavigate();

  const handleToggleLang = () => {
    const next = lang === 'en' ? 'te' : 'en';
    setLang(next);
    void updateLanguagePreference(next);
  };

  const [tab, setTab] = useState<'milking' | 'salary'>('milking');
  const [session, setSession] = useState<MilkSession>('morning');
  const [buffaloes, setBuffaloes] = useState<MinimalBuffaloDTO[]>([]);
  const [summary, setSummary] = useState<BuffaloWorkerSummaryResponse | null>(null);
  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const month = getIstMonth();

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [bufRes, sumRes] = await Promise.all([
        apiFetch<{ buffaloes: MinimalBuffaloDTO[] }>('/buffaloes?state=active'),
        apiFetch<BuffaloWorkerSummaryResponse>(
          `/buffalo-workers/${user.id}/summary?month=${encodeURIComponent(month)}`,
        ),
      ]);
      setBuffaloes(bufRes.buffaloes);
      setSummary(sumRes);
    } catch (err) {
      setToast({
        ok: false,
        text: err instanceof ApiError ? err.message : t('failedLoadShed'),
      });
    } finally {
      setLoading(false);
    }
  }, [user, month, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveProduction = async (b: MinimalBuffaloDTO) => {
    const qty = selectedQty[b.id] ?? 3000;
    setSavingId(b.id);
    setToast(null);
    try {
      await apiFetch(`/buffaloes/${b.id}/production`, {
        method: 'POST',
        body: JSON.stringify({ session, quantityMl: qty }),
      });
      setToast({
        ok: true,
        text: `${t('savedLabel')}: ${formatLitres(qty)} (${session === 'morning' ? t('morning') : t('evening')}) · ${b.name}`,
      });
      await load();
    } catch (err) {
      setToast({
        ok: false,
        text: err instanceof ApiError ? err.message : t('failedSaveProduction'),
      });
    } finally {
      setSavingId(null);
    }
  };

  const todayMorningTotal = buffaloes.reduce((s, b) => s + (b.todayMorningMl ?? 0), 0);
  const todayEveningTotal = buffaloes.reduce((s, b) => s + (b.todayEveningMl ?? 0), 0);
  const todayTotal = todayMorningTotal + todayEveningTotal;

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
              <span className="font-body text-label-sm text-on-surface-variant">{t('shedPortal')}</span>
            </div>
          </div>

          <nav className="flex flex-col gap-gutter-xs" aria-label="Buffalo worker navigation">
            <button
              type="button"
              onClick={() => setTab('milking')}
              className={
                tab === 'milking'
                  ? 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm text-left'
                  : 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md text-on-surface-variant hover:bg-surface-container font-label text-label-lg text-left'
              }
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                agriculture
              </span>
              <span>{t('recordMilking')}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('salary')}
              className={
                tab === 'salary'
                  ? 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm text-left'
                  : 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md text-on-surface-variant hover:bg-surface-container font-label text-label-lg text-left'
              }
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                payments
              </span>
              <span>{t('salaryAndPayments')}</span>
            </button>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
              className="flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md text-on-surface-variant hover:bg-surface-container font-label text-label-lg text-left"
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
            {tab === 'milking' ? t('recordMilking') : t('salaryAndPayments')}
          </h1>

          <div className="flex items-center gap-gutter-xs sm:gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={handleToggleLang}
              className="min-h-[40px] px-3 rounded-full bg-surface-container border border-outline-variant font-label text-label-sm text-on-surface hover:border-primary whitespace-nowrap"
            >
              {lang === 'en' ? 'తెలుగు' : 'EN'}
            </button>
            <NotificationBell compact />
            <span className="inline-flex items-center justify-center w-10 h-10 lg:w-11 lg:h-11 rounded-full bg-secondary text-on-secondary font-headline text-label-lg shadow-sm">
              {getInitials(user?.name ?? 'BW')}
            </span>
          </div>
        </header>

        <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
          {toast && (
            <div
              role={toast.ok ? 'status' : 'alert'}
              className={
                toast.ok
                  ? 'rounded-md bg-success-container text-on-success-container p-gutter-md font-body text-body-md'
                  : 'rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md'
              }
            >
              {toast.text}
            </div>
          )}

          {tab === 'milking' ? (
            <>
              <section className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
                <div className="bg-surface-container rounded-lg px-gutter-lg py-gutter-md">
                  <span className="font-label text-label-sm text-on-surface-variant">
                    {t('todaysShedTotal')} ({formatIstShortDate(new Date())})
                  </span>
                  <p className="font-headline text-headline-sm text-on-success-container tabular-nums">
                    {formatLitres(todayTotal)} · {buffaloes.length}{' '}
                    {buffaloes.length === 1 ? t('activeBuffaloSingular') : t('activeBuffaloesLabel')}
                  </p>
                </div>

                <div className="inline-flex items-center gap-gutter-xs p-1 rounded-md bg-surface-container border border-outline-variant self-start">
                  <button
                    type="button"
                    onClick={() => setSession('morning')}
                    className={
                      session === 'morning'
                        ? 'min-h-[44px] px-gutter-md py-2 rounded-sm bg-primary text-on-primary font-label text-label-md flex items-center gap-1.5 tabular-nums'
                        : 'min-h-[44px] px-gutter-md py-2 rounded-sm text-on-surface font-label text-label-md flex items-center gap-1.5 tabular-nums'
                    }
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      wb_sunny
                    </span>
                    <span>{t('morning')} ({formatLitres(todayMorningTotal)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSession('evening')}
                    className={
                      session === 'evening'
                        ? 'min-h-[44px] px-gutter-md py-2 rounded-sm bg-primary text-on-primary font-label text-label-md flex items-center gap-1.5 tabular-nums'
                        : 'min-h-[44px] px-gutter-md py-2 rounded-sm text-on-surface font-label text-label-md flex items-center gap-1.5 tabular-nums'
                    }
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      dark_mode
                    </span>
                    <span>{t('evening')} ({formatLitres(todayEveningTotal)})</span>
                  </button>
                </div>
              </section>

              {loading ? (
                <p className="font-body text-body-md text-on-surface-variant">
                  {t('loadingActiveBuffaloes')}
                </p>
              ) : buffaloes.length === 0 ? (
                <section className="bg-surface-container-lowest rounded-lg p-gutter-xl border border-outline-variant text-center">
                  <p className="font-body text-body-lg text-on-surface-variant">
                    {t('noActiveBuffaloes')}
                  </p>
                </section>
              ) : (
                <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-stretch">
                  {buffaloes.map((b) => {
                    const savedMl =
                      session === 'morning' ? b.todayMorningMl : b.todayEveningMl;
                    const chosenQty = selectedQty[b.id] ?? 3000;
                    const totalToday = (b.todayMorningMl ?? 0) + (b.todayEveningMl ?? 0);

                    if (savedMl !== null) {
                      return (
                        <article
                          key={b.id}
                          className="h-full bg-surface-container-low rounded-lg p-gutter-lg border border-outline-variant flex flex-col justify-between gap-gutter-md"
                        >
                          <div className="flex items-start justify-between gap-gutter-sm">
                            <div>
                              <h2 className="font-headline text-title-lg text-on-surface">
                                {b.name}
                              </h2>
                              <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                                {b.breed} · {t('morning')}: {formatLitres(b.todayMorningMl ?? 0)} · {t('evening')}:{' '}
                                {formatLitres(b.todayEveningMl ?? 0)}
                              </p>
                            </div>
                            <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                              {t('recordedBadge')}
                            </span>
                          </div>
                          <span className="font-headline text-headline-sm text-on-surface tabular-nums">
                            {formatLitres(totalToday)} {t('todayWord')}
                          </span>
                        </article>
                      );
                    }

                    return (
                      <article
                        key={b.id}
                        className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md"
                      >
                        <div className="flex items-start justify-between gap-gutter-sm">
                          <div>
                            <h2 className="font-headline text-title-lg text-on-surface">
                              {b.name}
                            </h2>
                            <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                              {b.breed} · {t('morning')}: {formatLitres(b.todayMorningMl ?? 0)}
                            </p>
                          </div>
                          <span className="px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm whitespace-nowrap">
                            {session === 'morning' ? t('morningDue') : t('eveningDue')}
                          </span>
                        </div>

                        <div className="grid grid-cols-4 gap-gutter-xs">
                          {QUICK_AMOUNTS_ML.slice(0, 4).map((ml) => (
                            <button
                              key={ml}
                              type="button"
                              onClick={() => setSelectedQty((prev) => ({ ...prev, [b.id]: ml }))}
                              className={
                                chosenQty === ml
                                  ? 'min-h-[48px] rounded-md bg-primary text-on-primary font-label text-label-md tabular-nums'
                                  : 'min-h-[48px] rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-md tabular-nums'
                              }
                            >
                              {formatLitres(ml)}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-3 gap-gutter-xs">
                          {QUICK_AMOUNTS_ML.slice(4).map((ml) => (
                            <button
                              key={ml}
                              type="button"
                              onClick={() => setSelectedQty((prev) => ({ ...prev, [b.id]: ml }))}
                              className={
                                chosenQty === ml
                                  ? 'min-h-[44px] rounded-md bg-primary text-on-primary font-label text-label-md tabular-nums'
                                  : 'min-h-[44px] rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-md tabular-nums'
                              }
                            >
                              {formatLitres(ml)}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          disabled={savingId === b.id}
                          onClick={() => void handleSaveProduction(b)}
                          className="w-full min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50"
                        >
                          {savingId === b.id
                            ? t('commonSaving')
                            : `${session === 'morning' ? t('saveMorningMilk') : t('saveEveningMilk')} (${formatLitres(chosenQty)})`}
                        </button>
                      </article>
                    );
                  })}
                </section>
              )}
            </>
          ) : (
            <>
              <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
                <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm">
                  <span className="font-label text-label-md text-on-surface-variant">
                    {t('monthlySalary')} ({formatMonthLabel(month)})
                  </span>
                  <p className="font-headline text-headline-lg text-on-surface tabular-nums mt-1">
                    {formatInr(summary?.monthlySalaryPaise ?? 0)}
                  </p>
                </article>
                <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm">
                  <span className="font-label text-label-md text-on-surface-variant">
                    {t('paidSoFar')}
                  </span>
                  <p className="font-headline text-headline-lg text-primary tabular-nums mt-1">
                    {formatInr(summary?.paidPaise ?? 0)}
                  </p>
                </article>
                <article className="h-full bg-surface-container rounded-lg p-gutter-lg">
                  <span className="font-label text-label-md text-on-surface-variant">
                    {t('remainingLabel')}
                  </span>
                  <p className="font-headline text-headline-lg text-on-success-container tabular-nums mt-1">
                    {formatInr(summary?.remainingPaise ?? 0)}
                  </p>
                </article>
              </section>

              <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
                <header className="px-gutter-lg py-gutter-md border-b border-outline-variant">
                  <h2 className="font-headline text-title-lg text-on-surface">
                    {t('paymentReceipts')} · {formatMonthLabel(month)}
                  </h2>
                </header>
                {(summary?.payments.length ?? 0) === 0 ? (
                  <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                    {t('noPaymentsThisMonth')}
                  </p>
                ) : (
                  <div className="divide-y divide-outline-variant">
                    {summary!.payments.map((p) => (
                      <div
                        key={p.id}
                        className="p-gutter-lg flex items-center justify-between gap-gutter-md"
                      >
                        <div>
                          <p className="font-headline text-title-md text-on-surface tabular-nums">
                            {formatBusinessDate(p.paidOn)} · {t(METHOD_LABEL_KEYS[p.method])}
                          </p>
                          {p.reference && (
                            <p className="font-body text-label-sm text-on-surface-variant">
                              {t('refShort')}: {p.reference}
                            </p>
                          )}
                        </div>
                        <span className="font-headline text-title-md text-on-success-container tabular-nums">
                          {formatInr(p.amountPaise)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface-container-lowest border-t border-outline-variant grid grid-cols-3"
        aria-label="Buffalo worker mobile navigation"
      >
        <button
          type="button"
          onClick={() => setTab('milking')}
          className={
            tab === 'milking'
              ? 'flex flex-col items-center justify-center py-2 text-primary font-label text-label-sm'
              : 'flex flex-col items-center justify-center py-2 text-on-surface-variant font-label text-label-sm'
          }
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            agriculture
          </span>
          <span>{t('tabMilking')}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('salary')}
          className={
            tab === 'salary'
              ? 'flex flex-col items-center justify-center py-2 text-primary font-label text-label-sm'
              : 'flex flex-col items-center justify-center py-2 text-on-surface-variant font-label text-label-sm'
          }
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            payments
          </span>
          <span>{t('tabSalary')}</span>
        </button>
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
