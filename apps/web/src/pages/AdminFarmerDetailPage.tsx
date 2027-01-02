import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  buildWhatsAppFarmerStatementMessage,
  buildWhatsAppUrl,
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getDaysInMonth,
  getIstDate,
  getIstMonth,
  isFutureIstDate,
  paiseToRupees,
  rupeesToPaise,
  shiftMonth,
  type FarmerDetailResponse,
  type FarmerPaymentDTO,
  type FarmerSupplyDTO,
  type FarmerSupplyResponse,
  type MilkSession,
  getInitials,
  type PaymentMethod,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch, downloadAuthorizedFile } from '../lib/api';

const MIN_SUPPLY_MONTH = '2020-01';
const FARMER_PRICE_PRESETS = ['60', '70', '80', '90', '100'] as const;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank Transfer',
  other: 'Other',
};

export default function AdminFarmerDetailPage() {
  const { t } = useLanguage();
  const { farmerId } = useParams<{ farmerId: string }>();
  const [month, setMonth] = useState(getIstMonth());
  const [data, setData] = useState<FarmerDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Supply modal (multi-day calendar for Add, single date for Edit)
  const [supplyModalOpen, setSupplyModalOpen] = useState(false);
  const [editingSupply, setEditingSupply] = useState<FarmerSupplyDTO | null>(null);
  const [supDate, setSupDate] = useState(getIstDate());
  const [supCalMonth, setSupCalMonth] = useState(getIstMonth());
  const [supCalEntries, setSupCalEntries] = useState<FarmerSupplyDTO[]>([]);
  const [supCalLoading, setSupCalLoading] = useState(false);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [supSession, setSupSession] = useState<MilkSession>('morning');
  const [supLitres, setSupLitres] = useState('');
  const [supThermo, setSupThermo] = useState('');
  const [supLacto, setSupLacto] = useState('');
  const [supPriceRupees, setSupPriceRupees] = useState('60');
  const [supError, setSupError] = useState<string | null>(null);
  const [savingSupply, setSavingSupply] = useState(false);
  const currentIstMonth = getIstMonth();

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

  const loadDialogSupply = useCallback(
    async (targetMonth: string) => {
      if (!farmerId) return;
      setSupCalLoading(true);
      try {
        const res = await apiFetch<FarmerSupplyResponse>(
          `/farmers/${farmerId}/supply?month=${encodeURIComponent(targetMonth)}`,
        );
        setSupCalEntries(res.entries);
      } catch {
        setSupCalEntries([]);
      } finally {
        setSupCalLoading(false);
      }
    },
    [farmerId],
  );

  const changeDialogMonth = (delta: number) => {
    const next = shiftMonth(supCalMonth, delta);
    if (next < MIN_SUPPLY_MONTH || next > currentIstMonth) return;
    setSupCalMonth(next);
    setSelectedDates([]);
    void loadDialogSupply(next);
  };

  const toggleDate = (dateStr: string) => {
    setSelectedDates((prev) =>
      prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr].sort(),
    );
  };

  const calendarDays = useMemo(() => getDaysInMonth(supCalMonth), [supCalMonth]);
  const leadingBlankCount = useMemo(() => {
    const first = `${supCalMonth}-01`;
    return new Date(`${first}T00:00:00+05:30`).getUTCDay();
  }, [supCalMonth]);
  const takenEntriesByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of supCalEntries) {
      if (e.session === supSession) {
        map.set(e.date, (map.get(e.date) ?? 0) + e.quantityMl);
      }
    }
    return map;
  }, [supCalEntries, supSession]);

  const openAddSupply = () => {
    const initialMonth = month <= currentIstMonth ? month : currentIstMonth;
    setEditingSupply(null);
    setSupDate(getIstDate());
    setSupCalMonth(initialMonth);
    setSelectedDates([]);
    setSupSession('morning');
    setSupLitres('');
    setSupThermo('');
    setSupLacto('');
    setSupPriceRupees('60');
    setSupError(null);
    setSupplyModalOpen(true);
    void loadDialogSupply(initialMonth);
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

    const litresRaw = supLitres.trim();
    const thermoRaw = supThermo.trim();
    const lactoRaw = supLacto.trim();
    const priceRaw = supPriceRupees.trim();

    const quantityMl = litresRaw ? Math.round(Number(litresRaw) * 1000) : NaN;
    const thermometer = thermoRaw ? Number(thermoRaw) : NaN;
    const lactometer = lactoRaw ? Number(lactoRaw) : NaN;
    const pricePaisePerLitre = priceRaw ? rupeesToPaise(Number(priceRaw)) : NaN;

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
    if (!editingSupply && selectedDates.length === 0) {
      setSupError('Select at least one day on the calendar.');
      return;
    }

    setSavingSupply(true);
    try {
      if (editingSupply) {
        await apiFetch(`/admin/farmer-supply/${editingSupply.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            date: supDate,
            session: supSession,
            quantityMl,
            thermometer,
            lactometer,
            pricePaisePerLitre,
          }),
        });
        showToast(true, 'Supply entry updated.');
      } else {
        await apiFetch(`/admin/farmers/${farmerId}/supply/bulk`, {
          method: 'POST',
          body: JSON.stringify({
            dates: selectedDates,
            session: supSession,
            quantityMl,
            thermometer,
            lactometer,
            pricePaisePerLitre,
          }),
        });
        showToast(
          true,
          `Milk supply recorded for ${selectedDates.length} day${selectedDates.length === 1 ? '' : 's'} and farmer notified.`,
        );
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
          to="/admin/people?section=shop&tab=farmers&role=farmer"
          className="self-start inline-flex items-center gap-gutter-xs font-label text-label-md text-on-surface-variant hover:text-primary"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            arrow_back
          </span>
          <span>{t('backToFarmers')}</span>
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
              <span>{t('addSupplyBtn')}</span>
            </button>
            <button
              type="button"
              onClick={openAddPayment}
              className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg hover:bg-success-container"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                payments
              </span>
              <span>{t('addPaymentBtn')}</span>
            </button>
            {farmer && (
              <button
                type="button"
                onClick={() => {
                  void downloadAuthorizedFile(
                    `/farmers/${farmer.id}/slip/pdf?month=${encodeURIComponent(month)}`,
                    `${farmer.name}-Slip-${month}.pdf`,
                  ).catch((err) => {
                    setToast({
                      ok: false,
                      text: err instanceof ApiError ? err.message : 'Could not download slip PDF',
                    });
                  });
                }}
                className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:border-primary"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  download
                </span>
                <span>Slip PDF</span>
              </button>
            )}
            {farmer && (() => {
              const entries = data?.supply ?? [];
              let morningMl = 0;
              let eveningMl = 0;
              let lactoSum = 0;
              for (const s of entries) {
                if (s.session === 'morning') morningMl += s.quantityMl;
                else eveningMl += s.quantityMl;
                lactoSum += s.lactometer;
              }
              const waUrl = buildWhatsAppUrl(
                farmer.phone,
                buildWhatsAppFarmerStatementMessage({
                  farmerName: farmer.name,
                  month,
                  totalMl: data?.summary.totalMl ?? 0,
                  morningMl,
                  eveningMl,
                  avgLactometer: entries.length > 0 ? lactoSum / entries.length : null,
                  earnedPaise: data?.summary.earnedPaise ?? 0,
                  paidPaise: data?.summary.paidPaise ?? 0,
                  remainingPaise: data?.summary.remainingPaise ?? 0,
                }),
              );
              if (!waUrl) return null;
              return (
                <button
                  type="button"
                  onClick={() => {
                    void downloadAuthorizedFile(
                      `/farmers/${farmer.id}/slip/pdf?month=${encodeURIComponent(month)}`,
                      `${farmer.name}-Slip-${month}.pdf`,
                    ).catch((err) => {
                      setToast({
                        ok: false,
                        text: err instanceof ApiError ? err.message : 'Could not download slip PDF',
                      });
                    });
                    window.open(waUrl, '_blank', 'noopener,noreferrer');
                  }}
                  className="inline-flex items-center gap-gutter-xs min-h-[48px] px-gutter-md py-3 rounded-md bg-success-container text-on-success-container border border-primary/20 font-label text-label-md hover:opacity-90"
                >
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    chat
                  </span>
                  <span>WhatsApp Slip</span>
                </button>
              );
            })()}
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
                Lactometer &amp; Thermometer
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
                          {entry.lactometer} CLR · {entry.thermometer}°C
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
        <div
          className="fixed inset-0 z-40 bg-on-surface/40 flex items-center justify-center p-gutter-md overflow-y-auto"
          onClick={() => setSupplyModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-lg border border-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <h2 className="font-headline text-headline-sm text-on-surface">
                  {editingSupply ? 'Edit Milk Supply' : t('addSupplyBtn')}
                </h2>
                {!editingSupply && (
                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    <span className="font-body text-label-md text-on-surface-variant">
                      {farmer?.name} · {formatMonthLabel(supCalMonth, true)}
                    </span>
                    <div className="inline-flex items-center gap-0.5 min-h-[36px] px-1 rounded-full bg-surface-container border border-outline-variant">
                      <button
                        type="button"
                        disabled={supCalMonth <= MIN_SUPPLY_MONTH || supCalLoading}
                        aria-label={t('prevMonth')}
                        onClick={() => changeDialogMonth(-1)}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          chevron_left
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={supCalMonth >= currentIstMonth || supCalLoading}
                        aria-label={t('nextMonth')}
                        onClick={() => changeDialogMonth(1)}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          chevron_right
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label={t('commonClose')}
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
              {editingSupply ? (
                <div className="grid grid-cols-2 gap-gutter-sm">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface">{t('dateLabel')}</span>
                    <input
                      type="date"
                      max={getIstDate()}
                      value={supDate}
                      onChange={(e) => setSupDate(e.target.value)}
                      className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface">{t('sessionLabel')}</span>
                    <select
                      value={supSession}
                      onChange={(e) => setSupSession(e.target.value as MilkSession)}
                      className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest"
                    >
                      <option value="morning">{t('morning')}</option>
                      <option value="evening">{t('evening')}</option>
                    </select>
                  </label>
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">{t('sessionLabel')}</span>
                  <div className="grid grid-cols-2 gap-gutter-sm">
                    {(['morning', 'evening'] as MilkSession[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setSupSession(s);
                          setSelectedDates([]);
                        }}
                        className={
                          supSession === s
                            ? 'min-h-[44px] px-gutter-md py-2 rounded-md bg-primary text-on-primary font-label text-label-md flex items-center justify-center gap-gutter-xs'
                            : 'min-h-[44px] px-gutter-md py-2 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-md flex items-center justify-center gap-gutter-xs'
                        }
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          {s === 'morning' ? 'wb_sunny' : 'dark_mode'}
                        </span>
                        <span>{s === 'morning' ? t('morning') : t('evening')}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!editingSupply && (
                <div className="flex flex-col gap-gutter-xs pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-label text-label-md text-on-surface">
                      Pick days ({selectedDates.length} selected)
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const avail = calendarDays.filter(
                            (d) => !isFutureIstDate(d) && !takenEntriesByDate.has(d),
                          );
                          setSelectedDates(avail);
                        }}
                        className="px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm hover:opacity-90"
                      >
                        All Past Days
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const avail = calendarDays.filter(
                            (d) => !isFutureIstDate(d) && !takenEntriesByDate.has(d),
                          );
                          setSelectedDates(avail.filter((_, idx) => idx % 2 === 0));
                        }}
                        className="px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm hover:opacity-90"
                      >
                        Alternate Days
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDates([])}
                        className="px-2.5 py-1 rounded-full bg-surface-container border border-outline-variant text-error font-label text-label-sm"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <span className="font-body text-label-sm text-on-surface-variant">
                    {supCalLoading ? t('commonLoading') : 'Taken & future days disabled'}
                  </span>
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {WEEKDAYS.map((w) => (
                      <span key={w} className="font-label text-label-sm text-on-surface-variant py-1">
                        {w}
                      </span>
                    ))}
                    {Array.from({ length: leadingBlankCount }).map((_, idx) => (
                      <span key={`blank-${idx}`} />
                    ))}
                    {calendarDays.map((dateStr) => {
                      const dayNum = Number(dateStr.slice(-2));
                      const isFuture = isFutureIstDate(dateStr);
                      const takenMl = takenEntriesByDate.get(dateStr);
                      const isTaken = takenMl !== undefined;
                      const isSelected = selectedDates.includes(dateStr);
                      const disabled = isFuture || isTaken;
                      const takenLabel = isTaken ? formatLitres(takenMl) : '';
                      return (
                        <button
                          key={dateStr}
                          type="button"
                          disabled={disabled}
                          onClick={() => toggleDate(dateStr)}
                          title={
                            isTaken
                              ? `Already recorded: ${takenLabel}`
                              : isFuture
                                ? 'Future date blocked'
                                : dateStr
                          }
                          className={`min-h-[46px] px-0.5 py-1 rounded-md font-label text-label-sm tabular-nums transition-colors flex flex-col items-center justify-center leading-tight ${
                            isSelected
                              ? 'bg-primary text-on-primary'
                              : isTaken
                                ? 'bg-success-container/70 text-on-success-container border border-primary/20 cursor-not-allowed'
                                : isFuture
                                  ? 'bg-surface-container-low text-outline cursor-not-allowed'
                                  : 'bg-surface-container text-on-surface border border-outline-variant hover:border-primary'
                          }`}
                        >
                          <span>{dayNum}</span>
                          {isTaken && (
                            <span className="text-[10px] font-medium leading-none mt-0.5 opacity-90 whitespace-nowrap">
                              {takenLabel}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">{t('quantityLabel')} (L)</span>
                  <input
                    type="number"
                    step="0.05"
                    min="0.05"
                    placeholder="e.g. 10"
                    value={supLitres}
                    onChange={(e) => setSupLitres(e.target.value)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest placeholder:text-outline tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">{t('pricePerLitre')} (₹)</span>
                  <select
                    value={supPriceRupees}
                    onChange={(e) => setSupPriceRupees(e.target.value)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
                  >
                    {!FARMER_PRICE_PRESETS.includes(
                      supPriceRupees as (typeof FARMER_PRICE_PRESETS)[number],
                    ) &&
                      supPriceRupees.trim() !== '' && (
                        <option value={supPriceRupees}>₹{supPriceRupees}</option>
                      )}
                    {FARMER_PRICE_PRESETS.map((price) => (
                      <option key={price} value={price}>
                        ₹{price}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">
                    {t('lactometerLabel')} (CLR)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    placeholder="e.g. 28"
                    value={supLacto}
                    onChange={(e) => setSupLacto(e.target.value)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest placeholder:text-outline tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">
                    {t('tempLabel')} (°C)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="e.g. 37"
                    value={supThermo}
                    onChange={(e) => setSupThermo(e.target.value)}
                    className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest placeholder:text-outline tabular-nums"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  onClick={() => setSupplyModalOpen(false)}
                  className="min-h-[44px] px-gutter-md rounded-md bg-surface-container text-on-surface font-label text-label-md"
                >
                  {t('commonCancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingSupply}
                  className="min-h-[44px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                >
                  {savingSupply
                    ? t('commonSaving')
                    : editingSupply
                      ? t('commonSave')
                      : `${t('commonSave')} (${selectedDates.length})`}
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
