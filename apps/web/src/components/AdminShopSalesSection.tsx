import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  MILK_SESSIONS,
  SHOP_PAYMENT_METHODS,
  computeMilkAmountPaise,
  formatBusinessDate,
  formatInr,
  formatIstTime,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  type MilkSession,
  type ShopPaymentMethod,
  type ShopSaleDTO,
  type ShopSalesResponse,
} from '@raithupaladairy/shared';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';
import ShopMonthCalendar from './ShopMonthCalendar';

const QTY_CHIPS = [
  { label: '+ ¼ L', ml: 250 },
  { label: '+ ½ L', ml: 500 },
  { label: '+ ¾ L', ml: 750 },
  { label: '+ 1 L', ml: 1000 },
  { label: '+ 2 L', ml: 2000 },
] as const;

function getDefaultSession(): MilkSession {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  return hour % 24 >= 12 ? 'evening' : 'morning';
}

interface AdminShopSalesSectionProps {
  month: string;
  onToast: (message: string) => void;
}

export default function AdminShopSalesSection({ month, onToast }: AdminShopSalesSectionProps) {
  const { t } = useLanguage();
  const [data, setData] = useState<ShopSalesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Add / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ShopSaleDTO | null>(null);
  const [quantityMl, setQuantityMl] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<ShopPaymentMethod>('cash');
  const [saleDate, setSaleDate] = useState(getIstDate());
  const [saleSession, setSaleSession] = useState<MilkSession>(getDefaultSession());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<ShopSaleDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Calendar day-detail view
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayItems, setDayItems] = useState<ShopSaleDTO[]>([]);
  const [dayLoading, setDayLoading] = useState(false);

  const loadDay = useCallback(async (dateStr: string) => {
    setDayLoading(true);
    try {
      const res = await apiFetch<ShopSalesResponse>(
        `/admin/shop-sales?month=${encodeURIComponent(dateStr.slice(0, 7))}&date=${encodeURIComponent(dateStr)}&limit=100`,
      );
      setDayItems(res.items);
    } catch {
      setDayItems([]);
    } finally {
      setDayLoading(false);
    }
  }, []);

  useEffect(() => {
    setSelectedDate(null);
  }, [month]);

  useEffect(() => {
    if (selectedDate) void loadDay(selectedDate);
  }, [selectedDate, loadDay]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<ShopSalesResponse>(
        `/admin/shop-sales?month=${encodeURIComponent(month)}&limit=50`,
      );
      setData(res);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Failed to load shop sales');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAdd = (defaultDate?: string) => {
    setEditing(null);
    setQuantityMl(0);
    setPaymentMethod('cash');
    setSaleDate(defaultDate ?? selectedDate ?? data?.todayIst ?? getIstDate());
    setSaleSession(getDefaultSession());
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (sale: ShopSaleDTO) => {
    setEditing(sale);
    setQuantityMl(sale.quantityMl);
    setPaymentMethod(sale.paymentMethod);
    setSaleDate(sale.date);
    setSaleSession(sale.session);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (quantityMl <= 0) {
      setFormError(t('buildQtyGtZero'));
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await apiFetch<ShopSaleDTO>(`/admin/shop-sales/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            date: saleDate,
            session: saleSession,
            quantityMl,
            paymentMethod,
          }),
        });
        onToast(t('shopSaleUpdatedMsg'));
      } else {
        await apiFetch<ShopSaleDTO>('/admin/shop-sales', {
          method: 'POST',
          body: JSON.stringify({
            date: saleDate,
            session: saleSession,
            quantityMl,
            paymentMethod,
          }),
        });
        onToast(t('shopSaleAddedMsg'));
      }
      setModalOpen(false);
      await load();
      if (selectedDate) await loadDay(selectedDate);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save shop sale.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/admin/shop-sales/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      onToast(t('shopSaleDeletedMsg'));
      await load();
      if (selectedDate) await loadDay(selectedDate);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Could not delete shop sale.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const activePrice = editing?.pricePaisePerLitre ?? data?.pricePaisePerLitre ?? null;
  const previewAmount =
    activePrice !== null && quantityMl > 0
      ? computeMilkAmountPaise(quantityMl, activePrice)
      : 0;

  const dayByDate = new Map((data?.byDay ?? []).map((d) => [d.date, d]));
  const selectedDayMeta = selectedDate ? dayByDate.get(selectedDate) : null;
  const selectedDayTotalMl = dayItems.reduce((s, x) => s + x.quantityMl, 0);
  const selectedDayCashPaise = dayItems.filter((x) => x.paymentMethod === 'cash').reduce((s, x) => s + x.amountPaise, 0);
  const selectedDayUpiPaise = dayItems.filter((x) => x.paymentMethod === 'upi').reduce((s, x) => s + x.amountPaise, 0);

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {selectedDate ? (
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest font-label text-label-md text-on-surface hover:border-primary"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
                <span>Back</span>
              </button>
              <div>
                <h2 className="font-headline text-title-lg text-on-surface">
                  Milk Sales · {formatBusinessDate(selectedDate)}
                </h2>
                <p className="font-body text-label-sm text-on-surface-variant">
                  {dayItems.length} {dayItems.length === 1 ? 'entry' : 'entries'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openAdd(selectedDate)}
              disabled={data?.pricePaisePerLitre === null}
              className="inline-flex items-center gap-1 min-h-[44px] px-4 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
              <span>{t('shopAddMilkBtn')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            <div className="rounded-lg p-gutter-md bg-success-container/60 border border-outline-variant">
              <p className="font-label text-label-sm text-on-surface-variant">Total</p>
              <p className="font-headline text-headline-sm tabular-nums text-on-surface">
                {formatLitres(selectedDayMeta?.totalMl ?? selectedDayTotalMl)} ·{' '}
                {formatInr(selectedDayCashPaise + selectedDayUpiPaise)}
              </p>
            </div>
            <div className="rounded-lg p-gutter-md bg-surface-container-lowest border border-outline-variant">
              <p className="font-label text-label-sm text-on-surface-variant">Cash</p>
              <p className="font-headline text-headline-sm tabular-nums text-on-surface">
                {formatInr(selectedDayCashPaise)}
              </p>
            </div>
            <div className="rounded-lg p-gutter-md bg-surface-container-lowest border border-outline-variant">
              <p className="font-label text-label-sm text-on-surface-variant">UPI</p>
              <p className="font-headline text-headline-sm tabular-nums text-on-surface">
                {formatInr(selectedDayUpiPaise)}
              </p>
            </div>
          </div>

          <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
            {dayLoading ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">{t('commonLoading')}</p>
            ) : dayItems.length === 0 ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                No milk sales recorded on {formatBusinessDate(selectedDate)}.
              </p>
            ) : (
              <ul className="divide-y divide-outline-variant">
                {dayItems.map((sale) => (
                  <li key={sale.id} className="p-gutter-md flex items-center justify-between gap-gutter-sm">
                    <div className="min-w-0">
                      <p className="font-label text-label-lg text-on-surface tabular-nums">
                        {formatLitres(sale.quantityMl)} · {formatInr(sale.amountPaise)}
                      </p>
                      <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                        {sale.session === 'morning' ? t('morning') : t('evening')} ·{' '}
                        {sale.paymentMethod.toUpperCase()} · {formatIstTime(sale.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(sale)}
                        aria-label={t('editBtn')}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(sale)}
                        aria-label={t('deleteBtn')}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-error hover:bg-error-container/50"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : (
        <>
      {/* Header + Add Milk button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-headline text-title-lg text-on-surface">{t('shopSalesTitle')}</h2>
          <span className="font-body text-body-md text-on-surface-variant tabular-nums">
            {t('shopGlobalPriceLabel')}:{' '}
            {data?.pricePaisePerLitre != null ? `${formatInr(data.pricePaisePerLitre)} / L` : '—'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => openAdd()}
          disabled={data?.pricePaisePerLitre === null}
          className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95 disabled:opacity-50"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            add
          </span>
          <span>{t('shopAddMilkBtn')}</span>
        </button>
      </div>

      {data && data.pricePaisePerLitre === null && (
        <div
          role="alert"
          className="rounded-md bg-warning-container text-on-warning-container p-gutter-md font-body text-body-md"
        >
          {t('shopNoPriceWarning')}
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-md bg-error-container text-on-error-container p-gutter-md flex items-center justify-between gap-gutter-sm"
        >
          <span className="font-body text-body-md">{loadError}</span>
          <button type="button" onClick={() => void load()} className="font-label text-label-md underline">
            {t('commonRetry')}
          </button>
        </div>
      )}

      {/* Today + Month summary cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex items-start justify-between gap-gutter-sm">
            <div>
              <span className="block font-label text-label-md text-on-surface-variant">
                {t('shopTodayTotal')} ({data ? formatBusinessDate(data.todayIst) : '—'})
              </span>
              <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                {loading ? '—' : formatInr(data?.todaySummary.totalAmountPaise ?? 0)}
              </span>
            </div>
            <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums">
              {formatLitres(data?.todaySummary.totalMl ?? 0)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-gutter-xs pt-2 border-t border-outline-variant">
            <div className="rounded-md bg-surface-container px-3 py-2 flex items-center justify-between">
              <span className="font-label text-label-sm text-on-surface-variant">{t('shopCashLabel')}</span>
              <span className="font-label text-label-md text-on-surface tabular-nums">
                {formatInr(data?.todaySummary.cashPaise ?? 0)}
              </span>
            </div>
            <div className="rounded-md bg-surface-container px-3 py-2 flex items-center justify-between">
              <span className="font-label text-label-sm text-on-surface-variant">{t('shopUpiLabel')}</span>
              <span className="font-label text-label-md text-on-surface tabular-nums">
                {formatInr(data?.todaySummary.upiPaise ?? 0)}
              </span>
            </div>
          </div>
          <span className="font-body text-body-md text-on-surface-variant tabular-nums">
            {data?.todaySummary.entryCount ?? 0} {t('shopSalesCountSuffix')}
          </span>
        </article>

        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex items-start justify-between gap-gutter-sm">
            <div>
              <span className="block font-label text-label-md text-on-surface-variant">
                {t('shopMonthTotal')} ({formatMonthLabel(month)})
              </span>
              <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                {loading ? '—' : formatInr(data?.monthSummary.totalAmountPaise ?? 0)}
              </span>
            </div>
            <span className="px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm tabular-nums">
              {formatLitres(data?.monthSummary.totalMl ?? 0)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-gutter-xs pt-2 border-t border-outline-variant">
            <div className="rounded-md bg-surface-container px-3 py-2 flex items-center justify-between">
              <span className="font-label text-label-sm text-on-surface-variant">{t('shopCashLabel')}</span>
              <span className="font-label text-label-md text-on-surface tabular-nums">
                {formatInr(data?.monthSummary.cashPaise ?? 0)}
              </span>
            </div>
            <div className="rounded-md bg-surface-container px-3 py-2 flex items-center justify-between">
              <span className="font-label text-label-sm text-on-surface-variant">{t('shopUpiLabel')}</span>
              <span className="font-label text-label-md text-on-surface tabular-nums">
                {formatInr(data?.monthSummary.upiPaise ?? 0)}
              </span>
            </div>
          </div>
          <span className="font-body text-body-md text-on-surface-variant tabular-nums">
            {data?.monthSummary.entryCount ?? 0} {t('shopSalesCountSuffix')}
          </span>
        </article>
      </section>

      {/* Recent sales list */}
      <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
        <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between">
          <h3 className="font-headline text-title-md text-on-surface">{t('shopRecordedEntriesTitle')}</h3>
          <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
            {data?.total ?? 0} {t('shopSalesCountSuffix')}
          </span>
        </header>

        {loading ? (
          <div className="p-gutter-lg flex flex-col gap-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-md bg-surface-container animate-pulse" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-gutter-xl text-center font-body text-body-md text-on-surface-variant">
            {t('shopNoSalesYet')}
          </div>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {data.items.map((sale) => (
              <li
                key={sale.id}
                className="px-gutter-md lg:px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm"
              >
                <div className="flex items-center gap-gutter-sm min-w-0">
                  <span
                    className={
                      sale.paymentMethod === 'cash'
                        ? 'w-10 h-10 rounded-full bg-success-container text-on-success-container flex items-center justify-center shrink-0'
                        : 'w-10 h-10 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0'
                    }
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {sale.paymentMethod === 'cash' ? 'payments' : 'qr_code_2'}
                    </span>
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="font-label text-label-lg text-on-surface tabular-nums">
                        {formatLitres(sale.quantityMl)}
                      </span>
                      <span className="font-label text-label-lg text-primary tabular-nums">
                        {formatInr(sale.amountPaise)}
                      </span>
                      <span
                        className={
                          sale.paymentMethod === 'cash'
                            ? 'px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
                            : 'px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm'
                        }
                      >
                        {sale.paymentMethod === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                      {formatBusinessDate(sale.date)} ·{' '}
                      {sale.session === 'morning' ? t('morning') : t('evening')} ·{' '}
                      {formatIstTime(sale.createdAt)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(sale)}
                    aria-label={t('editBtn')}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      edit
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(sale)}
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

      <ShopMonthCalendar
        month={month}
        todayIst={data?.todayIst ?? getIstDate()}
        title="Monthly Milk Sales Calendar"
        getDayMeta={(date) => {
          const d = dayByDate.get(date);
          if (!d || d.entryCount === 0) return { primary: '', hasData: false };
          return {
            primary: formatLitres(d.totalMl),
            secondary: formatInr(d.totalAmountPaise),
            hasData: true,
          };
        }}
        onSelectDate={(date) => setSelectedDate(date)}
      />
        </>
      )}

      {/* Add / Edit Shop Sale Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-scrim/50 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? t('shopEditSaleTitle') : t('shopAddMilkBtn')}
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-title-lg text-on-surface">
                {editing ? t('shopEditSaleTitle') : t('shopAddMilkBtn')}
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

            {/* Session & Date (default today) */}
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">Session</span>
                <div className="grid grid-cols-2 gap-1">
                  {MILK_SESSIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSaleSession(s)}
                      className={
                        saleSession === s
                          ? 'min-h-[42px] px-2 rounded-md bg-primary text-on-primary font-label text-label-sm'
                          : 'min-h-[42px] px-2 rounded-md bg-surface-container border border-outline-variant text-on-surface font-label text-label-sm'
                      }
                    >
                      {s === 'morning' ? t('morning') : t('evening')}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">Date</span>
                <input
                  type="date"
                  max={data?.todayIst ?? getIstDate()}
                  value={saleDate}
                  onChange={(e) => setSaleDate(e.target.value)}
                  className="min-h-[42px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>

            {/* Additive quantity builder (same as Admin) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-md text-on-surface tabular-nums">
                  {t('selectedQuantity')}: {formatLitres(quantityMl)}
                  {quantityMl > 0 && activePrice !== null ? ` · ${formatInr(previewAmount)}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantityMl(0)}
                  className="font-label text-label-sm text-primary hover:underline"
                >
                  {t('clearBtn')}
                </button>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {QTY_CHIPS.map((chip) => (
                  <button
                    key={chip.ml}
                    type="button"
                    onClick={() => setQuantityMl((prev) => prev + chip.ml)}
                    className="min-h-[44px] px-1 rounded-md bg-surface-container border border-outline-variant font-label text-label-sm text-on-surface hover:border-primary tabular-nums"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Payment method (Cash / UPI) */}
            <div className="flex flex-col gap-2">
              <span className="font-label text-label-md text-on-surface">
                {t('shopPaymentMethodLabel')}
              </span>
              <div className="grid grid-cols-2 gap-gutter-sm">
                {SHOP_PAYMENT_METHODS.map((m) => {
                  const selected = paymentMethod === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={
                        selected
                          ? 'min-h-[48px] px-4 rounded-md bg-primary text-on-primary font-label text-label-lg flex items-center justify-center gap-2'
                          : 'min-h-[48px] px-4 rounded-md bg-surface-container border border-outline-variant text-on-surface font-label text-label-lg flex items-center justify-center gap-2 hover:border-primary'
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
                disabled={saving || quantityMl <= 0}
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
              {t('shopDeleteSaleTitle')}
            </h3>
            <p className="font-body text-body-md text-on-surface-variant">
              {formatLitres(deleteTarget.quantityMl)} · {formatInr(deleteTarget.amountPaise)} (
              {deleteTarget.paymentMethod === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}) —{' '}
              {t('shopDeleteSaleMsg')}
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
    </div>
  );
}
