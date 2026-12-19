import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  paiseToRupees,
  rupeesToPaise,
  type FarmerDetailResponse,
  type FarmerPaymentDTO,
  type FarmerSupplyDTO,
  type MilkSession,
  type PaymentMethod,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import { ApiError, apiFetch } from '../lib/api';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank Transfer',
  other: 'Other',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FM';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export default function AdminFarmerDetailPage() {
  const { farmerId } = useParams<{ farmerId: string }>();
  const [month, setMonth] = useState(getIstMonth());
  const [data, setData] = useState<FarmerDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Supply modal
  const [supplyModalOpen, setSupplyModalOpen] = useState(false);
  const [editingSupply, setEditingSupply] = useState<FarmerSupplyDTO | null>(null);
  const [supDate, setSupDate] = useState(getIstDate());
  const [supSession, setSupSession] = useState<MilkSession>('morning');
  const [supLitres, setSupLitres] = useState('10');
  const [supThermo, setSupThermo] = useState('37');
  const [supLacto, setSupLacto] = useState('28');
  const [supPriceRupees, setSupPriceRupees] = useState('58');
  const [supError, setSupError] = useState<string | null>(null);
  const [savingSupply, setSavingSupply] = useState(false);

  // Payment modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [editingPay, setEditingPay] = useState<FarmerPaymentDTO | null>(null);
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [payDate, setPayDate] = useState(getIstDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi');
  const [payRef, setPayRef] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [savingPay, setSavingPay] = useState(false);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 4500);
  };

  const load = useCallback(async () => {
    if (!farmerId) return;
    setLoading(true);
    try {
      const res = await apiFetch<FarmerDetailResponse>(
        `/admin/farmers/${farmerId}/detail?month=${encodeURIComponent(month)}`,
      );
      setData(res);
    } catch (err) {
      showToast(false, err instanceof ApiError ? err.message : 'Could not load farmer details');
    } finally {
      setLoading(false);
    }
  }, [farmerId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAddSupply = () => {
    setEditingSupply(null);
    setSupDate(getIstDate());
    setSupSession('morning');
    setSupLitres('10');
    setSupThermo('37');
    setSupLacto('28');
    setSupPriceRupees('58');
    setSupError(null);
    setSupplyModalOpen(true);
  };

  const openEditSupply = (entry: FarmerSupplyDTO) => {
    setEditingSupply(entry);
    setSupDate(entry.date);
    setSupSession(entry.session);
    setSupLitres(String(entry.quantityMl / 1000));
    setSupThermo(String(entry.thermometer));
    setSupLacto(String(entry.lactometer));
    setSupPriceRupees(String(paiseToRupees(entry.pricePaisePerLitre)));
    setSupError(null);
    setSupplyModalOpen(true);
  };

  const handleSaveSupply = async (e: FormEvent) => {
    e.preventDefault();
    if (!farmerId) return;
    setSupError(null);

    const quantityMl = Math.round(Number(supLitres) * 1000);
    const thermometer = Number(supThermo);
    const lactometer = Number(supLacto);
    const pricePaisePerLitre = rupeesToPaise(Number(supPriceRupees));

    if (!Number.isInteger(quantityMl) || quantityMl < 50) {
      setSupError('Enter a valid quantity in litres.');
      return;
    }
    if (!Number.isFinite(thermometer) || !Number.isFinite(lactometer)) {
      setSupError('Enter valid thermometer and lactometer readings.');
      return;
    }
    if (!Number.isInteger(pricePaisePerLitre) || pricePaisePerLitre < 100) {
      setSupError('Enter a valid price per litre (at least ₹1).');
      return;
    }

    setSavingSupply(true);
    try {
      const payload = {
        date: supDate,
        session: supSession,
        quantityMl,
        thermometer,
        lactometer,
        pricePaisePerLitre,
      };
      if (editingSupply) {
        await apiFetch(`/admin/farmer-supply/${editingSupply.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast(true, 'Supply entry updated.');
      } else {
        await apiFetch(`/admin/farmers/${farmerId}/supply`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(true, 'Milk supply recorded and farmer notified.');
      }
      setSupplyModalOpen(false);
      await load();
    } catch (err) {
      setSupError(err instanceof ApiError ? err.message : 'Could not save supply entry');
    } finally {
      setSavingSupply(false);
    }
  };

  const handleDeleteSupply = async (entry: FarmerSupplyDTO) => {
    if (!window.confirm(`Delete ${entry.session} supply on ${entry.date}?`)) return;
    try {
      await apiFetch(`/admin/farmer-supply/${entry.id}`, { method: 'DELETE' });
      showToast(true, 'Supply entry deleted.');
      await load();
    } catch (err) {
      showToast(false, err instanceof ApiError ? err.message : 'Could not delete entry');
    }
  };

  const openAddPayment = () => {
    setEditingPay(null);
    setPayAmountRupees('');
    setPayDate(getIstDate());
    setPayMethod('upi');
    setPayRef('');
    setPayError(null);
    setPayModalOpen(true);
  };

  const openEditPayment = (p: FarmerPaymentDTO) => {
    setEditingPay(p);
    setPayAmountRupees(String(paiseToRupees(p.amountPaise)));
    setPayDate(p.paidOn);
    setPayMethod(p.method);
    setPayRef(p.reference ?? '');
    setPayError(null);
    setPayModalOpen(true);
  };

  const handleSavePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!farmerId) return;
    setPayError(null);

    const amountPaise = rupeesToPaise(Number(payAmountRupees));
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      setPayError('Enter a valid payment amount greater than ₹0.');
      return;
    }

    setSavingPay(true);
    try {
      const payload = {
        month,
        amountPaise,
        paidOn: payDate,
        method: payMethod,
        reference: payRef.trim() || undefined,
      };
      if (editingPay) {
        await apiFetch(`/admin/farmer-payments/${editingPay.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast(true, 'Payment updated.');
      } else {
        await apiFetch(`/admin/farmers/${farmerId}/payments`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(true, 'Payment recorded and farmer notified.');
      }
      setPayModalOpen(false);
      await load();
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : 'Could not save payment');
    } finally {
      setSavingPay(false);
    }
  };

  const handleDeletePayment = async (p: FarmerPaymentDTO) => {
    if (!window.confirm(`Delete payment of ${formatInr(p.amountPaise)} on ${p.paidOn}?`)) return;
    try {
      await apiFetch(`/admin/farmer-payments/${p.id}`, { method: 'DELETE' });
      showToast(true, 'Payment deleted.');
      await load();
    } catch (err) {
      showToast(false, err instanceof ApiError ? err.message : 'Could not delete payment');
    }
  };

  const farmer = data?.farmer;

  return (
    <AdminLayout
      title={farmer?.name ?? 'Farmer Detail'}
      month={month}
      onMonthChange={setMonth}
    >
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        <Link
          to="/admin/people"
          className="self-start inline-flex items-center gap-gutter-xs font-label text-label-md text-on-surface-variant hover:text-primary"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to People</span>
        </Link>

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

        {/* Header Identity Card */}
        <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md min-w-0">
            <span className="w-14 h-14 rounded-full bg-secondary-container text-on-secondary-container font-headline text-headline-sm flex items-center justify-center shrink-0">
              {getInitials(farmer?.name ?? 'FM')}
            </span>
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <span className="font-headline text-title-lg text-on-surface">
                  {farmer?.name ?? 'Farmer'}
                </span>
                <span
                  className={
                    farmer?.isActive
                      ? 'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
                      : 'px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm'
                  }
                >
                  {farmer?.isActive ? 'Active' : 'Deactivated'}
                </span>
              </div>
              <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                Farmer Supplier · {farmer ? formatIndianPhone(farmer.phone) : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={openAddSupply}
              className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                add
              </span>
              <span>Add Milk Supply</span>
            </button>
            <button
              type="button"
              onClick={openAddPayment}
              className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg hover:bg-success-container"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                payments
              </span>
              <span>Add Payment</span>
            </button>
          </div>
        </section>

        {/* Summary Cards */}
        <section className="grid grid-cols-1 md:grid-cols-4 gap-gutter-md items-stretch">
          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm">
            <span className="font-label text-label-sm text-on-surface-variant">
              Supplied ({formatMonthLabel(month)})
            </span>
            <p className="font-headline text-headline-sm text-on-surface tabular-nums mt-1">
              {loading ? '—' : formatLitres(data?.summary.totalMl ?? 0)}
            </p>
          </article>
          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm">
            <span className="font-label text-label-sm text-on-surface-variant">Amount earned</span>
            <p className="font-headline text-headline-sm text-on-surface tabular-nums mt-1">
              {loading ? '—' : formatInr(data?.summary.earnedPaise ?? 0)}
            </p>
          </article>
          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm">
            <span className="font-label text-label-sm text-on-surface-variant">Amount paid</span>
            <p className="font-headline text-headline-sm text-primary tabular-nums mt-1">
              {loading ? '—' : formatInr(data?.summary.paidPaise ?? 0)}
            </p>
          </article>
          <article className="bg-surface-container rounded-lg p-gutter-lg">
            <span className="font-label text-label-sm text-on-surface-variant">Remaining</span>
            <p className="font-headline text-headline-sm text-on-success-container tabular-nums mt-1">
              {loading ? '—' : formatInr(data?.summary.remainingPaise ?? 0)}
            </p>
          </article>
        </section>

        {/* Supply Log & Payout History */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-gutter-lg items-start">
          <section className="xl:col-span-2 bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-on-surface">
                Milk Supply Log · {formatMonthLabel(month)}
              </h2>
              <span className="font-label text-label-sm text-on-surface-variant">
                Thermometer &amp; Lactometer
              </span>
            </header>

            {(data?.supply.length ?? 0) === 0 ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                No supply entries yet for {formatMonthLabel(month, true)}.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-container text-on-surface">
                    <tr>
                      <th className="px-gutter-md py-3 font-label text-label-sm">Date &amp; Session</th>
                      <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">Qty</th>
                      <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                        Readings
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                        Rate / Amount
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {data!.supply.map((entry) => (
                      <tr key={entry.id}>
                        <td className="px-gutter-md py-3 font-body text-body-md text-on-surface tabular-nums whitespace-nowrap">
                          {formatBusinessDate(entry.date)} ·{' '}
                          {entry.session === 'morning' ? 'Morning' : 'Evening'}
                        </td>
                        <td className="px-gutter-md py-3 font-label text-label-md text-on-surface tabular-nums">
                          {formatLitres(entry.quantityMl)}
                        </td>
                        <td className="px-gutter-md py-3 font-body text-label-sm text-on-surface-variant tabular-nums">
                          {entry.thermometer}°C · {entry.lactometer} CLR
                        </td>
                        <td className="px-gutter-md py-3 font-body text-body-md text-on-surface tabular-nums">
                          {formatInr(entry.pricePaisePerLitre)} / L ·{' '}
                          <strong>{formatInr(entry.amountPaise)}</strong>
                        </td>
                        <td className="px-gutter-md py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditSupply(entry)}
                            className="font-label text-label-sm text-primary hover:underline mr-3"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSupply(entry)}
                            className="font-label text-label-sm text-error hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-outline-variant">
              <h2 className="font-headline text-title-lg text-on-surface">Payout History</h2>
            </header>

            {(data?.payments.length ?? 0) === 0 ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                No payments recorded for {formatMonthLabel(month, true)}.
              </p>
            ) : (
              <div className="divide-y divide-outline-variant">
                {data!.payments.map((p) => (
                  <div key={p.id} className="p-gutter-md flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-headline text-title-md text-on-surface tabular-nums">
                        {formatInr(p.amountPaise)}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                        {METHOD_LABELS[p.method]}
                      </span>
                    </div>
                    <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                      {formatBusinessDate(p.paidOn)}
                      {p.reference ? ` · ${p.reference}` : ''}
                    </p>
                    <div className="flex items-center gap-gutter-md pt-1">
                      <button
                        type="button"
                        onClick={() => openEditPayment(p)}
                        className="font-label text-label-sm text-primary hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePayment(p)}
                        className="font-label text-label-sm text-error hover:underline"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Add / Edit Milk Supply Dialog */}
      {supplyModalOpen && (
        <div className="fixed inset-0 z-40 bg-on-surface/40 flex items-center justify-center p-gutter-md">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm p-gutter-lg flex flex-col gap-gutter-md"
          >
            <header className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-on-surface">
                {editingSupply ? 'Edit Milk Supply' : 'Add Milk Supply'}
              </h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setSupplyModalOpen(false)}
                className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            {supError && (
              <div
                role="alert"
                className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md"
              >
                {supError}
              </div>
            )}

            <form onSubmit={(e) => void handleSaveSupply(e)} className="flex flex-col gap-gutter-sm">
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">Date</span>
                  <input
                    type="date"
                    max={getIstDate()}
                    value={supDate}
                    onChange={(e) => setSupDate(e.target.value)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">Session</span>
                  <select
                    value={supSession}
                    onChange={(e) => setSupSession(e.target.value as MilkSession)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest"
                  >
                    <option value="morning">Morning</option>
                    <option value="evening">Evening</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">Quantity (L)</span>
                  <input
                    type="number"
                    step="0.05"
                    min="0.05"
                    value={supLitres}
                    onChange={(e) => setSupLitres(e.target.value)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">Price / L (₹)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={supPriceRupees}
                    onChange={(e) => setSupPriceRupees(e.target.value)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">
                    Thermometer (°C)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={supThermo}
                    onChange={(e) => setSupThermo(e.target.value)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">
                    Lactometer (CLR)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    value={supLacto}
                    onChange={(e) => setSupLacto(e.target.value)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  onClick={() => setSupplyModalOpen(false)}
                  className="min-h-[44px] px-gutter-md rounded-md bg-surface-container text-on-surface font-label text-label-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSupply}
                  className="min-h-[44px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                >
                  {savingSupply ? 'Saving...' : 'Save Supply'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Payment Dialog */}
      {payModalOpen && (
        <div className="fixed inset-0 z-40 bg-on-surface/40 flex items-center justify-center p-gutter-md">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm p-gutter-lg flex flex-col gap-gutter-md"
          >
            <header className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-on-surface">
                {editingPay ? 'Edit Farmer Payment' : 'Record Farmer Payment'}
              </h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setPayModalOpen(false)}
                className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            {payError && (
              <div
                role="alert"
                className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md"
              >
                {payError}
              </div>
            )}

            <form onSubmit={(e) => void handleSavePayment(e)} className="flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface">Amount (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  value={payAmountRupees}
                  onChange={(e) => setPayAmountRupees(e.target.value)}
                  className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
                />
              </label>
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">Paid On</span>
                  <input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">Method</span>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="other">Other</option>
                  </select>
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface">
                  Reference (optional)
                </span>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="UTR / receipt note"
                  className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest"
                />
              </label>
              <div className="flex justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  onClick={() => setPayModalOpen(false)}
                  className="min-h-[44px] px-gutter-md rounded-md bg-surface-container text-on-surface font-label text-label-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="min-h-[44px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                >
                  {savingPay ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
