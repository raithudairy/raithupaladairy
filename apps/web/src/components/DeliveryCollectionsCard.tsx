import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  formatBusinessDate,
  formatInr,
  getIstDate,
  rupeesToPaise,
  type DeliveryCollectionDTO,
  type DeliveryCollectionsResponse,
  type DeliveryCustomersOverviewResponse,
  type ShopPaymentMethod,
} from '@raithupaladairy/shared';
import { useToast } from '../context/ToastContext';
import { ApiError, apiFetch } from '../lib/api';

interface Props {
  mode: 'admin' | 'delivery';
  month: string;
  deliveryPersonId?: string;
}

export default function DeliveryCollectionsCard({ mode, month, deliveryPersonId }: Props) {
  const { showToast } = useToast();
  const [data, setData] = useState<DeliveryCollectionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Delivery person form
  const [showForm, setShowForm] = useState(false);
  const [customers, setCustomers] = useState<{ id: string; name: string; customerCode?: string | null }[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [amountRupees, setAmountRupees] = useState('');
  const [method, setMethod] = useState<ShopPaymentMethod>('cash');
  const [paidOn, setPaidOn] = useState(getIstDate());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ month });
      if (mode === 'admin' && deliveryPersonId) qs.set('deliveryPersonId', deliveryPersonId);
      const res = await apiFetch<DeliveryCollectionsResponse>(`/delivery-collections?${qs.toString()}`);
      setData(res);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load route collections', 'error');
    } finally {
      setLoading(false);
    }
  }, [mode, month, deliveryPersonId, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (mode !== 'delivery' || !showForm || customers.length > 0) return;
    void apiFetch<DeliveryCustomersOverviewResponse>(`/delivery/customers-overview?date=${encodeURIComponent(getIstDate())}&limit=200`)
      .then((res) => {
        setCustomers(
          res.customers.map((c) => ({
            id: c.id,
            name: c.name,
            customerCode: c.customerCode,
          })),
        );
      })
      .catch(() => undefined);
  }, [mode, showForm, customers.length]);

  const handleLog = async (e: FormEvent) => {
    e.preventDefault();
    const amountPaise = rupeesToPaise(Number(amountRupees));
    if (!customerId) {
      showToast('Select a customer', 'error');
      return;
    }
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      showToast('Enter a valid amount', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/delivery-collections', {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          amountPaise,
          method,
          paidOn,
          note: note.trim() || null,
        }),
      });
      setShowForm(false);
      setCustomerId('');
      setAmountRupees('');
      setNote('');
      showToast('Collection logged for admin confirmation', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not log collection', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSettle = async (item: DeliveryCollectionDTO, action: 'settle' | 'reject') => {
    setBusyId(item.id);
    try {
      const res = await apiFetch<{ paymentCreated?: boolean }>(
        `/admin/delivery-collections/${item.id}/settle`,
        {
          method: 'POST',
          body: JSON.stringify({ action }),
        },
      );
      showToast(
        action === 'settle'
          ? res.paymentCreated
            ? 'Handover confirmed & customer payment recorded'
            : 'Handover confirmed'
          : 'Collection rejected',
        'success',
      );
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Action failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/delivery-collections/${id}`, { method: 'DELETE' });
      showToast('Pending collection deleted', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
      <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-title-lg text-on-surface">
            Route Cash Handover
          </h2>
          <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
            Pending Cash: <strong className="text-error">{formatInr(data?.pendingCashPaise ?? 0)}</strong>
            {' · '}Pending UPI: {formatInr(data?.pendingUpiPaise ?? 0)}
            {' · '}Settled: {formatInr(data?.settledThisMonthPaise ?? 0)}
          </p>
        </div>
        {mode === 'delivery' && (
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="min-h-[40px] px-4 rounded-md bg-primary text-on-primary font-label text-label-md"
          >
            {showForm ? 'Close' : '+ Log Collection'}
          </button>
        )}
      </header>

      {mode === 'delivery' && showForm && (
        <form onSubmit={(e) => void handleLog(e)} className="p-gutter-lg bg-surface-container-low border-b border-outline-variant grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Customer</span>
            <select
              required
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest font-body text-body-md"
            >
              <option value="">Select customer...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customerCode ? `${c.customerCode} · ${c.name}` : c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Amount (₹)</span>
            <input
              type="number"
              min="1"
              step="0.01"
              required
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Method</span>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as ShopPaymentMethod)}
              className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest font-body text-body-md"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm">Date</span>
            <input
              type="date"
              required
              max={getIstDate()}
              value={paidOn}
              onChange={(e) => setPaidOn(e.target.value)}
              className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2 lg:col-span-3">
            <span className="font-label text-label-sm">Note (optional)</span>
            <input
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Received during morning run"
              className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest font-body text-body-md"
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] px-4 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Submit'}
          </button>
        </form>
      )}

      {loading && !data ? (
        <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">Loading...</p>
      ) : (data?.items.length ?? 0) === 0 ? (
        <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
          No route collections logged yet.
        </p>
      ) : (
        <div className="divide-y divide-outline-variant">
          {data!.items.map((item) => (
            <div key={item.id} className="p-gutter-md flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-label text-label-lg text-on-surface">
                  {item.customerCode ? `${item.customerCode} · ` : ''}
                  {item.customerName} — {formatInr(item.amountPaise)} ({item.method.toUpperCase()})
                </p>
                <p className="font-body text-label-sm text-on-surface-variant">
                  {formatBusinessDate(item.paidOn)}
                  {item.note ? ` · ${item.note}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                    item.status === 'settled'
                      ? 'bg-success-container text-on-success-container'
                      : item.status === 'rejected'
                        ? 'bg-error-container text-on-error-container'
                        : 'bg-warning-container text-on-warning-container'
                  }`}
                >
                  {item.status === 'settled'
                    ? 'Settled'
                    : item.status === 'rejected'
                      ? 'Rejected'
                      : 'Pending Handover'}
                </span>
                {item.status === 'pending' && mode === 'admin' && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleSettle(item, 'settle')}
                      className="min-h-[34px] px-3 rounded-md bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
                    >
                      Receive
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleSettle(item, 'reject')}
                      className="min-h-[34px] px-3 rounded-md border border-error text-error font-label text-label-sm disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </>
                )}
                {item.status === 'pending' && (
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleDelete(item.id)}
                    className="font-label text-label-sm text-error hover:underline"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
