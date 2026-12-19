import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  paiseToRupees,
  rupeesToPaise,
  shiftMonth,
  type BulkBillGenerateResponse,
  type BulkBillPreviewResponse,
  type MilkPriceResponse,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import { ApiError, apiFetch } from '../lib/api';

export default function AdminGlobalPage() {
  const [month, setMonth] = useState(getIstMonth());

  // Bulk Generate Bills state
  const [billMonth, setBillMonth] = useState(getIstMonth());
  const [preview, setPreview] = useState<BulkBillPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [billMsg, setBillMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Milk Price state
  const [priceData, setPriceData] = useState<MilkPriceResponse | null>(null);
  const [rupeeInput, setRupeeInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const monthOptions = [0, -1, -2, -3, -4, -5].map((d) => shiftMonth(getIstMonth(), d));

  const loadPreview = useCallback(async () => {
    setPreviewLoading(true);
    try {
      const res = await apiFetch<BulkBillPreviewResponse>(
        `/admin/bills/preview?month=${encodeURIComponent(billMonth)}`,
      );
      setPreview(res);
    } catch (err) {
      setBillMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Failed to load eligible customers',
      });
    } finally {
      setPreviewLoading(false);
    }
  }, [billMonth]);

  const loadMilkPrice = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<MilkPriceResponse>(
        `/settings/milk-price?month=${encodeURIComponent(month)}`,
      );
      setPriceData(data);
      setRupeeInput(
        data.pricePaisePerLitre !== null ? String(paiseToRupees(data.pricePaisePerLitre)) : '',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load milk price');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  useEffect(() => {
    void loadMilkPrice();
  }, [loadMilkPrice]);

  const handleConfirmBulkBills = async () => {
    setBillMsg(null);
    setGenerating(true);
    try {
      const res = await apiFetch<BulkBillGenerateResponse>('/admin/bills/generate-bulk', {
        method: 'POST',
        body: JSON.stringify({ month: billMonth }),
      });
      setBillMsg({
        ok: true,
        text: `Generated ${res.createdCount} bill${res.createdCount === 1 ? '' : 's'} for ${formatMonthLabel(res.month, true)} (${res.skippedCount} already existed and were skipped).`,
      });
      await loadPreview();
    } catch (err) {
      setBillMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Could not generate bills',
      });
    } finally {
      setGenerating(false);
    }
  };

  const currentIstMonth = priceData?.currentIstMonth ?? getIstMonth();
  const isCurrentMonth = month === currentIstMonth;

  const handleUpdate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const parsed = Number(rupeeInput);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setError('Enter a valid price per litre in rupees (at least ₹1)');
      return;
    }

    setSaving(true);
    try {
      const updated = await apiFetch<MilkPriceResponse>('/settings/milk-price', {
        method: 'PUT',
        body: JSON.stringify({
          month: currentIstMonth,
          pricePaisePerLitre: rupeesToPaise(parsed),
        }),
      });
      setPriceData(updated);
      setRupeeInput(
        updated.pricePaisePerLitre !== null
          ? String(paiseToRupees(updated.pricePaisePerLitre))
          : '',
      );
      setSuccess(
        `Updated ${formatMonthLabel(currentIstMonth)} milk price to ${formatInr(updated.pricePaisePerLitre ?? 0)} / L. Past months remain unchanged.`,
      );
      await loadPreview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update milk price');
    } finally {
      setSaving(false);
    }
  };

  const previousHistory = (priceData?.history ?? []).filter((h) => h.month !== month);

  return (
    <AdminLayout title="Global" month={month} onMonthChange={setMonth}>
      <main className="max-w-6xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        {/* (1) Generate Bills Card (matches docs/design/admin_global/code.html) */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div>
              <h2 className="font-headline text-title-lg text-on-surface">Generate Bills</h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Preview and generate monthly bills for all active eligible customers. Existing bills
                are skipped safely.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <select
                aria-label="Select billing month"
                value={billMonth}
                onChange={(e) => {
                  setBillMonth(e.target.value);
                  setBillMsg(null);
                }}
                className="min-h-[48px] px-gutter-md rounded-md bg-surface-container-lowest border border-outline-variant font-label text-label-md text-on-surface"
              >
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m, true)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={
                  previewLoading ||
                  generating ||
                  !preview ||
                  preview.eligibleCount === 0 ||
                  preview.pricePaisePerLitre === null
                }
                onClick={() => void handleConfirmBulkBills()}
                className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50"
              >
                <span>
                  {generating ? 'Generating...' : `Confirm (${preview?.eligibleCount ?? 0})`}
                </span>
              </button>
            </div>
          </header>

          {billMsg && (
            <div
              role="status"
              className={
                billMsg.ok
                  ? 'rounded-md bg-success-container text-on-success-container p-gutter-md font-body text-body-md'
                  : 'rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md'
              }
            >
              {billMsg.text}
            </div>
          )}

          {preview && preview.pricePaisePerLitre === null && (
            <div className="rounded-md bg-warning-container text-on-warning-container p-gutter-md font-body text-body-md">
              Set the milk price below before generating bills for{' '}
              {formatMonthLabel(billMonth, true)}.
            </div>
          )}

          {previewLoading ? (
            <p className="font-body text-body-md text-on-surface-variant py-gutter-sm">
              Loading eligible customers...
            </p>
          ) : !preview || preview.items.length === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant py-gutter-sm">
              No eligible active customers for {formatMonthLabel(billMonth, true)}.
            </p>
          ) : (
            <div className="overflow-x-auto border border-outline-variant rounded-md">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container text-on-surface">
                  <tr>
                    <th className="px-gutter-md py-3 font-label text-label-md">Customer</th>
                    <th className="px-gutter-md py-3 font-label text-label-md tabular-nums">
                      Milk (L)
                    </th>
                    <th className="px-gutter-md py-3 font-label text-label-md tabular-nums">
                      Prev. Due / Adv.
                    </th>
                    <th className="px-gutter-md py-3 font-label text-label-md tabular-nums">
                      Bill Amount
                    </th>
                    <th className="px-gutter-md py-3 font-label text-label-md">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {preview.items.map((item) => (
                    <tr key={item.customerId}>
                      <td className="px-gutter-md py-3 font-body text-body-md text-on-surface">
                        {item.customerName}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-md text-on-surface tabular-nums">
                        {formatLitres(item.totalMl)}
                      </td>
                      <td
                        className={`px-gutter-md py-3 font-body text-body-md tabular-nums ${
                          item.previousDuePaise > 0
                            ? 'text-error'
                            : item.advanceAppliedPaise > 0
                              ? 'text-primary'
                              : 'text-on-surface-variant'
                        }`}
                      >
                        {item.previousDuePaise > 0
                          ? formatInr(item.previousDuePaise)
                          : item.advanceAppliedPaise > 0
                            ? `- ${formatInr(item.advanceAppliedPaise)}`
                            : '₹0'}
                      </td>
                      <td className="px-gutter-md py-3 font-label text-label-md text-on-surface tabular-nums">
                        {formatInr(item.finalAmountPaise)}
                      </td>
                      <td className="px-gutter-md py-3">
                        <span
                          className={
                            item.alreadyExists
                              ? 'px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm'
                              : 'px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
                          }
                        >
                          {item.alreadyExists ? 'Already exists' : 'Ready'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        {/* (2) Milk Price Card */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-title-lg text-on-surface">Milk price</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  One customer price per month. Changing it affects the current month only (
                  {formatMonthLabel(currentIstMonth, true)}).
                </p>
              </div>
              {priceData?.isInherited && priceData.effectiveMonth && (
                <span className="px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm">
                  Inherited from {formatMonthLabel(priceData.effectiveMonth)}
                </span>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md"
              >
                {error}
              </div>
            )}
            {success && (
              <div
                role="status"
                className="rounded-md bg-success-container text-on-success-container p-gutter-md font-body text-body-md"
              >
                {success}
              </div>
            )}

            <form
              onSubmit={(e) => void handleUpdate(e)}
              className="flex flex-col sm:flex-row sm:items-end gap-gutter-sm"
            >
              <label className="flex-1 flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface-variant">
                  {isCurrentMonth
                    ? `Current price per litre (₹) · ${formatMonthLabel(month)}`
                    : `Price per litre (₹) · ${formatMonthLabel(month)} (read-only)`}
                </span>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  autoComplete="off"
                  disabled={loading || !isCurrentMonth}
                  value={rupeeInput}
                  onChange={(e) => {
                    setRupeeInput(e.target.value);
                    setSuccess(null);
                  }}
                  placeholder={loading ? 'Loading...' : 'e.g. 72'}
                  className="w-full min-h-[48px] px-gutter-md py-2 rounded-md bg-surface-container-lowest border border-outline-variant font-headline text-title-lg text-on-surface tabular-nums disabled:opacity-60"
                />
              </label>
              <button
                type="submit"
                disabled={loading || saving || !isCurrentMonth}
                className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg disabled:opacity-50"
              >
                <span>{saving ? 'Updating...' : 'Update'}</span>
              </button>
            </form>
          </div>

          <div className="pt-gutter-sm border-t border-outline-variant flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant">
              Previous months
            </span>
            <p className="font-body text-body-md text-on-surface-variant tabular-nums">
              {previousHistory.length > 0
                ? previousHistory
                    .slice(0, 6)
                    .map(
                      (h) => `${formatMonthLabel(h.month)}: ${formatInr(h.pricePaisePerLitre)} / L`,
                    )
                    .join(' · ')
                : 'No earlier monthly prices recorded yet.'}
            </p>
          </div>
        </article>

        {/* Deferred Global sections */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-title-lg text-on-surface">
            Session timings, notifications &amp; exports
          </h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Notifications &amp; Brevo emails arrive in Phase 3; exports in Phase 7.
          </p>
        </article>
      </main>
    </AdminLayout>
  );
}
