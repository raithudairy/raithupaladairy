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
  shiftMonth,
  type BuffaloWorkerDetailResponse,
  type PaymentMethod,
  type WorkerPaymentDTO,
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
  if (parts.length === 0) return 'BW';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export default function AdminBuffaloWorkerDetailPage() {
  const { workerId } = useParams<{ workerId: string }>();
  const [month, setMonth] = useState(getIstMonth());
  const [data, setData] = useState<BuffaloWorkerDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Payment modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [editingPay, setEditingPay] = useState<WorkerPaymentDTO | null>(null);
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [payDate, setPayDate] = useState(getIstDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [savingPay, setSavingPay] = useState(false);

  // Edit Salary modal (effective next month)
  const [salaryModalOpen, setSalaryModalOpen] = useState(false);
  const [salaryRupees, setSalaryRupees] = useState('');
  const [salaryError, setSalaryError] = useState<string | null>(null);
  const [savingSalary, setSavingSalary] = useState(false);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 4500);
  };

  const load = useCallback(async () => {
    if (!workerId) return;
    setLoading(true);
    try {
      const res = await apiFetch<BuffaloWorkerDetailResponse>(
        `/admin/buffalo-workers/${workerId}/detail?month=${encodeURIComponent(month)}`,
      );
      setData(res);
    } catch (err) {
      showToast(false, err instanceof ApiError ? err.message : 'Failed to load buffalo worker');
    } finally {
      setLoading(false);
    }
  }, [workerId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAddPayment = () => {
    setEditingPay(null);
    setPayAmountRupees('');
    setPayDate(getIstDate());
    setPayMethod('cash');
    setPayRef('');
    setPayError(null);
    setPayModalOpen(true);
  };

  const openEditPayment = (p: WorkerPaymentDTO) => {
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
    if (!workerId) return;
    setPayError(null);

    const amountPaise = rupeesToPaise(Number(payAmountRupees));
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      setPayError('Enter a valid amount greater than ₹0.');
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
        await apiFetch(`/admin/worker-payments/${editingPay.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showToast(true, 'Payment updated.');
      } else {
        await apiFetch(`/admin/workers/${workerId}/payments`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast(true, 'Payment recorded and worker notified.');
      }
      setPayModalOpen(false);
      await load();
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : 'Could not save payment');
    } finally {
      setSavingPay(false);
    }
  };

  const handleDeletePayment = async (p: WorkerPaymentDTO) => {
    if (!window.confirm(`Delete payment of ${formatInr(p.amountPaise)} on ${p.paidOn}?`)) return;
    try {
      await apiFetch(`/admin/worker-payments/${p.id}`, { method: 'DELETE' });
      showToast(true, 'Payment deleted.');
      await load();
    } catch (err) {
      showToast(false, err instanceof ApiError ? err.message : 'Could not delete payment');
    }
  };

  const handleSaveSalary = async (e: FormEvent) => {
    e.preventDefault();
    if (!workerId) return;
    setSalaryError(null);

    const monthlySalaryPaise = rupeesToPaise(Number(salaryRupees));
    if (!Number.isInteger(monthlySalaryPaise) || monthlySalaryPaise < 0) {
      setSalaryError('Enter a valid monthly salary in rupees.');
      return;
    }

    setSavingSalary(true);
    try {
      await apiFetch(`/admin/buffalo-workers/${workerId}/salary`, {
        method: 'POST',
        body: JSON.stringify({ monthlySalaryPaise }),
      });
      setSalaryModalOpen(false);
      showToast(
        true,
        `Updated salary to ${formatInr(monthlySalaryPaise)} effective ${formatMonthLabel(shiftMonth(getIstMonth(), 1), true)}.`,
      );
      await load();
    } catch (err) {
      setSalaryError(err instanceof ApiError ? err.message : 'Could not update salary');
    } finally {
      setSavingSalary(false);
    }
  };

  const worker = data?.worker;
  const nextMonthLabel = formatMonthLabel(shiftMonth(getIstMonth(), 1), true);

  return (
    <AdminLayout
      title={worker?.name ?? 'Buffalo Worker'}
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

        <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md min-w-0">
            <span className="w-14 h-14 rounded-full bg-secondary-container text-on-secondary-container font-headline text-headline-sm flex items-center justify-center shrink-0">
              {getInitials(worker?.name ?? 'BW')}
            </span>
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <span className="font-headline text-title-lg text-on-surface">
                  {worker?.name ?? 'Buffalo Worker'}
                </span>
                <span
                  className={
                    worker?.isActive
                      ? 'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
                      : 'px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm'
                  }
                >
                  {worker?.isActive ? 'Active' : 'Deactivated'}
                </span>
              </div>
              <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                Buffalo Worker · {worker ? formatIndianPhone(worker.phone) : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              onClick={openAddPayment}
              className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                payments
              </span>
              <span>Add Payment</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSalaryRupees(
                  data?.summary.monthlySalaryPaise
                    ? String(paiseToRupees(data.summary.monthlySalaryPaise))
                    : '',
                );
                setSalaryError(null);
                setSalaryModalOpen(true);
              }}
              className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg hover:bg-success-container"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                edit
              </span>
              <span>Edit Salary</span>
            </button>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-4 gap-gutter-md items-stretch">
          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm">
            <span className="font-label text-label-sm text-on-surface-variant">
              Production entries ({formatMonthLabel(month)})
            </span>
            <p className="font-headline text-headline-sm text-on-surface tabular-nums mt-1">
              {loading ? '—' : data?.summary.entriesCount ?? 0}
            </p>
            <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
              {formatLitres(data?.summary.totalMl ?? 0)} total
            </span>
          </article>
          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm">
            <span className="font-label text-label-sm text-on-surface-variant">Monthly salary</span>
            <p className="font-headline text-headline-sm text-on-surface tabular-nums mt-1">
              {loading ? '—' : formatInr(data?.summary.monthlySalaryPaise ?? 0)}
            </p>
          </article>
          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm">
            <span className="font-label text-label-sm text-on-surface-variant">Paid</span>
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

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-gutter-lg items-start">
          <section className="xl:col-span-2 bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-outline-variant">
              <h2 className="font-headline text-title-lg text-on-surface">
                Production Entries Added · {formatMonthLabel(month)}
              </h2>
            </header>
            {(data?.entries.length ?? 0) === 0 ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                No production entries recorded in {formatMonthLabel(month, true)}.
              </p>
            ) : (
              <div className="divide-y divide-outline-variant">
                {data!.entries.map((e) => (
                  <div
                    key={e.id}
                    className="px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm"
                  >
                    <div>
                      <p className="font-headline text-title-md text-on-surface">{e.buffaloName}</p>
                      <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                        {formatBusinessDate(e.date)} ·{' '}
                        {e.session === 'morning' ? 'Morning' : 'Evening'}
                      </p>
                    </div>
                    <span className="font-headline text-title-md text-on-surface tabular-nums">
                      {formatLitres(e.quantityMl)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="flex flex-col gap-gutter-lg">
            <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
              <header className="px-gutter-lg py-gutter-md border-b border-outline-variant">
                <h2 className="font-headline text-title-lg text-on-surface">Payments</h2>
              </header>
              {(data?.payments.length ?? 0) === 0 ? (
                <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                  No payments recorded for {formatMonthLabel(month, true)}.
                </p>
              ) : (
                <div className="divide-y divide-outline-variant">
                  {data!.payments.map((p) => (
                    <div key={p.id} className="p-gutter-md flex flex-col gap-1">
                      <div className="flex items-center justify-between">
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

            <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm p-gutter-md flex flex-col gap-gutter-xs">
              <h2 className="font-headline text-title-md text-on-surface">Salary History</h2>
              {(data?.salaryHistory.length ?? 0) === 0 ? (
                <p className="font-body text-label-sm text-on-surface-variant">No salary history.</p>
              ) : (
                <ul className="divide-y divide-outline-variant">
                  {data!.salaryHistory.map((s) => (
                    <li
                      key={s.effectiveFromMonth}
                      className="py-2 flex items-center justify-between font-body text-label-sm tabular-nums"
                    >
                      <span className="text-on-surface-variant">
                        From {formatMonthLabel(s.effectiveFromMonth)}
                      </span>
                      <span className="font-label text-on-surface">
                        {formatInr(s.monthlySalaryPaise)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* Edit Salary Modal */}
      {salaryModalOpen && (
        <div className="fixed inset-0 z-40 bg-on-surface/40 flex items-center justify-center p-gutter-md">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm p-gutter-lg flex flex-col gap-gutter-md"
          >
            <header className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-on-surface">Edit Monthly Salary</h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setSalaryModalOpen(false)}
                className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </header>
            <p className="font-body text-body-md text-on-surface-variant bg-surface-container rounded-md p-gutter-sm">
              Salary changes take effect starting <strong>{nextMonthLabel}</strong>. Earlier months
              keep their recorded salary.
            </p>
            {salaryError && (
              <div
                role="alert"
                className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md"
              >
                {salaryError}
              </div>
            )}
            <form onSubmit={(e) => void handleSaveSalary(e)} className="flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-on-surface">
                  New monthly salary (₹)
                </span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={salaryRupees}
                  onChange={(e) => setSalaryRupees(e.target.value)}
                  className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
                />
              </label>
              <div className="flex justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  onClick={() => setSalaryModalOpen(false)}
                  className="min-h-[44px] px-gutter-md rounded-md bg-surface-container text-on-surface font-label text-label-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSalary}
                  className="min-h-[44px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                >
                  {savingSalary ? 'Saving...' : 'Save Salary'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Payment Modal */}
      {payModalOpen && (
        <div className="fixed inset-0 z-40 bg-on-surface/40 flex items-center justify-center p-gutter-md">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm p-gutter-lg flex flex-col gap-gutter-md"
          >
            <header className="flex items-center justify-between">
              <h2 className="font-headline text-headline-sm text-on-surface">
                {editingPay ? 'Edit Salary Payment' : 'Record Salary Payment'}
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
