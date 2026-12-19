import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  formatBusinessDate,
  formatInr,
  formatIstDateTime,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  type BillDTO,
  type CustomerMilkEntriesResponse,
  type CustomerPaymentsResponse,
} from '@raithupaladairy/shared';
import CustomerLayout from '../components/CustomerLayout';
import { PaymentStatusChip } from '../components/PaymentStatusChip';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

export default function CustomerHomePage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(getIstMonth());
  const [milkData, setMilkData] = useState<CustomerMilkEntriesResponse | null>(null);
  const [bill, setBill] = useState<BillDTO | null>(null);
  const [payData, setPayData] = useState<CustomerPaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [m, b, p] = await Promise.all([
        apiFetch<CustomerMilkEntriesResponse>(
          `/customers/${user.id}/milk-entries?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<{ bill: BillDTO | null }>(
          `/customers/${user.id}/bills?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<CustomerPaymentsResponse>(
          `/customers/${user.id}/payments?month=${encodeURIComponent(month)}`,
        ),
      ]);
      setMilkData(m);
      setBill(b.bill);
      setPayData(p);
    } catch {
      // Non-fatal empty state
    } finally {
      setLoading(false);
    }
  }, [user, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const todayIst = getIstDate();
  const isCurrentMonth = month === getIstMonth();
  const todayEntries = (milkData?.entries ?? []).filter((e) => e.date === todayIst);
  const todayMorning = todayEntries.find((e) => e.session === 'morning')?.quantityMl ?? 0;
  const todayEvening = todayEntries.find((e) => e.session === 'evening')?.quantityMl ?? 0;
  const todayTotal = todayMorning + todayEvening;
  const distinctDaysCount = new Set((milkData?.entries ?? []).map((e) => e.date)).size;
  const monthLabel = formatMonthLabel(month);

  return (
    <CustomerLayout title="Home" month={month} onMonthChange={setMonth}>
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        {/* Greeting Banner */}
        <section className="bg-surface-container rounded-lg p-gutter-lg flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">
              Namaskaram, {user?.name}
            </span>
            <h2 className="font-headline text-headline-sm text-on-success-container">
              Fresh buffalo milk delivered daily
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Check your daily milk records, monthly bills, and payment receipts anytime.
            </p>
          </div>
          <Link
            to="/customer/milk"
            className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm shrink-0"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              calendar_month
            </span>
            <span>View Daily Milk</span>
          </Link>
        </section>

        {/* Summary Cards */}
        <section
          className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch"
          aria-label="Customer summary"
        >
          <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-sm">
            {isCurrentMonth ? (
              <>
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-md text-on-surface-variant">
                    Today&apos;s milk
                  </span>
                  {todayTotal > 0 && (
                    <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                      Delivered
                    </span>
                  )}
                </div>
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {loading ? '—' : formatLitres(todayTotal)}
                </span>
                <div className="flex items-center gap-gutter-md font-body text-body-md text-on-surface-variant tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <span className="material-symbols-outlined text-title-md text-accent" aria-hidden="true">
                      wb_sunny
                    </span>
                    {formatLitres(todayMorning)} Morning
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="material-symbols-outlined text-title-md text-on-surface-variant" aria-hidden="true">
                      dark_mode
                    </span>
                    {formatLitres(todayEvening)} Evening
                  </span>
                </div>
              </>
            ) : (
              <>
                <span className="font-label text-label-md text-on-surface-variant">
                  Days delivered ({monthLabel})
                </span>
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {loading ? '—' : `${distinctDaysCount} day${distinctDaysCount === 1 ? '' : 's'}`}
                </span>
                <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {milkData?.entries.length ?? 0} total session entries in {monthLabel}
                </span>
              </>
            )}
          </article>

          <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-on-surface-variant">
              Total this month ({monthLabel})
            </span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              {loading ? '—' : formatLitres(milkData?.totalMl ?? 0)}
            </span>
            <span className="font-body text-body-md text-on-surface-variant tabular-nums">
              {milkData?.pricePaisePerLitre != null
                ? `Rate: ${formatInr(milkData.pricePaisePerLitre)} / L · `
                : ''}
              {formatLitres(milkData?.morningMl ?? 0)} M, {formatLitres(milkData?.eveningMl ?? 0)} E
            </span>
          </article>

          <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <span className="font-label text-label-md text-on-surface-variant">
                Current bill ({monthLabel})
              </span>
              {bill && <PaymentStatusChip status={bill.paymentStatus} />}
            </div>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              {loading
                ? '—'
                : bill
                  ? bill.remainingForMonthPaise > 0
                    ? `${formatInr(bill.remainingForMonthPaise)} due`
                    : 'Paid in full'
                  : 'Not generated'}
            </span>
            <span className="font-body text-body-md text-on-surface-variant tabular-nums">
              {bill
                ? `Total ${formatInr(bill.finalAmountPaise)} · Paid ${formatInr(bill.paidForMonthPaise)}`
                : `No bill generated yet for ${monthLabel}.`}
            </span>
          </article>
        </section>

        {/* Recent Milk Deliveries & Ledger Summary */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-lg items-start">
          <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-on-surface">
                Milk Deliveries · {monthLabel}
              </h2>
              <Link to="/customer/milk" className="font-label text-label-md text-primary hover:underline">
                See all
              </Link>
            </header>

            {(milkData?.entries.length ?? 0) === 0 ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                No milk entries recorded for {monthLabel} yet.
              </p>
            ) : (
              <div className="divide-y divide-outline-variant">
                {milkData!.entries.slice(0, 5).map((entry) => (
                  <div
                    key={entry.id}
                    className="px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md"
                  >
                    <div className="flex items-center gap-gutter-sm">
                      <span
                        className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${
                          entry.session === 'morning'
                            ? 'bg-accent-container text-on-accent-container'
                            : 'bg-surface-container text-on-surface'
                        }`}
                      >
                        <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                          {entry.session === 'morning' ? 'wb_sunny' : 'dark_mode'}
                        </span>
                      </span>
                      <div>
                        <p className="font-label text-label-lg text-on-surface tabular-nums">
                          {formatBusinessDate(entry.date)} ·{' '}
                          {entry.session === 'morning' ? 'Morning' : 'Evening'}
                        </p>
                        <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                          {formatIstDateTime(entry.createdAt)}
                        </p>
                      </div>
                    </div>
                    <span className="font-headline text-title-md text-on-surface tabular-nums whitespace-nowrap">
                      {formatLitres(entry.quantityMl)}
                      {entry.amountPaise !== null ? ` · ${formatInr(entry.amountPaise)}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-title-lg text-on-surface">
                Overall Account Balance
              </h2>
              <Link to="/customer/bills" className="font-label text-label-md text-primary hover:underline">
                Bills &amp; Receipts
              </Link>
            </div>
            <p
              className={`font-headline text-headline-lg tabular-nums ${
                payData && payData.ledger.duePaise > 0
                  ? 'text-error'
                  : 'text-on-success-container'
              }`}
            >
              {payData
                ? payData.ledger.advancePaise > 0
                  ? `${formatInr(payData.ledger.advancePaise)} advance`
                  : `${formatInr(payData.ledger.duePaise)} due`
                : '₹0'}
            </p>
            <p className="font-body text-body-md text-on-surface-variant">
              Any overpayment automatically stays as an advance and reduces your next monthly bill.
            </p>
          </section>
        </div>
      </main>
    </CustomerLayout>
  );
}
