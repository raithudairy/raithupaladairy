import { useCallback, useEffect, useState } from 'react';
import {
  formatBusinessDate,
  formatInr,
  getIstDate,
  paiseToRupees,
  rupeesToPaise,
  type DayBookBucket,
  type DayBookResponse,
} from '@raithupaladairy/shared';
import { useToast } from '../context/ToastContext';
import { ApiError, apiFetch } from '../lib/api';

function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function Row({ label, bucket, subtext }: { label: string; bucket: DayBookBucket; subtext?: string }) {
  return (
    <tr className="border-t border-outline-variant/60">
      <td className="py-2 pr-3 font-body text-body-md text-on-surface">
        <span>{label}</span>
        {subtext && <span className="block text-label-sm text-on-surface-variant">{subtext}</span>}
      </td>
      <td className="py-2 px-2 text-right font-body text-body-md tabular-nums text-on-surface">
        {formatInr(bucket.cashPaise)}
      </td>
      <td className="py-2 px-2 text-right font-body text-body-md tabular-nums text-on-surface">
        {formatInr(bucket.upiPaise)}
      </td>
      <td className="py-2 pl-2 text-right font-label text-label-md tabular-nums text-on-surface">
        {formatInr(bucket.totalPaise)}
      </td>
    </tr>
  );
}

