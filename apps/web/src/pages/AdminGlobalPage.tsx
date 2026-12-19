import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  formatInr,
  formatMonthLabel,
  getIstMonth,
  paiseToRupees,
  rupeesToPaise,
  type MilkPriceResponse,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import { ApiError, apiFetch } from '../lib/api';

export default function AdminGlobalPage() {
  const [month, setMonth] = useState(getIstMonth());
  const [priceData, setPriceData] = useState<MilkPriceResponse | null>(null);
  const [rupeeInput, setRupeeInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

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
    void loadMilkPrice();
  }, [loadMilkPrice]);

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
        {/* Milk Price Card (matches docs/design/admin_global/code.html) */}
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
                    .map((h) => `${formatMonthLabel(h.month)}: ${formatInr(h.pricePaisePerLitre)} / L`)
                    .join(' · ')
                : 'No earlier monthly prices recorded yet.'}
            </p>
          </div>
        </article>

        {/* Deferred Global sections */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-title-lg text-on-surface">Generate Bills</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Scheduled for Phase 2 (Customer milk entries, ledger, bills &amp; PDFs).
            </p>
          </article>

          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-title-lg text-on-surface">
              Session timings, notifications &amp; exports
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Notifications &amp; Brevo emails arrive in Phase 3; exports in Phase 7.
            </p>
          </article>
        </div>
      </main>
    </AdminLayout>
  );
}
