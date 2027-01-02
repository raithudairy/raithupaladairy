import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  DELIVERY_SCHEDULES,
  MILK_QUICK_QUANTITIES_ML,
  buildWhatsAppBillMessage,
  buildWhatsAppPaymentReminderMessage,
  buildWhatsAppUrl,
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatIstDateTime,
  formatLitres,
  formatMonthLabel,
  getDaysInMonth,
  getIstDate,
  getIstMonth,
  isFutureIstDate,
  paiseToRupees,
  rupeesToPaise,
  shiftMonth,
  type BillDTO,
  type CustomerMilkEntriesResponse,
  type CustomerPaymentDTO,
  type CustomerPaymentsResponse,
  type DeliverySchedule,
  type MilkEntryDTO,
  type MilkSession,
  type PaymentMethod,
  type PersonSummary,
  type ReceiptDTO,
  getInitials,
  type RegenerateBillResponse,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import OpeningBalanceCard from '../components/OpeningBalanceCard';
import { PaymentStatusChip } from '../components/PaymentStatusChip';
import { useLanguage } from '../context/LanguageContext';
import ReceiptModal from '../components/ReceiptModal';
import { ApiError, apiFetch, downloadAuthorizedFile } from '../lib/api';

const MIN_MILK_MONTH = '2020-01';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank',
  other: 'Other',
};