export default function DayBookCard() {
  const { showToast } = useToast();
  const todayIst = getIstDate();
  const [date, setDate] = useState(todayIst);
  const [data, setData] = useState<DayBookResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCloseForm, setShowCloseForm] = useState(false);
  const [actualCashRupees, setActualCashRupees] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<
    Array<{ date: string; expectedCashPaise: number; actualCashPaise: number; variancePaise: number }>
  >([]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiFetch<{
        items: Array<{ date: string; expectedCashPaise: number; actualCashPaise: number; variancePaise: number }>;
      }>('/admin/day-book/history');
      setHistory(res.items);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DayBookResponse>(`/admin/day-book?date=${encodeURIComponent(date)}`);
      setData(res);
      if (res.closing) {
        setActualCashRupees(String(paiseToRupees(res.closing.actualCashPaise)));
        setNote(res.closing.note ?? '');
      } else {
        setActualCashRupees('');
        setNote('');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load day book');
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(actualCashRupees);
    if (!Number.isFinite(num) || num < 0) {
      showToast('Enter a valid non-negative cash amount', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<DayBookResponse>('/admin/day-book/closing', {
        method: 'PUT',
        body: JSON.stringify({
          date,
          actualCashPaise: rupeesToPaise(num),
          note: note.trim() || null,
        }),
      });
      setData(res);
      setShowCloseForm(false);
      showToast('Day cash closing saved', 'success');
      void loadHistory();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not save day closing', 'error');
    } finally {
      setSaving(false);
    }
  };

  const isToday = date === todayIst;
  const variance = data?.closing?.variancePaise ?? null;

  return (
    <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-title-lg text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-primary" aria-hidden="true">
              point_of_sale
            </span>
            Day Book &amp; Cash Closing
          </h2>
          <p className="font-body text-label-sm text-on-surface-variant">
            Daily Cash vs UPI summary ({formatBusinessDate(date)})
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDate((d) => shiftDate(d, -1))}
            className="w-9 h-9 rounded-full border border-outline-variant bg-surface-container-low hover:border-primary flex items-center justify-center"
            aria-label="Previous day"
          >
            <span className="material-symbols-outlined text-title-md">chevron_left</span>
          </button>
          <input
            type="date"
            value={date}
            max={todayIst}
            onChange={(e) => {
              if (e.target.value) setDate(e.target.value);
            }}
            className="min-h-[36px] px-3 rounded-md border border-outline-variant bg-surface-container-low font-label text-label-sm text-on-surface"
          />
          <button
            type="button"
            disabled={isToday}
            onClick={() => setDate((d) => shiftDate(d, 1))}
            className="w-9 h-9 rounded-full border border-outline-variant bg-surface-container-low hover:border-primary disabled:opacity-40 flex items-center justify-center"
            aria-label="Next day"
          >
            <span className="material-symbols-outlined text-title-md">chevron_right</span>
          </button>
          {!isToday && (
            <button
              type="button"
              onClick={() => setDate(todayIst)}
              className="min-h-[36px] px-3 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm"
            >
              Today
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-md bg-error-container text-on-error-container p-gutter-sm flex items-center justify-between">
          <span className="font-body text-body-md">{error}</span>
          <button type="button" onClick={() => void load()} className="font-label text-label-sm underline">
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <p className="font-body text-body-md text-on-surface-variant">Loading day book...</p>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            <div className="rounded-md p-gutter-md bg-success-container/60 border border-outline-variant/40">
              <p className="font-label text-label-sm text-on-surface-variant">Expected Cash in Drawer</p>
              <p className="font-headline text-headline-sm tabular-nums text-on-surface mt-1">
                {formatInr(data.net.cashPaise)}
              </p>
              <p className="font-body text-label-sm text-on-surface-variant mt-0.5">
                In {formatInr(data.moneyIn.total.cashPaise)} · Out {formatInr(data.moneyOut.total.cashPaise)}
              </p>
            </div>
            <div className="rounded-md p-gutter-md bg-surface-container-low border border-outline-variant/60">
              <p className="font-label text-label-sm text-on-surface-variant">Net UPI</p>
              <p className="font-headline text-headline-sm tabular-nums text-on-surface mt-1">
                {formatInr(data.net.upiPaise)}
              </p>
              <p className="font-body text-label-sm text-on-surface-variant mt-0.5">
                In {formatInr(data.moneyIn.total.upiPaise)} · Out {formatInr(data.moneyOut.total.upiPaise)}
              </p>
            </div>
            <div className="rounded-md p-gutter-md bg-surface-container-low border border-outline-variant/60">
              <p className="font-label text-label-sm text-on-surface-variant">Cash Closing Status</p>
              {data.closing ? (
                <>
                  <p className="font-headline text-headline-sm tabular-nums text-on-surface mt-1">
                    {formatInr(data.closing.actualCashPaise)}
                  </p>
                  <p
                    className={`font-label text-label-sm mt-0.5 ${
                      variance === 0
                        ? 'text-primary'
                        : variance! > 0
                          ? 'text-on-success-container'
                          : 'text-error'
                    }`}
                  >
                    {variance === 0
                      ? 'Exact match'
                      : variance! > 0
                        ? `Extra ${formatInr(variance!)}`
                        : `Short ${formatInr(Math.abs(variance!))}`}
                  </p>
                </>
              ) : (
                <p className="font-body text-body-md text-on-surface-variant mt-1">Not closed yet</p>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-on-surface-variant font-label text-label-sm">
                  <th className="pb-2 pr-3">Particulars</th>
                  <th className="pb-2 px-2 text-right">Cash</th>
                  <th className="pb-2 px-2 text-right">UPI</th>
                  <th className="pb-2 pl-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr className="bg-surface-container-low/70">
                  <td colSpan={4} className="py-1.5 px-2 font-label text-label-sm text-primary">
                    Money In
                  </td>
                </tr>
                <Row label="Shop Milk Sales" bucket={data.moneyIn.shopMilk} />
                <Row label="Shop Product Sales" bucket={data.moneyIn.productSales} />
                <Row label="Customer Payments" bucket={data.moneyIn.customerPayments} />
                <Row label="Total Money In" bucket={data.moneyIn.total} />

                <tr className="bg-surface-container-low/70">
                  <td colSpan={4} className="py-1.5 px-2 font-label text-label-sm text-error">
                    Money Out
                  </td>
                </tr>
                <Row
                  label="Expenses (all places)"
                  bucket={data.moneyOut.expensesAll}
                  subtext={
                    data.moneyOut.expensesHouse.totalPaise > 0
                      ? `Includes House: ${formatInr(data.moneyOut.expensesHouse.totalPaise)}`
                      : undefined
                  }
                />
                <Row label="Farmer Payments" bucket={data.moneyOut.farmerPayments} />
                <Row label="Worker Payments" bucket={data.moneyOut.workerPayments} />
                <Row label="Total Money Out" bucket={data.moneyOut.total} />

                <tr className="border-t-2 border-outline-variant bg-surface-container-low font-semibold">
                  <td className="py-2 pr-3 font-label text-label-md text-on-surface">Net</td>
                  <td className="py-2 px-2 text-right font-label text-label-md tabular-nums text-on-surface">
                    {formatInr(data.net.cashPaise)}
                  </td>
                  <td className="py-2 px-2 text-right font-label text-label-md tabular-nums text-on-surface">
                    {formatInr(data.net.upiPaise)}
                  </td>
                  <td className="py-2 pl-2 text-right font-label text-label-md tabular-nums text-on-surface">
                    {formatInr(data.net.totalPaise)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {!showCloseForm ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="font-body text-label-sm text-on-surface-variant">
                {data.closing?.note ? `Note: ${data.closing.note}` : 'Count cash at end of day to record closing.'}
              </div>
              <button
                type="button"
                onClick={() => setShowCloseForm(true)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-md bg-primary text-on-primary font-label text-label-md hover:opacity-95"
              >
                <span className="material-symbols-outlined text-title-md">fact_check</span>
                <span>{data.closing ? 'Update Closing' : 'Close Day'}</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleSaveClosing(e)}
              className="rounded-md p-gutter-md bg-surface-container-low border border-outline-variant flex flex-col gap-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">
                    Actual Cash Counted (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={actualCashRupees}
                    onChange={(e) => setActualCashRupees(e.target.value)}
                    placeholder="e.g. 4250"
                    className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest font-body text-body-md text-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">Note (optional)</span>
                  <input
                    type="text"
                    maxLength={300}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Reason for difference, if any"
                    className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest font-body text-body-md text-on-surface"
                  />
                </label>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCloseForm(false)}
                  className="min-h-[40px] px-4 rounded-md border border-outline-variant bg-surface-container-lowest font-label text-label-md text-on-surface"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-4 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Closing'}
                </button>
              </div>
            </form>
          )}
        </>
      ) : null}

      {history.length > 0 && (
        <div className="pt-2 border-t border-outline-variant/60 flex flex-col gap-2">
          <h3 className="font-label text-label-sm text-on-surface-variant">
            Last 7 Days Closing History
          </h3>
          <div className="flex flex-wrap gap-2">
            {history.map((h) => {
              const badgeCls =
                h.variancePaise === 0
                  ? 'bg-success-container text-on-success-container'
                  : h.variancePaise > 0
                    ? 'bg-secondary-container text-on-secondary-container'
                    : 'bg-error-container text-on-error-container';
              return (
                <button
                  key={h.date}
                  type="button"
                  onClick={() => setDate(h.date)}
                  className={`px-3 py-1.5 rounded-full font-label text-label-sm tabular-nums ${badgeCls} hover:opacity-90`}
                >
                  {formatBusinessDate(h.date)} ·{' '}
                  {h.variancePaise === 0
                    ? '✓ Exact'
                    : h.variancePaise > 0
                      ? `+${formatInr(h.variancePaise)}`
                      : `-${formatInr(Math.abs(h.variancePaise))}`}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
}
