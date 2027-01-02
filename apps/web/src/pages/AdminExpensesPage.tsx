import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  formatBusinessDate,
  formatInr,
  formatIstTime,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  rupeesToPaise,
  type ExpenseCategory,
  type ExpenseDTO,
  type ExpensePaymentMethod,
  type ExpensesResponse,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import ExpenseTemplatesCard from '../components/ExpenseTemplatesCard';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiFetch } from '../lib/api';

const PLACE_META: Record<
  ExpenseCategory,
  {
    icon: string;
    labelKey: 'expenseHouse' | 'expenseFarm' | 'expenseField' | 'expenseShop';
    badgeBg: string;
  }
> = {
  house: {
    icon: 'home',
    labelKey: 'expenseHouse',
    badgeBg: 'bg-primary-container text-on-primary-container',
  },
  farm: {
    icon: 'agriculture',
    labelKey: 'expenseFarm',
    badgeBg: 'bg-success-container text-on-success-container',
  },
  field: {
    icon: 'grass',
    labelKey: 'expenseField',
    badgeBg: 'bg-warning-container text-on-warning-container',
  },
  shop: {
    icon: 'storefront',
    labelKey: 'expenseShop',
    badgeBg: 'bg-secondary-container text-on-secondary-container',
  },
};

export default function AdminExpensesPage() {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const placeParam = searchParams.get('place');
  const activePlace: ExpenseCategory | null = EXPENSE_CATEGORIES.includes(
    placeParam as ExpenseCategory,
  )
    ? (placeParam as ExpenseCategory)
    : null;

  const [month, setMonth] = useState(getIstMonth());
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<ExpensesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseDTO | null>(null);
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('house');
  const [title, setTitle] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getIstDate());
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('cash');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<ExpenseDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ month, limit: '50' });
      if (activePlace) params.set('category', activePlace);
      const res = await apiFetch<ExpensesResponse>(`/admin/expenses?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  }, [month, activePlace]);

  useEffect(() => {
    void load();
  }, [load]);

  const openPlace = (place: ExpenseCategory) => {
    const next = new URLSearchParams();
    next.set('place', place);
    setSearchParams(next, { replace: false });
  };

  const backToPlaces = () => {
    setSearchParams({}, { replace: false });
  };

  const openAddModal = (category: ExpenseCategory) => {
    setEditing(null);
    setFormCategory(category);
    setTitle('');
    setAmountRupees('');
    setDescription('');
    setDate(data?.todayIst ?? getIstDate());
    setPaymentMethod('cash');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (expense: ExpenseDTO) => {
    setEditing(expense);
    setFormCategory(expense.category);
    setTitle(expense.title);
    setAmountRupees(String(expense.amountPaise / 100));
    setDescription(expense.description ?? '');
    setDate(expense.date);
    setPaymentMethod(expense.paymentMethod);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Title is required.');
      return;
    }
    const amtNum = Number(amountRupees);
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      setFormError('Enter a valid amount greater than zero.');
      return;
    }
    const amountPaise = rupeesToPaise(amtNum);

    setSaving(true);
    try {
      const payload = {
        category: formCategory,
        title: trimmedTitle,
        amountPaise,
        description: description.trim() ? description.trim() : null,
        date,
        paymentMethod,
      };
      if (editing) {
        await apiFetch<ExpenseDTO>(`/admin/expenses/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast(t('expenseUpdatedMsg'));
      } else {
        await apiFetch<ExpenseDTO>('/admin/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(t('expenseAddedMsg'));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/admin/expenses/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      showToast(t('expenseDeletedMsg'));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete expense.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const getBucket = (cat: ExpenseCategory) =>
    data?.byCategory.find((b) => b.category === cat) ?? {
      category: cat,
      monthAmountPaise: 0,
      monthCashPaise: 0,
      monthUpiPaise: 0,
      monthCount: 0,
      todayAmountPaise: 0,
      todayCount: 0,
    };

  const activeBucket = activePlace ? getBucket(activePlace) : null;
  const monthLabel = formatMonthLabel(month);

  return (
    <AdminLayout
      title={activePlace ? t(PLACE_META[activePlace].labelKey) : t('tabExpenses')}
      month={month}
      onMonthChange={setMonth}
    >
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-md lg:py-gutter-lg flex flex-col gap-gutter-md lg:gap-gutter-lg">
        {error && (
          <div
            role="alert"
            className="rounded-md bg-error-container text-on-error-container p-gutter-md flex items-center justify-between gap-gutter-sm"
          >
            <span className="font-body text-body-md">{error}</span>
            <button type="button" onClick={() => void load()} className="font-label text-label-md underline">
              {t('commonRetry')}
            </button>
          </div>
        )}

        {/* MAIN VIEW: 4 Place Cards + Overview below */}
        {!activePlace ? (
          <>
            <p className="font-body text-body-md text-on-surface-variant">
              {t('expenseAllPlacesHint')}
            </p>

            {/* 4 Place Cards: House, Farm, Field, Shop */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
              {EXPENSE_CATEGORIES.map((cat) => {
                const meta = PLACE_META[cat];
                const bucket = getBucket(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => openPlace(cat)}
                    className="text-left bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm hover:border-primary transition-colors flex flex-col gap-gutter-sm"
                  >
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span
                        className={`w-12 h-12 rounded-md flex items-center justify-center ${meta.badgeBg}`}
                      >
                        <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                          {meta.icon}
                        </span>
                      </span>
                      <span className="material-symbols-outlined text-on-surface-variant" aria-hidden="true">
                        chevron_right
                      </span>
                    </div>
                    <div>
                      <span className="block font-headline text-title-lg text-on-surface">
                        {t(meta.labelKey)}
                      </span>
                      <span className="block font-headline text-headline-sm text-primary tabular-nums">
                        {loading ? '—' : formatInr(bucket.monthAmountPaise)}
                      </span>
                      <span className="block font-body text-label-sm text-on-surface-variant tabular-nums">
                        {bucket.monthCount} {t('expenseEntriesSuffix')} · {t('farmerSupplyTodayBtn')}:{' '}
                        {formatInr(bucket.todayAmountPaise)}
                      </span>
                      {(() => {
                        const totalM = data?.monthTotalPaise ?? 0;
                        const pct = totalM > 0 ? Math.round((bucket.monthAmountPaise / totalM) * 100) : 0;
                        return (
                          <div className="mt-2 flex flex-col gap-1">
                            <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
                              <div
                                className="h-full rounded-full bg-primary transition-all duration-300"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="font-label text-[11px] text-on-surface-variant tabular-nums">
                              {pct}% of month
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                  </button>
                );
              })}
            </section>

            {/* Overview of all 4 places below the cards */}
            <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-headline text-title-lg text-on-surface">
                    {t('expenseOverviewTitle')}
                  </h2>
                  <p className="font-body text-body-md text-on-surface-variant">
                    {monthLabel}
                  </p>
                </div>
                <div className="flex flex-wrap gap-gutter-sm">
                  <div className="rounded-md bg-surface-container px-4 py-2">
                    <span className="block font-label text-label-sm text-on-surface-variant">
                      {t('expenseTodayTotal')}
                    </span>
                    <span className="font-headline text-title-lg text-on-surface tabular-nums">
                      {loading ? '—' : formatInr(data?.todayTotalPaise ?? 0)}
                    </span>
                  </div>
                  <div className="rounded-md bg-primary-container px-4 py-2">
                    <span className="block font-label text-label-sm text-on-primary-container">
                      {t('expenseMonthTotal')}
                    </span>
                    <span className="font-headline text-title-lg text-on-primary-container tabular-nums">
                      {loading ? '—' : formatInr(data?.monthTotalPaise ?? 0)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <div className="rounded-md bg-success-container px-4 py-2.5 flex items-center justify-between">
                  <span className="font-label text-label-md text-on-success-container">
                    {t('shopCashLabel')}
                  </span>
                  <span className="font-label text-label-lg text-on-success-container tabular-nums">
                    {formatInr(data?.monthCashPaise ?? 0)}
                  </span>
                </div>
                <div className="rounded-md bg-secondary-container px-4 py-2.5 flex items-center justify-between">
                  <span className="font-label text-label-md text-on-secondary-container">
                    {t('shopUpiLabel')}
                  </span>
                  <span className="font-label text-label-lg text-on-secondary-container tabular-nums">
                    {formatInr(data?.monthUpiPaise ?? 0)}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-outline-variant border-t border-outline-variant">
                {EXPENSE_CATEGORIES.map((cat) => {
                  const meta = PLACE_META[cat];
                  const bucket = getBucket(cat);
                  return (
                    <div
                      key={cat}
                      className="py-3 flex items-center justify-between gap-gutter-sm"
                    >
                      <div className="flex items-center gap-gutter-sm">
                        <span className={`w-9 h-9 rounded-md flex items-center justify-center ${meta.badgeBg}`}>
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            {meta.icon}
                          </span>
                        </span>
                        <div>
                          <span className="block font-label text-label-lg text-on-surface">
                            {t(meta.labelKey)}
                          </span>
                          <span className="block font-body text-label-sm text-on-surface-variant tabular-nums">
                            {bucket.monthCount} {t('expenseEntriesSuffix')} · {t('shopCashLabel')}{' '}
                            {formatInr(bucket.monthCashPaise)} · {t('shopUpiLabel')}{' '}
                            {formatInr(bucket.monthUpiPaise)}
                          </span>
                        </div>
                      </div>
                      <span className="font-label text-label-lg text-on-surface tabular-nums">
                        {formatInr(bucket.monthAmountPaise)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          /* PLACE DETAIL VIEW: Back + Add Expense + Place Summary + Recent Expenses */
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
              <button
                type="button"
                onClick={backToPlaces}
                className="inline-flex items-center gap-1.5 self-start min-h-[42px] px-4 rounded-full bg-surface-container-lowest border border-outline-variant font-label text-label-md text-on-surface hover:border-primary"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_back
                </span>
                <span>{t('expenseBackToPlaces')}</span>
              </button>

              <button
                type="button"
                onClick={() => openAddModal(activePlace)}
                className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  add
                </span>
                <span>{t('expenseAddBtn')}</span>
              </button>
            </div>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface-variant">
                  {t('expenseTodayTotal')} ({data ? formatBusinessDate(data.todayIst) : '—'})
                </span>
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {formatInr(activeBucket?.todayAmountPaise ?? 0)}
                </span>
                <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {activeBucket?.todayCount ?? 0} {t('expenseEntriesSuffix')}
                </span>
              </article>

              <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface-variant">
                  {t('expenseMonthTotal')} ({monthLabel})
                </span>
                <span className="font-headline text-headline-lg text-primary tabular-nums">
                  {formatInr(activeBucket?.monthAmountPaise ?? 0)}
                </span>
                <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {t('shopCashLabel')}: {formatInr(activeBucket?.monthCashPaise ?? 0)} ·{' '}
                  {t('shopUpiLabel')}: {formatInr(activeBucket?.monthUpiPaise ?? 0)}
                </span>
              </article>
            </section>

            {/* Recent expenses list */}
            <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
              <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline text-title-md text-on-surface">
                  {t('expenseRecentTitle')}
                </h2>
                <div className="flex items-center gap-2">
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search title or note..."
                    className="min-h-[36px] w-48 sm:w-56 px-3 rounded-md border border-outline-variant bg-surface-container-low text-body-md text-on-surface focus:border-primary focus:outline-none"
                  />
                  <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                    {data?.total ?? 0} {t('expenseEntriesSuffix')}
                  </span>
                </div>
              </header>

              {loading ? (
                <div className="p-gutter-lg flex flex-col gap-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-14 rounded-md bg-surface-container animate-pulse" />
                  ))}
                </div>
              ) : !data || data.items.length === 0 ? (
                <div className="p-gutter-xl text-center font-body text-body-md text-on-surface-variant">
                  {t('expenseNoEntries')}
                </div>
              ) : (
                <ul className="divide-y divide-outline-variant">
                  {data.items
                    .filter((exp) => {
                      const q = searchQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        exp.title.toLowerCase().includes(q) ||
                        (exp.description ?? '').toLowerCase().includes(q)
                      );
                    })
                    .map((exp) => (
                    <li
                      key={exp.id}
                      className="px-gutter-md lg:px-gutter-lg py-gutter-md flex items-start justify-between gap-gutter-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="font-label text-label-lg text-on-surface">
                            {exp.title}
                          </span>
                          <span className="font-label text-label-lg text-primary tabular-nums">
                            {formatInr(exp.amountPaise)}
                          </span>
                          <span
                            className={
                              exp.paymentMethod === 'cash'
                                ? 'px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
                                : 'px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm'
                            }
                          >
                            {exp.paymentMethod === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}
                          </span>
                        </div>
                        {exp.description ? (
                          <p className="font-body text-body-md text-on-surface-variant mt-0.5">
                            {exp.description}
                          </p>
                        ) : null}
                        <p className="font-body text-label-sm text-on-surface-variant tabular-nums mt-0.5">
                          {formatBusinessDate(exp.date)} · {formatIstTime(exp.createdAt)}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(exp)}
                          aria-label={t('editBtn')}
                          className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            edit
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(exp)}
                          aria-label={t('deleteBtn')}
                          className="w-10 h-10 rounded-full flex items-center justify-center text-error hover:bg-error-container/50"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            delete
                          </span>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        {/* Add / Edit Expense Modal */}
        {modalOpen && (
          <div
            className="fixed inset-0 z-50 bg-scrim/50 flex items-center justify-center p-gutter-md"
            role="dialog"
            aria-modal="true"
          >
            <form
              onSubmit={handleSubmit}
              className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-headline text-title-lg text-on-surface">
                  {editing ? t('expenseEditTitle') : t('expenseAddBtn')} ·{' '}
                  {t(PLACE_META[formCategory].labelKey)}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">close</span>
                </button>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-md bg-error-container text-on-error-container p-3 font-body text-body-md"
                >
                  {formError}
                </div>
              )}

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface">
                  {t('expenseDateLabel')}
                </span>
                <input
                  type="date"
                  required
                  max={data?.todayIst ?? getIstDate()}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="min-h-[44px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface focus:border-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface">
                  {t('expenseTitleLabel')}
                </span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('expenseTitlePlaceholder')}
                  className="min-h-[44px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface">
                  {t('expenseAmountLabel')}
                </span>
                <input
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  placeholder="0"
                  className="min-h-[44px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface">
                  {t('expenseDescriptionLabel')}
                </span>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('expenseDescriptionPlaceholder')}
                  className="px-3 py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-on-surface">
                  {t('shopPaymentMethodLabel')}
                </span>
                <div className="grid grid-cols-2 gap-gutter-sm">
                  {EXPENSE_PAYMENT_METHODS.map((m) => {
                    const selected = paymentMethod === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPaymentMethod(m)}
                        className={
                          selected
                            ? 'min-h-[46px] px-4 rounded-md bg-primary text-on-primary font-label text-label-md flex items-center justify-center gap-2'
                            : 'min-h-[46px] px-4 rounded-md bg-surface-container border border-outline-variant text-on-surface font-label text-label-md flex items-center justify-center gap-2 hover:border-primary'
                        }
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          {m === 'cash' ? 'payments' : 'qr_code_2'}
                        </span>
                        <span>{m === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-md bg-surface-container border border-outline-variant text-on-surface font-label text-label-md"
                >
                  {t('commonCancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-6 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm disabled:opacity-50"
                >
                  {saving ? t('commonSaving') : t('commonSubmit')}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Delete confirmation modal */}
        {deleteTarget && (
          <div
            className="fixed inset-0 z-50 bg-scrim/50 flex items-center justify-center p-gutter-md"
            role="dialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm bg-surface-container-lowest rounded-xl border border-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md">
              <h3 className="font-headline text-title-lg text-on-surface">
                {t('expenseDeleteTitle')}
              </h3>
              <p className="font-body text-body-md text-on-surface-variant">
                {deleteTarget.title} · {formatInr(deleteTarget.amountPaise)} —{' '}
                {t('expenseDeleteMsg')}
              </p>
              <div className="flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="min-h-[44px] px-4 rounded-md bg-surface-container border border-outline-variant font-label text-label-md text-on-surface"
                >
                  {t('commonCancel')}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="min-h-[44px] px-4 rounded-md bg-error text-on-error font-label text-label-md disabled:opacity-50"
                >
                  {deleting ? t('deletingBtn') : t('deleteBtn')}
                </button>
              </div>
            </div>
          </div>
        )}
        <ExpenseTemplatesCard onExpenseLogged={() => void load()} />
      </main>
    </AdminLayout>
  );
}