export default function AdminCustomerDetailPage() {
  const { t } = useLanguage();
  const { customerId } = useParams<{ customerId: string }>();
  const [month, setMonth] = useState(getIstMonth());

  const [person, setPerson] = useState<PersonSummary | null>(null);
  const [milkData, setMilkData] = useState<CustomerMilkEntriesResponse | null>(null);
  const [bill, setBill] = useState<BillDTO | null>(null);
  const [allBills, setAllBills] = useState<BillDTO[]>([]);
  const [payData, setPayData] = useState<CustomerPaymentsResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Add Milk Dialog (multi-day calendar + additive quantity builder)
  const [addMilkOpen, setAddMilkOpen] = useState(false);
  const [addMilkMonth, setAddMilkMonth] = useState(getIstMonth());
  const [addMilkEntries, setAddMilkEntries] = useState<MilkEntryDTO[]>([]);
  const [addMilkEntriesLoading, setAddMilkEntriesLoading] = useState(false);
  const [milkSession, setMilkSession] = useState<MilkSession>('morning');
  const [quantityMl, setQuantityMl] = useState<number>(0);
  const [bulkLitresInput, setBulkLitresInput] = useState<string>('');
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [addMilkError, setAddMilkError] = useState<string | null>(null);
  const [savingMilk, setSavingMilk] = useState(false);
  const [billRegenNote, setBillRegenNote] = useState<string | null>(null);

  // Edit / Delete Milk Entry
  const [editEntry, setEditEntry] = useState<MilkEntryDTO | null>(null);
  const [editQtyMl, setEditQtyMl] = useState<number>(1000);
  const [editSession, setEditSession] = useState<MilkSession>('morning');
  const [deleteEntryTarget, setDeleteEntryTarget] = useState<MilkEntryDTO | null>(null);

  // Regenerate warning modal
  const [regenWarning, setRegenWarning] = useState<string[] | null>(null);

  // Add / Edit / Delete Payment
  const [addPayOpen, setAddPayOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<CustomerPaymentDTO | null>(null);
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [payDate, setPayDate] = useState(getIstDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi');
  const [payRef, setPayRef] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [savingPay, setSavingPay] = useState(false);
  const [deletePayTarget, setDeletePayTarget] = useState<CustomerPaymentDTO | null>(null);

  // Receipt modal
  const [receipt, setReceipt] = useState<ReceiptDTO | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [customerCodeInput, setCustomerCodeInput] = useState('');
  const [savingCode, setSavingCode] = useState(false);
  const [customPriceInput, setCustomPriceInput] = useState('');
  const [savingCustomPrice, setSavingCustomPrice] = useState(false);
  const isBulkCustomer = person?.customerType === 'bulk';

  useEffect(() => {
    setCustomerCodeInput(person?.customerCode ?? '');
  }, [person?.id, person?.customerCode]);

  useEffect(() => {
    setCustomPriceInput(
      person?.customPricePaisePerLitre != null
        ? String(person.customPricePaisePerLitre / 100)
        : '',
    );
  }, [person?.id, person?.customPricePaisePerLitre]);

  const handleSaveCustomPrice = async () => {
    if (!person || savingCustomPrice || !isBulkCustomer) return;
    const priceNum = Number(customPriceInput);
    if (!Number.isFinite(priceNum) || priceNum < 1 || priceNum > 500) {
      showToast('Enter a valid custom price per litre (₹1 to ₹500).', true);
      return;
    }
    setSavingCustomPrice(true);
    try {
      const res = await apiFetch<{ person: PersonSummary }>(`/admin/people/${person.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ customPricePaisePerLitre: rupeesToPaise(priceNum) }),
      });
      setPerson(res.person);
      showToast(t('customPriceUpdatedMsg'));
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update custom price.', true);
    } finally {
      setSavingCustomPrice(false);
    }
  };

  const handleSaveCustomerCode = async (override?: string | null) => {
    if (!person || savingCode) return;
    const raw = override !== undefined ? override : customerCodeInput;
    const normalized = raw === null ? null : raw.trim().toUpperCase() || null;
    if (normalized === (person.customerCode ?? null)) return;
    setSavingCode(true);
    try {
      const res = await apiFetch<{ person: PersonSummary }>(`/admin/people/${person.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ customerCode: normalized }),
      });
      setPerson(res.person);
      setCustomerCodeInput(res.person.customerCode ?? '');
      showToast(normalized ? t('customerIdUpdatedMsg') : t('customerIdClearedMsg'));
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update Customer ID', true);
    } finally {
      setSavingCode(false);
    }
  };

  const handleUpdateSchedule = async (next: DeliverySchedule) => {
    if (!person || savingSchedule || person.deliverySchedule === next) return;
    setSavingSchedule(true);
    try {
      const res = await apiFetch<{ person: PersonSummary }>(`/admin/people/${person.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ deliverySchedule: next }),
      });
      setPerson(res.person);
      showToast(t('scheduleUpdatedMsg'));
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update delivery session', true);
    } finally {
      setSavingSchedule(false);
    }
  };

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(
      () => setToast((prev) => (prev?.text === text ? null : prev)),
      isError ? 6000 : 4000,
    );
  }, []);

  const loadAll = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    setError(null);
    try {
      const [personRes, milkRes, billRes, payRes] = await Promise.all([
        apiFetch<{ person: PersonSummary }>(`/admin/people/${customerId}`),
        apiFetch<CustomerMilkEntriesResponse>(
          `/customers/${customerId}/milk-entries?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<{ bill: BillDTO | null; bills: BillDTO[] }>(
          `/customers/${customerId}/bills?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<CustomerPaymentsResponse>(
          `/customers/${customerId}/payments?month=${encodeURIComponent(month)}`,
        ),
      ]);
      setPerson(personRes.person);
      setMilkData(milkRes);
      setBill(billRes.bill);
      setAllBills(billRes.bills);
      setPayData(payRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load customer details');
    } finally {
      setLoading(false);
    }
  }, [customerId, month]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const currentIstMonth = getIstMonth();

  // Load taken entries whenever the dialog month changes
  const loadDialogMonthEntries = useCallback(
    async (targetMonth: string) => {
      if (!customerId) return;
      setAddMilkEntriesLoading(true);
      try {
        const res = await apiFetch<CustomerMilkEntriesResponse>(
          `/customers/${customerId}/milk-entries?month=${encodeURIComponent(targetMonth)}`,
        );
        setAddMilkEntries(res.entries);
      } catch (err) {
        setAddMilkError(
          err instanceof ApiError ? err.message : 'Failed to load entries for selected month',
        );
        setAddMilkEntries([]);
      } finally {
        setAddMilkEntriesLoading(false);
      }
    },
    [customerId],
  );

  const takenEntriesByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of addMilkEntries) {
      if (e.session === milkSession) {
        map.set(e.date, (map.get(e.date) ?? 0) + e.quantityMl);
      }
    }
    return map;
  }, [addMilkEntries, milkSession]);

  const calendarDays = useMemo(() => getDaysInMonth(addMilkMonth), [addMilkMonth]);
  const leadingBlankCount = useMemo(() => {
    const first = calendarDays[0];
    if (!first) return 0;
    const [y, m, d] = first.split('-').map(Number);
    return new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  }, [calendarDays]);

  const toggleDate = (dateStr: string) => {
    setSelectedDates((prev) =>
      prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr].sort(),
    );
  };

  const changeDialogMonth = (delta: number) => {
    const next = shiftMonth(addMilkMonth, delta);
    if (next < MIN_MILK_MONTH || next > currentIstMonth) return;
    setAddMilkMonth(next);
    setSelectedDates([]);
    setAddMilkError(null);
    void loadDialogMonthEntries(next);
  };

  const openAddMilk = () => {
    const startMonth = month > currentIstMonth ? currentIstMonth : month < MIN_MILK_MONTH ? MIN_MILK_MONTH : month;
    setMilkSession('morning');
    setQuantityMl(0);
    setBulkLitresInput('');
    setSelectedDates([]);
    setAddMilkError(null);
    setAddMilkMonth(startMonth);
    if (startMonth === month && milkData) {
      setAddMilkEntries(milkData.entries);
    } else {
      setAddMilkEntries([]);
      void loadDialogMonthEntries(startMonth);
    }
    setAddMilkOpen(true);
  };

  const handleSaveBulkMilk = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerId) return;
    setAddMilkError(null);

    const effectiveQuantityMl = isBulkCustomer
      ? Math.round(Number(bulkLitresInput) * 1000)
      : quantityMl;

    if (!Number.isFinite(effectiveQuantityMl) || effectiveQuantityMl <= 0) {
      setAddMilkError(
        isBulkCustomer
          ? t('enterValidLitresMsg')
          : 'Build a quantity greater than 0 L using the buttons.',
      );
      return;
    }
    if (selectedDates.length === 0) {
      setAddMilkError('Select at least one day on the calendar.');
      return;
    }

    setSavingMilk(true);
    try {
      await apiFetch(`/customers/${customerId}/milk-entries/bulk`, {
        method: 'POST',
        body: JSON.stringify({
          session: milkSession,
          quantityMl: effectiveQuantityMl,
          dates: selectedDates,
        }),
      });
      const savedMonthHasBill = allBills.some((b) => b.month === addMilkMonth);
      setAddMilkOpen(false);
      if (savedMonthHasBill) {
        setBillRegenNote('A bill exists for this month. Regenerate it to include this entry.');
      } else {
        setBillRegenNote(null);
      }
      showToast(
        `Added ${formatLitres(quantityMl)} (${milkSession}) for ${selectedDates.length} day${selectedDates.length === 1 ? '' : 's'} in ${formatMonthLabel(addMilkMonth)}.`,
      );
      if (addMilkMonth !== month) {
        setMonth(addMilkMonth);
      } else {
        await loadAll();
      }
    } catch (err) {
      setAddMilkError(err instanceof ApiError ? err.message : 'Could not save milk entries');
    } finally {
      setSavingMilk(false);
    }
  };

  const handleUpdateEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!editEntry) return;
    try {
      await apiFetch(`/milk-entries/${editEntry.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantityMl: editQtyMl, session: editSession }),
      });
      setEditEntry(null);
      showToast('Milk entry updated.');
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update entry', true);
    }
  };

  const handleDeleteEntry = async () => {
    if (!deleteEntryTarget) return;
    try {
      await apiFetch(`/milk-entries/${deleteEntryTarget.id}`, { method: 'DELETE' });
      setDeleteEntryTarget(null);
      showToast('Milk entry permanently deleted.');
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete entry', true);
      setDeleteEntryTarget(null);
    }
  };

  const handleGenerateOrRegenerateBill = async () => {
    if (!customerId) return;
    setBusyAction(true);
    try {
      if (!bill) {
        await apiFetch(`/customers/${customerId}/bills/generate`, {
          method: 'POST',
          body: JSON.stringify({ month }),
        });
        showToast(`Bill generated for ${formatMonthLabel(month, true)}.`);
      } else {
        const res = await apiFetch<RegenerateBillResponse>(
          `/customers/${customerId}/bills/${month}/regenerate`,
          { method: 'POST' },
        );
        showToast(`Bill regenerated for ${formatMonthLabel(month, true)}.`);
        setBillRegenNote(null);
        if (res.affectedLaterMonths.length > 0) {
          setRegenWarning(res.affectedLaterMonths);
        }
      }
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not generate bill', true);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDownloadBillPdf = async (targetBill: BillDTO) => {
    try {
      await downloadAuthorizedFile(
        `/bills/${targetBill.id}/pdf`,
        `${person?.name ?? 'Customer'}-${targetBill.month}.pdf`,
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not download PDF', true);
    }
  };

  const openAddPayment = () => {
    if (!bill) return;
    setEditingPayment(null);
    const suggested = Math.max(0, bill.remainingForMonthPaise);
    setPayAmountRupees(suggested > 0 ? String(paiseToRupees(suggested)) : '');
    setPayDate(getIstDate());
    setPayMethod('upi');
    setPayRef('');
    setPayError(null);
    setAddPayOpen(true);
  };

  const openEditPayment = (p: CustomerPaymentDTO) => {
    setEditingPayment(p);
    setPayAmountRupees(String(paiseToRupees(p.amountPaise)));
    setPayDate(p.paidOn);
    setPayMethod(p.method);
    setPayRef(p.reference ?? '');
    setPayError(null);
    setAddPayOpen(true);
  };

  const handleSavePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerId) return;
    setPayError(null);
    const num = Number(payAmountRupees);
    if (!Number.isFinite(num) || num <= 0) {
      setPayError('Enter a valid amount greater than ₹0.');
      return;
    }

    setSavingPay(true);
    try {
      const amountPaise = rupeesToPaise(num);
      if (editingPayment) {
        await apiFetch(`/customer-payments/${editingPayment.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            amountPaise,
            paidOn: payDate,
            method: payMethod,
            reference: payRef.trim() || null,
          }),
        });
        showToast('Payment updated.');
      } else {
        await apiFetch(`/customers/${customerId}/payments`, {
          method: 'POST',
          body: JSON.stringify({
            billMonth: month,
            amountPaise,
            paidOn: payDate,
            method: payMethod,
            reference: payRef.trim() || undefined,
          }),
        });
        showToast('Payment recorded.');
      }
      setAddPayOpen(false);
      await loadAll();
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : 'Could not save payment');
    } finally {
      setSavingPay(false);
    }
  };

  const handleDeletePayment = async () => {
    if (!deletePayTarget) return;
    try {
      await apiFetch(`/customer-payments/${deletePayTarget.id}`, { method: 'DELETE' });
      setDeletePayTarget(null);
      showToast('Payment deleted and reversed on ledger.');
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete payment', true);
      setDeletePayTarget(null);
    }
  };

  const openReceipt = async (paymentId: string) => {
    try {
      const res = await apiFetch<{ receipt: ReceiptDTO }>(
        `/customer-payments/${paymentId}/receipt`,
      );
      setReceipt(res.receipt);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not load receipt', true);
    }
  };

  const monthLabel = formatMonthLabel(month);
  const ledger = payData?.ledger;

  return (
    <AdminLayout
      title={person?.name ?? 'Customer Detail'}
      month={month}
      onMonthChange={setMonth}
    >
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        <div className="flex items-center gap-gutter-sm">
          <Link
            to={
              isBulkCustomer
                ? '/admin/people?section=shop&tab=bulk'
                : '/admin/people?section=farm&role=customer'
            }
            className="inline-flex items-center gap-gutter-xs min-h-[40px] px-3 rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-md hover:border-primary"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_back
            </span>
            <span>{isBulkCustomer ? t('backToBulkCustomers') : t('backToCustomers')}</span>
          </Link>
        </div>

        {billRegenNote && (
          <div
            role="status"
            className="rounded-md bg-warning-container text-on-warning-container border border-accent/40 px-gutter-md py-3 flex items-center justify-between gap-gutter-sm font-label text-label-md"
          >
            <div className="flex items-center gap-gutter-xs">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                info
              </span>
              <span>{billRegenNote}</span>
            </div>
            <button
              type="button"
              onClick={() => setBillRegenNote(null)}
              aria-label="Dismiss note"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container-lowest/60"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        )}

        {toast && (
          <div
            role={toast.isError ? 'alert' : 'status'}
            className={
              toast.isError
                ? 'rounded-md bg-error-container text-on-error-container border border-error/30 px-gutter-md py-3 flex items-center justify-between gap-gutter-sm font-label text-label-md'
                : 'rounded-md bg-success-container text-on-success-container border border-primary/20 px-gutter-md py-3 flex items-center justify-between gap-gutter-sm font-label text-label-md'
            }
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container-lowest/60"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-md bg-error-container text-on-error-container p-gutter-md flex items-center justify-between gap-gutter-sm"
          >
            <span className="font-body text-body-md">{error}</span>
            <button type="button" onClick={() => void loadAll()} className="font-label text-label-md underline">
              Retry
            </button>
          </div>
        )}

        {loading && !person ? (
          <div className="bg-surface-container-lowest rounded-lg p-gutter-xl border border-outline-variant text-center font-body text-body-lg text-on-surface-variant">
            Loading customer details...
          </div>
        ) : person ? (
          <>
            {/* Customer Identity & Primary Actions */}
            <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md min-w-0">
                <span className="w-14 h-14 rounded-full bg-primary-container text-on-primary-container font-headline text-headline-sm flex items-center justify-center shrink-0">
                  {getInitials(person.name)}
                </span>
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    {person.customerCode && (
                      <span className="px-2.5 py-0.5 rounded-md bg-secondary-container text-on-secondary-container font-label text-label-sm tabular-nums">
                        {person.customerCode}
                      </span>
                    )}
                    <h2 className="font-headline text-title-lg text-on-surface truncate">
                      {person.name}
                    </h2>
                    <span
                      className={
                        person.isActive
                          ? 'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
                          : 'px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm'
                      }
                    >
                      {person.isActive ? t('activeBadge') : t('deactivatedBadge')}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                    {formatIndianPhone(person.phone)}
                  </p>
                  <div className="flex flex-wrap items-center gap-gutter-xs pt-1">
                    <label className="font-label text-label-sm text-on-surface-variant mr-1" htmlFor="customer-code-input">
                      {t('customerIdLabel')}:
                    </label>
                    <input
                      id="customer-code-input"
                      type="text"
                      maxLength={20}
                      value={customerCodeInput}
                      onChange={(e) => setCustomerCodeInput(e.target.value.toUpperCase())}
                      placeholder={t('customerIdPlaceholder')}
                      className="w-32 min-h-[34px] px-2.5 rounded-md border border-outline-variant bg-surface-container-lowest font-label text-label-sm text-on-surface uppercase tabular-nums focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingCode || (customerCodeInput.trim().toUpperCase() || null) === (person.customerCode ?? null)}
                      onClick={() => void handleSaveCustomerCode()}
                      className="min-h-[34px] px-3 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
                    >
                      {t('commonSave')}
                    </button>
                    {person.customerCode && (
                      <button
                        type="button"
                        disabled={savingCode}
                        onClick={() => void handleSaveCustomerCode(null)}
                        className="min-h-[34px] px-2.5 rounded-full border border-outline-variant text-on-surface-variant font-label text-label-sm hover:border-error hover:text-error disabled:opacity-50"
                      >
                        {t('resetBtn')}
                      </button>
                    )}
                  </div>
                  {isBulkCustomer ? (
                    <div className="flex flex-wrap items-center gap-gutter-xs pt-1">
                      <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm">
                        {t('bulkCustomerBadge')} · {t('shopPickupOnlyLabel')}
                      </span>
                      <label
                        htmlFor="custom-price-input"
                        className="font-label text-label-sm text-on-surface-variant ml-1"
                      >
                        {t('customPricePerLitreLabel')}:
                      </label>
                      <input
                        id="custom-price-input"
                        type="number"
                        min="1"
                        max="500"
                        step="0.5"
                        value={customPriceInput}
                        onChange={(e) => setCustomPriceInput(e.target.value)}
                        placeholder={t('customPricePlaceholder')}
                        className="w-24 min-h-[34px] px-2.5 rounded-md border border-outline-variant bg-surface-container-lowest font-label text-label-sm text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingCustomPrice}
                        onClick={() => void handleSaveCustomPrice()}
                        className="min-h-[34px] px-3 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
                      >
                        {t('commonSave')}
                      </button>
                    </div>
                  ) : (
                  <div className="flex flex-wrap items-center gap-gutter-xs pt-1">
                    <span className="font-label text-label-sm text-on-surface-variant mr-1">
                      {t('deliveryScheduleLabel')}:
                    </span>
                    {DELIVERY_SCHEDULES.map((sched) => {
                      const active = person.deliverySchedule === sched;
                      const label =
                        sched === 'morning'
                          ? t('morning')
                          : sched === 'evening'
                            ? t('evening')
                            : t('scheduleBoth');
                      return (
                        <button
                          key={sched}
                          type="button"
                          disabled={savingSchedule}
                          onClick={() => void handleUpdateSchedule(sched)}
                          className={
                            active
                              ? 'min-h-[34px] px-3 rounded-full bg-primary text-on-primary font-label text-label-sm disabled:opacity-60'
                              : 'min-h-[34px] px-3 rounded-full bg-surface-container text-on-surface border border-outline-variant hover:border-primary font-label text-label-sm disabled:opacity-60'
                          }
                        >
                          {label}
                        </button>
                      );
                    })}
                    {!person.deliverySchedule && (
                      <span className="px-2.5 py-0.5 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm">
                        {t('scheduleUnassigned')}
                      </span>
                    )}
                  </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-start lg:items-end gap-gutter-xs shrink-0">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <button
                    type="button"
                    onClick={openAddMilk}
                    className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95"
                  >
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      add
                    </span>
                    <span>{t('addMilkTitle')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleGenerateOrRegenerateBill()}
                    className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-md hover:border-primary disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      receipt_long
                    </span>
                    <span>{bill ? t('regenerateBillBtn') : t('generateBillBtn')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!bill}
                    onClick={openAddPayment}
                    className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg hover:bg-surface-container disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      payments
                    </span>
                    <span>{t('addPaymentBtn')}</span>
                  </button>
                  {bill && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadBillPdf(bill)}
                      className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md hover:border-primary"
                    >
                      <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                        download
                      </span>
                      <span>Download Bill</span>
                    </button>
                  )}
                  {bill && person && (() => {
                    const url = buildWhatsAppUrl(
                      person.phone,
                      buildWhatsAppBillMessage({
                        lang: 'en',
                        customerName: person.name,
                        customerCode: person.customerCode,
                        month: bill.month,
                        totalMl: bill.totalMl,
                        pricePaisePerLitre: bill.priceSnapshotPaise,
                        milkChargesPaise: bill.milkChargesPaise,
                        previousDuePaise: bill.previousDuePaise,
                        advanceAppliedPaise: bill.advanceAppliedPaise,
                        finalAmountPaise: bill.finalAmountPaise,
                        paidForMonthPaise: bill.paidForMonthPaise,
                        remainingForMonthPaise: bill.remainingForMonthPaise,
                      }),
                    );
                    if (!url) return null;
                    return (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-md py-3 rounded-md bg-success-container text-on-success-container border border-primary/20 font-label text-label-md hover:opacity-90"
                      >
                        <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                          chat
                        </span>
                        <span>{t('whatsappShareBill')}</span>
                      </a>
                    );
                  })()}
                  {person && (payData?.ledger.duePaise ?? 0) > 0 && (() => {
                    const url = buildWhatsAppUrl(
                      person.phone,
                      buildWhatsAppPaymentReminderMessage({
                        lang: 'en',
                        customerName: person.name,
                        customerCode: person.customerCode,
                        duePaise: payData?.ledger.duePaise ?? 0,
                        month: bill ? bill.month : null,
                        bill: bill
                          ? {
                              month: bill.month,
                              totalMl: bill.totalMl,
                              pricePaisePerLitre: bill.priceSnapshotPaise,
                              milkChargesPaise: bill.milkChargesPaise,
                              previousDuePaise: bill.previousDuePaise,
                              advanceAppliedPaise: bill.advanceAppliedPaise,
                              finalAmountPaise: bill.finalAmountPaise,
                              paidForMonthPaise: bill.paidForMonthPaise,
                              remainingForMonthPaise: bill.remainingForMonthPaise,
                            }
                          : null,
                      }),
                    );
                    if (!url) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          if (bill) {
                            void handleDownloadBillPdf(bill);
                          }
                          window.open(url, '_blank', 'noopener,noreferrer');
                        }}
                        className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-md py-3 rounded-md bg-warning-container text-on-warning-container border border-warning/20 font-label text-label-md hover:opacity-90"
                      >
                        <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                          send
                        </span>
                        <span>{t('whatsappReminderBtn')}</span>
                      </button>
                    );
                  })()}
                </div>
                {!bill && (
                  <span className="font-body text-label-sm text-on-surface-variant">
                    Generate the bill first to record a payment for {monthLabel}.
                  </span>
                )}
              </div>
            </section>

            {/* 3 Summary Cards */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch" aria-label="Customer summary">
              <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-on-surface-variant">
                  Milk this month ({monthLabel})
                </span>
                <div className="flex items-baseline justify-between gap-gutter-sm">
                  <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                    {formatLitres(milkData?.totalMl ?? 0)}
                  </span>
                  {milkData?.pricePaisePerLitre !== null && milkData?.pricePaisePerLitre !== undefined && (
                    <span className="font-label text-label-sm text-on-success-container bg-success-container px-2.5 py-1 rounded-full tabular-nums">
                      {formatInr(milkData.pricePaisePerLitre)} / L
                    </span>
                  )}
                </div>
                <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {formatLitres(milkData?.morningMl ?? 0)} Morning ·{' '}
                  {formatLitres(milkData?.eveningMl ?? 0)} Evening
                </span>
              </article>

              <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-on-surface-variant">
                  Current bill ({monthLabel})
                </span>
                <div className="flex items-baseline justify-between gap-gutter-sm">
                  <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                    {bill ? formatInr(bill.finalAmountPaise) : '—'}
                  </span>
                  {bill ? (
                    <PaymentStatusChip status={bill.paymentStatus} />
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm">
                      Not generated
                    </span>
                  )}
                </div>
                <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {bill ? (
                    `${formatInr(bill.paidForMonthPaise)} paid · ${formatInr(bill.remainingForMonthPaise)} pending`
                  ) : milkData?.estimatedChargesPaise != null ? (
                    `Est. milk charges: ${formatInr(milkData.estimatedChargesPaise)}`
                  ) : (
                    <>
                      Est. milk charges:{' '}
                      <Link
                        to={`/admin/global?month=${month}`}
                        className="font-label text-label-md text-primary hover:underline"
                      >
                        Set milk price for {monthLabel}
                      </Link>
                    </>
                  )}
                </span>
              </article>

              <article className="h-full bg-surface-container rounded-lg p-gutter-lg border border-outline-variant flex flex-col justify-between gap-gutter-sm">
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
                <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                  Charges {formatInr(ledger?.totalChargesPaise ?? 0)} · Credits{' '}
                  {formatInr(ledger?.totalCreditsPaise ?? 0)}
                </span>
              </article>
            </section>

            {/* Daily Milk Entries & Bills/Payments Split */}
            {customerId && (
              <OpeningBalanceCard customerId={customerId} onChanged={() => void loadAll()} />
            )}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-gutter-lg items-start">
              {/* Daily Milk Entries (2 cols) */}
              <section className="xl:col-span-2 bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
                <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between gap-gutter-sm">
                  <h3 className="font-headline text-title-lg text-on-surface">
                    Daily Milk Entries · {monthLabel}
                  </h3>
                  <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                    {milkData?.entries.length ?? 0} entries
                  </span>
                </header>

                {(milkData?.entries.length ?? 0) === 0 ? (
                  <div className="p-gutter-xl text-center font-body text-body-md text-on-surface-variant">
                    No milk entries for {monthLabel} yet. Click “Add Milk” to record entries.
                  </div>
                ) : (
                  <div className="divide-y divide-outline-variant">
                    {milkData!.entries.map((entry) => (
                      <div
                        key={entry.id}
                        className="px-gutter-md lg:px-gutter-lg py-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
                      >
                        <div className="flex items-center gap-gutter-sm min-w-0">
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
                          <div className="flex flex-col min-w-0">
                            <span className="font-label text-label-lg text-on-surface tabular-nums">
                              {formatBusinessDate(entry.date)} ·{' '}
                              {entry.session === 'morning' ? 'Morning' : 'Evening'}
                            </span>
                            <span className="font-body text-label-sm text-on-surface-variant truncate">
                              Added by {entry.addedBy?.name ?? 'Admin'} ·{' '}
                              {formatIstDateTime(entry.createdAt)}
                              {entry.editedBy
                                ? ` · Edited by ${entry.editedBy.name} (${formatIstDateTime(entry.updatedAt)})`
                                : ''}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-gutter-sm self-end sm:self-center shrink-0">
                          <div className="text-right">
                            <p className="font-headline text-title-md text-on-surface tabular-nums">
                              {formatLitres(entry.quantityMl)}
                            </p>
                            <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                              {entry.amountPaise !== null ? formatInr(entry.amountPaise) : '—'}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Edit entry ${entry.date} ${entry.session}`}
                            onClick={() => {
                              setEditEntry(entry);
                              setEditQtyMl(entry.quantityMl);
                              setEditSession(entry.session);
                            }}
                            className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              edit
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete entry ${entry.date} ${entry.session}`}
                            onClick={() => setDeleteEntryTarget(entry)}
                            className="w-9 h-9 rounded-full flex items-center justify-center text-error hover:bg-error-container"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              delete
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Right column: Payments + Bill History */}
              <div className="flex flex-col gap-gutter-lg">
                {/* Payments for selected month */}
                <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
                  <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between">
                    <h3 className="font-headline text-title-lg text-on-surface">
                      Payments · {monthLabel}
                    </h3>
                  </header>
                  {(payData?.payments.length ?? 0) === 0 ? (
                    <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                      No payments recorded for {monthLabel}.
                    </p>
                  ) : (
                    <div className="divide-y divide-outline-variant">
                      {payData!.payments.map((p) => (
                        <div key={p.id} className="p-gutter-md flex flex-col gap-gutter-xs">
                          <div className="flex items-center justify-between gap-gutter-sm">
                            <span className="font-headline text-title-md text-on-surface tabular-nums">
                              {formatInr(p.amountPaise)} · {METHOD_LABELS[p.method]}
                            </span>
                            <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                              {formatBusinessDate(p.paidOn)}
                            </span>
                          </div>
                          <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                            {p.receiptNumber}
                            {p.reference ? ` · Ref: ${p.reference}` : ''}
                          </p>
                          <div className="flex items-center gap-gutter-sm pt-1">
                            <button
                              type="button"
                              onClick={() => void openReceipt(p.id)}
                              className="font-label text-label-sm text-primary hover:underline"
                            >
                              Receipt
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditPayment(p)}
                              className="font-label text-label-sm text-on-surface-variant hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletePayTarget(p)}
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

                {/* Monthly Bills History */}
                <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
                  <header className="px-gutter-lg py-gutter-md border-b border-outline-variant">
                    <h3 className="font-headline text-title-lg text-on-surface">Bills History</h3>
                  </header>
                  {allBills.length === 0 ? (
                    <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                      No bills generated yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-outline-variant">
                      {allBills.map((b) => (
                        <div key={b.id} className="p-gutter-md flex flex-col gap-gutter-xs">
                          <div className="flex items-center justify-between gap-gutter-sm">
                            <button
                              type="button"
                              onClick={() => setMonth(b.month)}
                              className="font-headline text-title-md text-on-surface hover:text-primary tabular-nums"
                            >
                              {formatMonthLabel(b.month)}
                            </button>
                            <PaymentStatusChip status={b.paymentStatus} />
                          </div>
                          <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                            {formatLitres(b.totalMl)} · Final {formatInr(b.finalAmountPaise)} · Paid{' '}
                            {formatInr(b.paidForMonthPaise)}
                          </p>
                          <div className="flex items-center gap-gutter-sm">
                            <button
                              type="button"
                              onClick={() => void handleDownloadBillPdf(b)}
                              className="font-label text-label-sm text-primary hover:underline"
                            >
                              Download PDF
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </>
        ) : null}
      </main>

      {/* Add Milk Multi-Day Dialog */}
      {addMilkOpen && (
        <div
          className="fixed inset-0 z-40 bg-on-surface/40 flex items-center justify-center p-gutter-md overflow-y-auto"
          onClick={() => setAddMilkOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="addMilkTitle"
            className="w-full max-w-lg bg-surface-container-lowest rounded-lg border border-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <h2 id="addMilkTitle" className="font-headline text-headline-sm text-on-surface">
                  Add Milk Entry
                </h2>
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <span className="font-body text-label-md text-on-surface-variant">
                    {person?.name} · {formatMonthLabel(addMilkMonth, true)}
                  </span>
                  <div className="inline-flex items-center gap-0.5 min-h-[36px] px-1 rounded-full bg-surface-container border border-outline-variant">
                    <button
                      type="button"
                      disabled={addMilkMonth <= MIN_MILK_MONTH || addMilkEntriesLoading}
                      aria-label="Previous month in dialog"
                      onClick={() => changeDialogMonth(-1)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        chevron_left
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={addMilkMonth >= currentIstMonth || addMilkEntriesLoading}
                      aria-label="Next month in dialog"
                      onClick={() => changeDialogMonth(1)}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        chevron_right
                      </span>
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddMilkOpen(false)}
                aria-label="Close Add Milk dialog"
                className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            {addMilkError && (
              <div
                role="alert"
                className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md"
              >
                {addMilkError}
              </div>
            )}

            <form onSubmit={(e) => void handleSaveBulkMilk(e)} className="flex flex-col gap-gutter-md">
              {/* Session */}
              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">Session</span>
                <div className="grid grid-cols-2 gap-gutter-sm">
                  {(['morning', 'evening'] as MilkSession[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setMilkSession(s);
                        setSelectedDates([]);
                      }}
                      className={
                        milkSession === s
                          ? 'min-h-[48px] px-gutter-md py-2 rounded-md bg-primary text-on-primary font-label text-label-md flex items-center justify-center gap-gutter-xs'
                          : 'min-h-[48px] px-gutter-md py-2 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-md flex items-center justify-center gap-gutter-xs'
                      }
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        {s === 'morning' ? 'wb_sunny' : 'dark_mode'}
                      </span>
                      <span>{s === 'morning' ? 'Morning' : 'Evening'}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Multi-day calendar */}
              <div className="flex flex-col gap-gutter-xs">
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
                  {addMilkEntriesLoading
                    ? 'Loading taken days...'
                    : 'Taken & future days disabled'}
                </span>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {WEEKDAYS.map((w) => (
                    <span
                      key={w}
                      className="font-label text-label-sm text-on-surface-variant py-1"
                    >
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

              {/* Quantity Input (direct litres for Bulk, additive builder for Regular) */}
              {isBulkCustomer ? (
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">
                    {t('litresInputLabel')}
                  </span>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    inputMode="decimal"
                    autoComplete="off"
                    value={bulkLitresInput}
                    onChange={(e) => setBulkLitresInput(e.target.value)}
                    placeholder={t('litresInputPlaceholder')}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </label>
              ) : (
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-md text-on-surface">
                      Quantity builder: <strong className="text-primary tabular-nums">{formatLitres(quantityMl)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuantityMl(0)}
                      className="font-label text-label-sm text-secondary hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="grid grid-cols-5 gap-gutter-xs">
                    {MILK_QUICK_QUANTITIES_ML.map((ml) => (
                      <button
                        key={ml}
                        type="button"
                        onClick={() => setQuantityMl((prev) => prev + ml)}
                        className="min-h-[44px] rounded-md bg-surface-container text-on-surface border border-outline-variant hover:border-primary font-label text-label-sm tabular-nums"
                      >
                        + {formatLitres(ml)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <footer className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
                <button
                  type="button"
                  onClick={() => setAddMilkOpen(false)}
                  className="min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMilk}
                  className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-60"
                >
                  {savingMilk ? 'Saving...' : `Save Milk (${selectedDates.length})`}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* Edit Milk Entry Modal */}
      {editEntry && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setEditEntry(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-headline text-headline-sm text-on-surface">
              Edit entry · {formatBusinessDate(editEntry.date)}
            </h2>
            <form onSubmit={(e) => void handleUpdateEntry(e)} className="flex flex-col gap-gutter-md">
              <div className="grid grid-cols-2 gap-gutter-sm">
                {(['morning', 'evening'] as MilkSession[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setEditSession(s)}
                    className={
                      editSession === s
                        ? 'min-h-[44px] rounded-md bg-primary text-on-primary font-label text-label-md'
                        : 'min-h-[44px] rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-md'
                    }
                  >
                    {s === 'morning' ? 'Morning' : 'Evening'}
                  </button>
                ))}
              </div>
              {isBulkCustomer ? (
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-md text-on-surface">
                      Quantity: <strong className="tabular-nums">{formatLitres(editQtyMl)}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditQtyMl(0)}
                      className="font-label text-label-sm text-error hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-gutter-xs">
                    {[1000, 2000, 5000, 10000].map((ml) => (
                      <button
                        key={ml}
                        type="button"
                        onClick={() => setEditQtyMl((prev) => prev + ml)}
                        className="min-h-[40px] px-3 rounded-full bg-surface-container border border-outline-variant font-label text-label-md text-on-surface hover:border-primary"
                      >
                        + {ml / 1000} L
                      </button>
                    ))}
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-on-surface-variant">
                      Or enter litres directly
                    </span>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      autoComplete="off"
                      value={editQtyMl > 0 ? editQtyMl / 1000 : ''}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setEditQtyMl(Number.isFinite(val) && val > 0 ? Math.round(val * 1000) : 0);
                      }}
                      placeholder="e.g. 7.5"
                      className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums"
                    />
                  </label>
                </div>
              ) : (
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">
                    Quantity (ml) — {formatLitres(editQtyMl)}
                  </span>
                  <input
                    type="number"
                    step="50"
                    min="50"
                    autoComplete="off"
                    value={editQtyMl}
                    onChange={(e) => setEditQtyMl(Number(e.target.value))}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums"
                  />
                </label>
              )}
              <div className="flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setEditEntry(null)}
                  className="min-h-[44px] px-gutter-md rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editQtyMl <= 0}
                  className="min-h-[44px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Milk Entry Confirmation */}
      {deleteEntryTarget && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setDeleteEntryTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-headline text-headline-sm text-on-surface">
              Delete milk entry?
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Permanently remove {formatLitres(deleteEntryTarget.quantityMl)} on{' '}
              {formatBusinessDate(deleteEntryTarget.date)} ({deleteEntryTarget.session})? This
              cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setDeleteEntryTarget(null)}
                className="min-h-[44px] px-gutter-md rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteEntry()}
                className="min-h-[44px] px-gutter-lg rounded-md bg-error text-on-error font-label text-label-md"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Payment Dialog */}
      {addPayOpen && (
        <div
          className="fixed inset-0 z-40 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setAddPayOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="addPaymentTitle"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg border border-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-center justify-between gap-gutter-sm">
              <h2 id="addPaymentTitle" className="font-headline text-headline-sm text-on-surface">
                {editingPayment ? 'Edit Payment' : 'Record Payment'}
              </h2>
              <button
                type="button"
                onClick={() => setAddPayOpen(false)}
                aria-label="Close Record Payment dialog"
                className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            {payError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md">
                {payError}
              </div>
            )}

            <form onSubmit={(e) => void handleSavePayment(e)} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">
                  Amount received (₹)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  autoComplete="off"
                  value={payAmountRupees}
                  onChange={(e) => setPayAmountRupees(e.target.value)}
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none"
                />
              </label>

              <div className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">Payment method</span>
                <div className="grid grid-cols-4 gap-gutter-xs">
                  {(['upi', 'cash', 'bank', 'other'] as PaymentMethod[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPayMethod(m)}
                      className={
                        payMethod === m
                          ? 'min-h-[44px] rounded-md bg-primary text-on-primary font-label text-label-sm'
                          : 'min-h-[44px] rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-sm'
                      }
                    >
                      {METHOD_LABELS[m]}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">Payment date</span>
                <input
                  type="date"
                  autoComplete="off"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">
                  Reference (optional)
                </span>
                <input
                  type="text"
                  autoComplete="off"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="UTR / Cash note"
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none"
                />
              </label>

              <footer className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
                <button
                  type="button"
                  onClick={() => setAddPayOpen(false)}
                  className="min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-60"
                >
                  {savingPay ? 'Saving...' : 'Save Payment'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* Delete Payment Confirmation */}
      {deletePayTarget && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setDeletePayTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-headline text-headline-sm text-on-surface">Delete payment?</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Delete {formatInr(deletePayTarget.amountPaise)} ({deletePayTarget.receiptNumber})? A
              reversal entry will be added to the customer ledger and recorded in the audit log.
            </p>
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setDeletePayTarget(null)}
                className="min-h-[44px] px-gutter-md rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-md"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDeletePayment()}
                className="min-h-[44px] px-gutter-lg rounded-md bg-error text-on-error font-label text-label-md"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Regenerate Bill Warning Modal */}
      {regenWarning && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setRegenWarning(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-headline text-headline-sm text-on-surface">
              Later bills may be affected
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Regenerating {formatMonthLabel(month, true)} may change the carried balance on:{' '}
              <strong>{regenWarning.map((m) => formatMonthLabel(m)).join(', ')}</strong>. Consider
              regenerating those months as well.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setRegenWarning(null)}
                className="min-h-[44px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-md"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Modal */}
      {receipt && <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />}
    </AdminLayout>
  );
}
