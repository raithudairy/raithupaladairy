import { useCallback, useEffect, useState } from 'react';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type BillDTO,
  type CustomerMilkEntriesResponse,
  type CustomerPaymentsResponse,
  type PaymentMethod,
  type ReceiptDTO,
} from '@raithupaladairy/shared';
import CustomerLayout from '../components/CustomerLayout';
import { PaymentStatusChip } from '../components/PaymentStatusChip';
import ReceiptModal from '../components/ReceiptModal';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch, downloadAuthorizedFile } from '../lib/api';

const METHOD_LABEL_KEYS: Record<PaymentMethod, 'methodCash' | 'methodUpi' | 'methodBank' | 'methodOther'> = {
  cash: 'methodCash',
  upi: 'methodUpi',
  bank: 'methodBank',
  other: 'methodOther',
};

export default function CustomerBillsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [bills, setBills] = useState<BillDTO[]>([]);
  const [selectedBill, setSelectedBill] = useState<BillDTO | null>(null);
  const [monthMilk, setMonthMilk] = useState<CustomerMilkEntriesResponse | null>(null);
  const [payData, setPayData] = useState<CustomerPaymentsResponse | null>(null);
  const [receipt, setReceipt] = useState<ReceiptDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [billRes, payRes, milkRes] = await Promise.all([
        apiFetch<{ bill: BillDTO | null; bills: BillDTO[] }>(
          `/customers/${user.id}/bills?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<CustomerPaymentsResponse>(
          `/customers/${user.id}/payments?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<CustomerMilkEntriesResponse>(
          `/customers/${user.id}/milk-entries?month=${encodeURIComponent(month)}`,
        ),
      ]);
      setBills(billRes.bills);
      setSelectedBill(billRes.bill);
      setPayData(payRes);
      setMonthMilk(milkRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('failedLoadBills'));
    } finally {
      setLoading(false);
    }
  }, [user, month, t]);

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
      setError(err instanceof ApiError ? err.message : t('failedDownloadPdf'));
    }
  };

  const openReceipt = async (paymentId: string) => {
    try {
      const res = await apiFetch<{ receipt: ReceiptDTO }>(
        `/customer-payments/${paymentId}/receipt`,
      );
      setReceipt(res.receipt);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('failedOpenReceipt'));
    }
  };

  const ledger = payData?.ledger;
  const monthLabel = formatMonthLabel(month);

  return (
    <CustomerLayout title={t('billsTitle')} month={month} onMonthChange={setMonth}>
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        {/* Overall Account Balance Banner */}
        <section className="bg-surface-container rounded-lg p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">
              {ledger && ledger.advancePaise > 0
                ? t('totalAdvanceAvail')
                : t('totalBalanceDue')}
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
              {t('billsAdvanceHint')}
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
              <span>{t('downloadPdf')} ({monthLabel})</span>
            </button>
          )}
        </section>

        {error && (
          <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md">
            {error}
          </div>
        )}

        {/* Selected Month Bill Breakdown (always reflects selected top-bar month) */}
        {loading ? (
          <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm font-body text-body-md text-on-surface-variant">
            {t('commonLoading')} ({monthLabel})
          </section>
        ) : selectedBill ? (
          <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-col gap-0.5">
                <h2 className="font-headline text-title-lg text-on-surface">
                  {monthLabel} · {t('billSummary')}
                </h2>
                <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                  {t('rateLabel')}: {formatInr(selectedBill.priceSnapshotPaise)} {t('ratePerLitre')}
                </span>
              </div>
              <PaymentStatusChip status={selectedBill.paymentStatus} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-md text-body-md tabular-nums">
              <div>
                <span className="block text-on-surface-variant text-label-sm">{t('totalThisMonth')}</span>
                <span className="font-headline text-title-md text-on-surface">
                  {formatLitres(selectedBill.totalMl)}
                </span>
              </div>
              <div>
                <span className="block text-on-surface-variant text-label-sm">{t('pricePerLitre')}</span>
                <span className="font-headline text-title-md text-on-surface">
                  {formatInr(selectedBill.priceSnapshotPaise)}
                </span>
              </div>
              <div>
                <span className="block text-on-surface-variant text-label-sm">{t('milkCharges')}</span>
                <span className="font-headline text-title-md text-on-surface">
                  {formatInr(selectedBill.milkChargesPaise)}
                </span>
              </div>
              <div>
                <span className="block text-on-surface-variant text-label-sm">{t('previousDue')}</span>
                <span className="font-headline text-title-md text-on-surface">
                  {formatInr(selectedBill.previousDuePaise)}
                </span>
              </div>
              <div>
                <span className="block text-on-surface-variant text-label-sm">{t('advanceApplied')}</span>
                <span className="font-headline text-title-md text-primary">
                  - {formatInr(selectedBill.advanceAppliedPaise)}
                </span>
              </div>
              <div>
                <span className="block text-on-surface-variant text-label-sm">{t('finalAmount')}</span>
                <span className="font-headline text-title-md text-on-surface">
                  {formatInr(selectedBill.finalAmountPaise)}
                </span>
              </div>
            </div>
          </section>
        ) : (
          <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-title-lg text-on-surface">
                  {t('noBillGeneratedYetFor')} {monthLabel}
                </h2>
                <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {t('milkRecordedIn')} {monthLabel}: {formatLitres(monthMilk?.totalMl ?? 0)} (
                  {formatLitres(monthMilk?.morningMl ?? 0)} {t('morning')} ·{' '}
                  {formatLitres(monthMilk?.eveningMl ?? 0)} {t('evening')})
                  {monthMilk?.pricePaisePerLitre != null
                    ? ` · ${t('rateLabel')} ${formatInr(monthMilk.pricePaisePerLitre)} ${t('ratePerLitre')}`
                    : ''}
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm whitespace-nowrap">
                {t('noBillYet')}
              </span>
            </div>

            {(monthMilk?.entries.length ?? 0) === 0 ? (
              <p className="font-body text-body-md text-on-surface-variant">
                {t('noEntriesFor')} {monthLabel}.
              </p>
            ) : (
              <div className="border border-outline-variant rounded-md divide-y divide-outline-variant">
                {monthMilk!.entries.map((e) => (
                  <div
                    key={e.id}
                    className="px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm text-body-md tabular-nums"
                  >
                    <span className="text-on-surface">
                      {formatBusinessDate(e.date)} ·{' '}
                      {e.session === 'morning' ? t('morning') : t('evening')}
                    </span>
                    <span className="font-label text-label-md text-on-surface">
                      {formatLitres(e.quantityMl)}
                      {e.amountPaise !== null ? ` · ${formatInr(e.amountPaise)}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* All Bills & Selected Month Payment Receipts */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-lg items-start">
          <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-outline-variant">
              <h2 className="font-headline text-title-lg text-on-surface">{t('allBills')}</h2>
            </header>

            {loading ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                {t('loadingBills')}
              </p>
            ) : bills.length === 0 ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                {t('noBillsYet')}
              </p>
            ) : (
              <div className="divide-y divide-outline-variant">
                {bills.map((b) => {
                  const isSelected = b.month === month;
                  return (
                    <div
                      key={b.id}
                      className={`p-gutter-lg flex items-center justify-between gap-gutter-md ${
                        isSelected ? 'bg-success-container/40 border-l-4 border-primary' : ''
                      }`}
                    >
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-gutter-xs">
                          <button
                            type="button"
                            onClick={() => setMonth(b.month)}
                            className="text-left font-headline text-title-md text-on-surface hover:text-primary tabular-nums"
                          >
                            {formatMonthLabel(b.month)}
                          </button>
                          {isSelected && (
                            <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary font-label text-label-sm">
                              {t('selected')}
                            </span>
                          )}
                        </div>
                        <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                          {formatLitres(b.totalMl)} · {t('paidLabel')} {formatInr(b.paidForMonthPaise)} · {t('due')}{' '}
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
                          <span>{t('downloadPdf')}</span>
                        </button>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="font-headline text-title-md text-on-surface tabular-nums">
                          {formatInr(b.finalAmountPaise)}
                        </span>
                        <PaymentStatusChip status={b.paymentStatus} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-title-lg text-on-surface">
                {t('paymentReceipts')} · {monthLabel}
              </h2>
              <span className="font-body text-label-sm text-on-surface-variant">{t('viewOnly')}</span>
            </header>

            {loading ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                {t('loadingPayments')}
              </p>
            ) : (payData?.payments.length ?? 0) === 0 ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                {t('noPaymentsYetFor')} {monthLabel}.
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
                        {formatBusinessDate(p.paidOn)} · {t(METHOD_LABEL_KEYS[p.method])}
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
                        {t('viewReceipt')}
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
