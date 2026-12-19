import { useCallback, useEffect, useState } from 'react';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type BillDTO,
  type CustomerPaymentsResponse,
  type PaymentMethod,
  type ReceiptDTO,
} from '@raithupaladairy/shared';
import CustomerLayout from '../components/CustomerLayout';
import { PaymentStatusChip } from '../components/PaymentStatusChip';
import ReceiptModal from '../components/ReceiptModal';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiFetch, downloadAuthorizedFile } from '../lib/api';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank',
  other: 'Other',
};

export default function CustomerBillsPage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(getIstMonth());
  const [bills, setBills] = useState<BillDTO[]>([]);
  const [selectedBill, setSelectedBill] = useState<BillDTO | null>(null);
  const [payData, setPayData] = useState<CustomerPaymentsResponse | null>(null);
  const [receipt, setReceipt] = useState<ReceiptDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [billRes, payRes] = await Promise.all([
        apiFetch<{ bill: BillDTO | null; bills: BillDTO[] }>(
          `/customers/${user.id}/bills?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<CustomerPaymentsResponse>(
          `/customers/${user.id}/payments?month=${encodeURIComponent(month)}`,
        ),
      ]);
      setBills(billRes.bills);
      setSelectedBill(billRes.bill);
      setPayData(payRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load bills and payments');
    } finally {
      setLoading(false);
    }
  }, [user, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDownloadBillPdf = async (b: BillDTO) => {
    try {
      await downloadAuthorizedFile(
        `/bills/${b.id}/pdf`,
        `${user?.name ?? 'Bill'}-${b.month}.pdf`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not download bill PDF');
    }
  };

  const openReceipt = async (paymentId: string) => {
    try {
      const res = await apiFetch<{ receipt: ReceiptDTO }>(
        `/customer-payments/${paymentId}/receipt`,
      );
      setReceipt(res.receipt);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not open receipt');
    }
  };

  const ledger = payData?.ledger;

  return (
    <CustomerLayout title="Bills & Payments" month={month} onMonthChange={setMonth}>
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        {/* Current Balance Banner */}
        <section className="bg-surface-container rounded-lg p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">
              {ledger && ledger.advancePaise > 0 ? 'Advance available' : 'Total balance due'}
            </span>
            <span
              className={`font-headline text-headline-lg tabular-nums ${
                ledger && ledger.duePaise > 0 ? 'text-error' : 'text-on-success-container'
              }`}
            >
              {ledger
                ? ledger.advancePaise > 0
                  ? formatInr(ledger.advancePaise)
                  : formatInr(ledger.duePaise)
                : '₹0'}
            </span>
            <p className="font-body text-body-md text-on-surface-variant">
              Overpayments stay as an advance and reduce your next bill automatically.
            </p>
          </div>
          {selectedBill && (
            <button
              type="button"
              onClick={() => void handleDownloadBillPdf(selectedBill)}
              className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm shrink-0"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                download
              </span>
              <span>Download {formatMonthLabel(selectedBill.month)} PDF</span>
            </button>
          )}
        </section>

        {error && (
          <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md">
            {error}
          </div>
        )}

        {/* Selected Month Bill Breakdown */}
        {selectedBill && (
          <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-on-surface">
                {formatMonthLabel(selectedBill.month, true)} Bill Summary
              </h2>
              <PaymentStatusChip status={selectedBill.paymentStatus} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-gutter-md text-body-md tabular-nums">
              <div>
                <span className="block text-on-surface-variant text-label-sm">Total Milk</span>
                <span className="font-headline text-title-md text-on-surface">
                  {formatLitres(selectedBill.totalMl)}
                </span>
              </div>
              <div>
                <span className="block text-on-surface-variant text-label-sm">Milk Charges</span>
                <span className="font-headline text-title-md text-on-surface">
                  {formatInr(selectedBill.milkChargesPaise)}
                </span>
              </div>
              <div>
                <span className="block text-on-surface-variant text-label-sm">Previous Due</span>
                <span className="font-headline text-title-md text-on-surface">
                  {formatInr(selectedBill.previousDuePaise)}
                </span>
              </div>
              <div>
                <span className="block text-on-surface-variant text-label-sm">Advance Applied</span>
                <span className="font-headline text-title-md text-primary">
                  - {formatInr(selectedBill.advanceAppliedPaise)}
                </span>
              </div>
              <div>
                <span className="block text-on-surface-variant text-label-sm">Final Amount</span>
                <span className="font-headline text-title-md text-on-surface">
                  {formatInr(selectedBill.finalAmountPaise)}
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Monthly Bills & Payment Receipts */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-lg items-start">
          <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-outline-variant">
              <h2 className="font-headline text-title-lg text-on-surface">Monthly Bills</h2>
            </header>

            {loading ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                Loading bills...
              </p>
            ) : bills.length === 0 ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                No bills generated yet.
              </p>
            ) : (
              <div className="divide-y divide-outline-variant">
                {bills.map((b) => (
                  <div
                    key={b.id}
                    className="p-gutter-lg flex items-center justify-between gap-gutter-md"
                  >
                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        onClick={() => setMonth(b.month)}
                        className="text-left font-headline text-title-md text-on-surface hover:text-primary tabular-nums"
                      >
                        {formatMonthLabel(b.month)}
                      </button>
                      <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                        {formatLitres(b.totalMl)} · Paid {formatInr(b.paidForMonthPaise)} · Due{' '}
                        {formatInr(b.remainingForMonthPaise)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDownloadBillPdf(b)}
                        className="self-start inline-flex items-center gap-1 font-label text-label-sm text-primary hover:underline pt-1"
                      >
                        <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                          download
                        </span>
                        <span>Download PDF</span>
                      </button>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="font-headline text-title-md text-on-surface tabular-nums">
                        {formatInr(b.finalAmountPaise)}
                      </span>
                      <PaymentStatusChip status={b.paymentStatus} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-title-lg text-on-surface">
                Payment Receipts · {formatMonthLabel(month)}
              </h2>
              <span className="font-body text-label-sm text-on-surface-variant">View only</span>
            </header>

            {loading ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                Loading payments...
              </p>
            ) : (payData?.payments.length ?? 0) === 0 ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                No payments recorded for {formatMonthLabel(month, true)}.
              </p>
            ) : (
              <div className="divide-y divide-outline-variant">
                {payData!.payments.map((p) => (
                  <div
                    key={p.id}
                    className="p-gutter-lg flex items-center justify-between gap-gutter-md"
                  >
                    <div>
                      <p className="font-headline text-title-md text-on-surface tabular-nums">
                        {formatBusinessDate(p.paidOn)} · {METHOD_LABELS[p.method]}
                      </p>
                      <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                        {p.receiptNumber}
                        {p.reference ? ` · ${p.reference}` : ''}
                      </p>
                      <button
                        type="button"
                        onClick={() => void openReceipt(p.id)}
                        className="font-label text-label-sm text-primary hover:underline mt-1"
                      >
                        View receipt
                      </button>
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
      </main>

      {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}
    </CustomerLayout>
  );
}
