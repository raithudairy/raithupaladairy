import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  MILK_QUICK_QUANTITIES_ML,
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatIstShortDate,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  shiftMonth,
  type BillDTO,
  type CustomerMilkEntriesResponse,
  type CustomerPaymentsResponse,
  type DeliveryCustomerOverviewDTO,
  type DeliveryCustomersOverviewResponse,
  type MilkSession,
  type PaymentMethod,
  type WorkerPaymentsResponse,
} from '@raithupaladairy/shared';
import NotificationBell from '../components/NotificationBell';
import { PaymentStatusChip } from '../components/PaymentStatusChip';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiFetch } from '../lib/api';

type DeliveryTab = 'route' | 'bills' | 'payments';

interface OfflineDeliveryItem {
  clientRequestId: string;
  customerId: string;
  customerName: string;
  session: MilkSession;
  quantityMl: number;
  queuedDateIst: string;
  status: 'pending_sync' | 'expired' | 'failed';
  errorMessage?: string;
  createdAt: string;
}

const OFFLINE_QUEUE_KEY = 'rpd_delivery_offline_queue_v1';
const EXPIRED_MSG = 'This entry is from an earlier day. Ask the admin to add it.';
const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank Transfer',
  other: 'Other',
};

function makeClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readOfflineQueue(): OfflineDeliveryItem[] {
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineDeliveryItem[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: OfflineDeliveryItem[]): void {
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DL';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

export default function DeliveryDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<DeliveryTab>('route');
  const [month, setMonth] = useState(getIstMonth());
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [session, setSession] = useState<MilkSession>('morning');
  const [quantityMl, setQuantityMl] = useState<number>(1000);
  const [selectedCustomer, setSelectedCustomer] = useState<DeliveryCustomerOverviewDTO | null>(
    null,
  );

  const [overview, setOverview] = useState<DeliveryCustomersOverviewResponse | null>(null);
  const [payData, setPayData] = useState<WorkerPaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [slowConnecting, setSlowConnecting] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const [offlineQueue, setOfflineQueue] = useState<OfflineDeliveryItem[]>(() => readOfflineQueue());
  const syncingRef = useRef(false);

  // Read-only full bill view modal state
  const [billModalCustomer, setBillModalCustomer] =
    useState<DeliveryCustomerOverviewDTO | null>(null);
  const [billModalMonth, setBillModalMonth] = useState(getIstMonth());
  const [billModalLoading, setBillModalLoading] = useState(false);
  const [billModalError, setBillModalError] = useState<string | null>(null);
  const [billModalBill, setBillModalBill] = useState<BillDTO | null>(null);
  const [billModalAllBills, setBillModalAllBills] = useState<BillDTO[]>([]);
  const [billModalMilk, setBillModalMilk] = useState<CustomerMilkEntriesResponse | null>(null);
  const [billModalPayments, setBillModalPayments] = useState<CustomerPaymentsResponse | null>(null);

  const loadBillModal = useCallback(async (customerId: string, targetMonth: string) => {
    setBillModalLoading(true);
    setBillModalError(null);
    try {
      const [billRes, milkRes, payRes] = await Promise.all([
        apiFetch<{ bill: BillDTO | null; bills: BillDTO[] }>(
          `/customers/${customerId}/bills?month=${encodeURIComponent(targetMonth)}`,
        ),
        apiFetch<CustomerMilkEntriesResponse>(
          `/customers/${customerId}/milk-entries?month=${encodeURIComponent(targetMonth)}`,
        ),
        apiFetch<CustomerPaymentsResponse>(
          `/customers/${customerId}/payments?month=${encodeURIComponent(targetMonth)}`,
        ),
      ]);
      setBillModalBill(billRes.bill);
      setBillModalAllBills(billRes.bills);
      setBillModalMilk(milkRes);
      setBillModalPayments(payRes);
    } catch (err) {
      setBillModalError(err instanceof ApiError ? err.message : 'Failed to load bill details');
    } finally {
      setBillModalLoading(false);
    }
  }, []);

  const openBillModal = useCallback(
    (customer: DeliveryCustomerOverviewDTO) => {
      setBillModalCustomer(customer);
      setBillModalMonth(month);
      setBillModalBill(null);
      setBillModalAllBills([]);
      setBillModalMilk(null);
      setBillModalPayments(null);
      void loadBillModal(customer.id, month);
    },
    [month, loadBillModal],
  );

  const changeBillModalMonth = (nextMonth: string) => {
    if (!billModalCustomer) return;
    setBillModalMonth(nextMonth);
    void loadBillModal(billModalCustomer.id, nextMonth);
  };

  const showToast = useCallback((ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 5000);
  }, []);

  const updateQueue = useCallback(
    (updater: (prev: OfflineDeliveryItem[]) => OfflineDeliveryItem[]) => {
      setOfflineQueue((prev) => {
        const next = updater(prev);
        writeOfflineQueue(next);
        return next;
      });
    },
    [],
  );

  const withSlowConnectingHint = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    const timer = window.setTimeout(() => setSlowConnecting(true), 2500);
    try {
      return await fn();
    } finally {
      window.clearTimeout(timer);
      setSlowConnecting(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        month,
        page: String(page),
        limit: '30',
      });
      if (search.trim()) qs.set('q', search.trim());
      const res = await withSlowConnectingHint(() =>
        apiFetch<DeliveryCustomersOverviewResponse>(`/delivery/customers-overview?${qs.toString()}`),
      );
      setOverview(res);
    } catch (err) {
      if (err instanceof ApiError) {
        showToast(false, err.message);
      }
    } finally {
      setLoading(false);
    }
  }, [month, page, search, showToast, withSlowConnectingHint]);

  const loadPayments = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<WorkerPaymentsResponse>(
        `/workers/${user.id}/payments?month=${encodeURIComponent(month)}`,
      );
      setPayData(res);
    } catch {
      // Non-fatal
    }
  }, [user, month]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (tab === 'payments') void loadPayments();
  }, [tab, loadPayments]);

  const syncOfflineQueue = useCallback(async () => {
    if (syncingRef.current) return;
    const current = readOfflineQueue();
    const pendingItems = current.filter((i) => i.status === 'pending_sync' || i.status === 'failed');
    if (pendingItems.length === 0) return;

    const todayIst = getIstDate();
    syncingRef.current = true;
    try {
      for (const item of pendingItems) {
        if (item.queuedDateIst !== todayIst) {
          // NEVER silently drop expired entries — keep visible with clear message & Dismiss button
          updateQueue((prev) =>
            prev.map((q) =>
              q.clientRequestId === item.clientRequestId
                ? { ...q, status: 'expired', errorMessage: EXPIRED_MSG }
                : q,
            ),
          );
          continue;
        }

        try {
          await apiFetch('/delivery/milk-entries', {
            method: 'POST',
            body: JSON.stringify({
              customerId: item.customerId,
              session: item.session,
              quantityMl: item.quantityMl,
              clientRequestId: item.clientRequestId,
              queuedDateIst: item.queuedDateIst,
            }),
          });
          updateQueue((prev) => prev.filter((q) => q.clientRequestId !== item.clientRequestId));
          showToast(true, `Synced ${item.customerName} (${formatLitres(item.quantityMl)}).`);
          void loadOverview();
        } catch (err) {
          if (err instanceof ApiError && err.code === 'DATE_EXPIRED') {
            updateQueue((prev) =>
              prev.map((q) =>
                q.clientRequestId === item.clientRequestId
                  ? { ...q, status: 'expired', errorMessage: EXPIRED_MSG }
                  : q,
              ),
            );
          } else if (err instanceof ApiError && err.statusCode === 409) {
            // Already recorded on server -> remove safely and notify
            updateQueue((prev) => prev.filter((q) => q.clientRequestId !== item.clientRequestId));
            showToast(false, err.message);
            void loadOverview();
          } else if (err instanceof ApiError) {
            updateQueue((prev) =>
              prev.map((q) =>
                q.clientRequestId === item.clientRequestId
                  ? { ...q, status: 'failed', errorMessage: err.message }
                  : q,
              ),
            );
          } else {
            // Network still down — keep as pending_sync
            break;
          }
        }
      }
    } finally {
      syncingRef.current = false;
    }
  }, [loadOverview, showToast, updateQueue]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void syncOfflineQueue();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    // Flag any entries queued on an earlier IST day immediately
    const todayIst = getIstDate();
    updateQueue((prev) =>
      prev.map((q) =>
        q.queuedDateIst !== todayIst && q.status !== 'expired'
          ? { ...q, status: 'expired', errorMessage: EXPIRED_MSG }
          : q,
      ),
    );

    const timer = window.setInterval(() => {
      if (navigator.onLine) {
        void syncOfflineQueue();
      }
    }, 30_000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.clearInterval(timer);
    };
  }, [syncOfflineQueue, updateQueue]);

  const handleSaveEntry = async () => {
    if (!selectedCustomer) return;
    if (quantityMl <= 0) {
      showToast(false, 'Build a quantity greater than 0 L.');
      return;
    }

    const clientRequestId = makeClientRequestId();
    const queuedDateIst = getIstDate();

    setSaving(true);
    try {
      await withSlowConnectingHint(() =>
        apiFetch('/delivery/milk-entries', {
          method: 'POST',
          body: JSON.stringify({
            customerId: selectedCustomer.id,
            session,
            quantityMl,
            clientRequestId,
            queuedDateIst,
          }),
        }),
      );
      showToast(
        true,
        `Saved ${formatLitres(quantityMl)} (${session === 'morning' ? 'Morning' : 'Evening'}) for ${selectedCustomer.name}.`,
      );
      setSelectedCustomer(null);
      await loadOverview();
    } catch (err) {
      if (err instanceof ApiError) {
        showToast(false, err.message);
      } else {
        // Offline or network failure: queue locally with clientRequestId for safe replay
        updateQueue((prev) => [
          {
            clientRequestId,
            customerId: selectedCustomer.id,
            customerName: selectedCustomer.name,
            session,
            quantityMl,
            queuedDateIst,
            status: 'pending_sync',
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        showToast(
          true,
          `Offline: saved ${selectedCustomer.name} (${formatLitres(quantityMl)}) as Pending sync.`,
        );
        setSelectedCustomer(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const dismissQueuedItem = (clientRequestId: string) => {
    updateQueue((prev) => prev.filter((q) => q.clientRequestId !== clientRequestId));
  };

  const totalPages = overview ? Math.max(1, Math.ceil(overview.total / overview.limit)) : 1;
  const availableMonths = payData?.availableMonths ?? [getIstMonth()];

  const navItems: { id: DeliveryTab; label: string; icon: string }[] = [
    { id: 'route', label: "Today's Route", icon: 'local_shipping' },
    { id: 'bills', label: 'Customer Bills', icon: 'receipt_long' },
    { id: 'payments', label: 'My Payments', icon: 'payments' },
  ];

  return (
    <div className="bg-background text-on-background font-body min-h-screen flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-surface-container-lowest border-r border-outline-variant min-h-screen p-gutter-md justify-between">
        <div className="flex flex-col gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm px-gutter-sm pt-gutter-xs">
            <span className="w-10 h-10 rounded-md bg-primary text-on-primary flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                water_drop
              </span>
            </span>
            <div className="flex flex-col">
              <span className="font-headline text-title-md text-on-surface">RaithuPalaDairy</span>
              <span className="font-body text-label-sm text-on-surface-variant">
                Delivery Portal
              </span>
            </div>
          </div>

          <nav className="flex flex-col gap-gutter-xs" aria-label="Delivery navigation">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={
                  tab === item.id
                    ? 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm text-left'
                    : 'flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md text-on-surface-variant hover:bg-surface-container font-label text-label-lg text-left transition-colors duration-state-change'
                }
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
              className="flex items-center gap-gutter-sm min-h-[48px] px-gutter-md rounded-md text-on-surface-variant hover:bg-surface-container font-label text-label-lg text-left transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                logout
              </span>
              <span>Sign out</span>
            </button>
          </nav>
        </div>

        <div className="p-gutter-sm rounded-md bg-surface-container text-on-surface flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">Today · IST</span>
          <span className="font-label text-label-md text-on-surface tabular-nums">
            {formatIstShortDate(new Date())}
          </span>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 lg:pb-0">
        <header className="sticky top-0 z-20 bg-surface border-b border-outline-variant px-gutter-md lg:px-gutter-xl h-16 lg:h-20 flex items-center justify-between gap-gutter-sm">
          <h1 className="font-headline text-title-lg lg:text-headline-md text-on-surface truncate">
            {navItems.find((n) => n.id === tab)?.label ?? "Today's Route"}
          </h1>

          <div className="flex items-center gap-gutter-xs sm:gap-gutter-sm shrink-0">
            {!isOnline && (
              <span className="px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                Offline
              </span>
            )}
            <NotificationBell compact />
            <span className="inline-flex items-center justify-center w-10 h-10 lg:w-11 lg:h-11 rounded-full bg-primary text-on-primary font-headline text-label-lg shadow-sm">
              {getInitials(user?.name ?? 'DL')}
            </span>
          </div>
        </header>

        <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
          {/* Slow server wake-up banner */}
          {slowConnecting && (
            <div
              role="status"
              className="rounded-md bg-accent-container text-on-accent-container p-gutter-md flex items-center gap-gutter-sm font-label text-label-md"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                sync
              </span>
              <span>Connecting... The server may be waking up. Please wait a moment.</span>
            </div>
          )}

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

          {/* Offline Queue (NEVER silently drops expired entries!) */}
          {offlineQueue.length > 0 && (
            <section
              aria-label="Offline sync queue"
              className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2 className="font-headline text-title-md text-on-surface">
                  Offline Queue ({offlineQueue.length})
                </h2>
                <button
                  type="button"
                  onClick={() => void syncOfflineQueue()}
                  className="min-h-[36px] px-3 rounded-md bg-primary text-on-primary font-label text-label-sm"
                >
                  Retry sync
                </button>
              </div>
              <ul className="divide-y divide-outline-variant">
                {offlineQueue.map((item) => (
                  <li
                    key={item.clientRequestId}
                    className="py-gutter-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="font-label text-label-md text-on-surface tabular-nums">
                        {item.customerName} · {item.session === 'morning' ? 'Morning' : 'Evening'} ·{' '}
                        {formatLitres(item.quantityMl)} ({item.queuedDateIst})
                      </span>
                      {item.status === 'expired' ? (
                        <span className="font-body text-label-sm text-error">
                          {item.errorMessage || EXPIRED_MSG}
                        </span>
                      ) : item.errorMessage ? (
                        <span className="font-body text-label-sm text-error">
                          {item.errorMessage}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-gutter-xs shrink-0">
                      <span
                        className={
                          item.status === 'expired' || item.status === 'failed'
                            ? 'px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-sm'
                            : 'px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm'
                        }
                      >
                        {item.status === 'expired'
                          ? 'Expired'
                          : item.status === 'failed'
                            ? 'Retry needed'
                            : 'Pending sync'}
                      </span>
                      {(item.status === 'expired' || item.status === 'failed') && (
                        <button
                          type="button"
                          onClick={() => dismissQueuedItem(item.clientRequestId)}
                          className="min-h-[36px] px-3 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-sm"
                        >
                          Dismiss
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* ROUTE TAB */}
          {tab === 'route' && (
            <>
              <section className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
                <div className="flex flex-wrap items-center gap-gutter-lg bg-surface-container rounded-lg px-gutter-lg py-gutter-md">
                  <div>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      Delivered today ({formatBusinessDate(overview?.todayIst ?? getIstDate())})
                    </span>
                    <p className="font-headline text-headline-sm text-on-success-container tabular-nums">
                      {overview?.todayDeliveredCount ?? 0} households ·{' '}
                      {formatLitres(overview?.todayTotalMl ?? 0)}
                    </p>
                  </div>
                </div>

                <div
                  className="inline-flex items-center gap-gutter-xs p-1 rounded-md bg-surface-container border border-outline-variant self-start"
                  role="group"
                  aria-label="Delivery session"
                >
                  <button
                    type="button"
                    onClick={() => setSession('morning')}
                    className={
                      session === 'morning'
                        ? 'min-h-[44px] px-gutter-md py-2 rounded-sm bg-primary text-on-primary font-label text-label-md flex items-center gap-1.5'
                        : 'min-h-[44px] px-gutter-md py-2 rounded-sm text-on-surface font-label text-label-md flex items-center gap-1.5'
                    }
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      wb_sunny
                    </span>
                    <span>Morning</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSession('evening')}
                    className={
                      session === 'evening'
                        ? 'min-h-[44px] px-gutter-md py-2 rounded-sm bg-primary text-on-primary font-label text-label-md flex items-center gap-1.5'
                        : 'min-h-[44px] px-gutter-md py-2 rounded-sm text-on-surface font-label text-label-md flex items-center gap-1.5'
                    }
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      dark_mode
                    </span>
                    <span>Evening</span>
                  </button>
                </div>
              </section>

              {/* Selected Customer Quantity Entry Card */}
              {selectedCustomer && (
                <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border-2 border-primary shadow-sm flex flex-col gap-gutter-md">
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <div>
                      <h2 className="font-headline text-title-lg text-on-surface">
                        Add {session === 'morning' ? 'Morning' : 'Evening'} Milk ·{' '}
                        {selectedCustomer.name}
                      </h2>
                      <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                        {formatIndianPhone(selectedCustomer.phone)} · Date is fixed to today (IST)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedCustomer(null)}
                      aria-label="Cancel selection"
                      className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                    >
                      <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                        close
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm bg-surface-container rounded-md px-gutter-md py-gutter-sm">
                    <span className="font-label text-label-md text-on-surface-variant">
                      Selected quantity
                    </span>
                    <div className="flex items-center gap-gutter-sm">
                      <span className="font-headline text-headline-sm text-on-surface tabular-nums">
                        {formatLitres(quantityMl)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuantityMl(0)}
                        className="min-h-[36px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant font-label text-label-sm text-on-surface"
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-gutter-xs">
                    {MILK_QUICK_QUANTITIES_ML.map((ml) => (
                      <button
                        key={ml}
                        type="button"
                        onClick={() => setQuantityMl((prev) => prev + ml)}
                        className="min-h-[48px] rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-md tabular-nums hover:border-primary"
                      >
                        + {formatLitres(ml)}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap justify-end gap-gutter-sm">
                    <button
                      type="button"
                      onClick={() => setSelectedCustomer(null)}
                      className="min-h-[48px] px-gutter-lg rounded-md bg-surface-container text-on-surface font-label text-label-md"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={saving || quantityMl <= 0}
                      onClick={() => void handleSaveEntry()}
                      className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50"
                    >
                      {saving
                        ? 'Saving...'
                        : `Save ${session === 'morning' ? 'Morning' : 'Evening'} (${formatLitres(quantityMl)})`}
                    </button>
                  </div>
                </section>
              )}

              {/* Searchable Customer Picker */}
              <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                  <h2 className="font-headline text-title-lg text-on-surface">
                    Active Customers ({overview?.total ?? 0})
                  </h2>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search name or phone..."
                    className="w-full sm:w-72 min-h-[44px] px-gutter-md rounded-md bg-surface-container-low border border-outline-variant text-body-md text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>

                {loading && !overview ? (
                  <p className="font-body text-body-md text-on-surface-variant">
                    Loading customers...
                  </p>
                ) : (overview?.customers.length ?? 0) === 0 ? (
                  <p className="font-body text-body-md text-on-surface-variant">
                    No active customers match your search.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
                    {overview!.customers.map((c) => {
                      const sessionMl =
                        session === 'morning' ? c.todayMorningMl : c.todayEveningMl;
                      const alreadyDelivered = sessionMl !== null;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCustomer(c);
                            setQuantityMl(1000);
                          }}
                          className={`min-h-[64px] p-gutter-md rounded-md border flex items-center justify-between gap-gutter-sm text-left transition-colors ${
                            alreadyDelivered
                              ? 'bg-surface-container-low border-outline-variant'
                              : 'bg-surface-container-lowest border-outline-variant hover:bg-surface-container hover:border-primary'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="font-headline text-title-md text-on-surface truncate">
                              {c.name}
                            </p>
                            <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                              {formatIndianPhone(c.phone)}
                            </p>
                          </div>
                          {alreadyDelivered ? (
                            <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0 tabular-nums">
                              {formatLitres(sessionMl)} saved
                            </span>
                          ) : (
                            <span className="px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm shrink-0">
                              Pending
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-gutter-sm border-t border-outline-variant">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="min-h-[40px] px-gutter-md rounded-md bg-surface-container border border-outline-variant font-label text-label-sm disabled:opacity-50"
                    >
                      Previous
                    </button>
                    <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                      Page {page} of {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="min-h-[40px] px-gutter-md rounded-md bg-surface-container border border-outline-variant font-label text-label-sm disabled:opacity-50"
                    >
                      Next
                    </button>
                  </div>
                )}
              </section>
            </>
          )}

          {/* READ-ONLY CUSTOMER BILLS TAB */}
          {tab === 'bills' && (
            <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
              <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-headline text-title-lg text-on-surface">
                    Customer Bills · {formatMonthLabel(month)}
                  </h2>
                  <p className="font-body text-label-sm text-on-surface-variant">Read-only view</p>
                </div>
                <div className="flex flex-wrap items-center gap-gutter-sm w-full sm:w-auto">
                  <div className="inline-flex items-center gap-0.5 min-h-[44px] px-1 rounded-full bg-surface-container border border-outline-variant">
                    <button
                      type="button"
                      aria-label="Previous billing month"
                      onClick={() => {
                        setMonth((m) => shiftMonth(m, -1));
                        setPage(1);
                      }}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        chevron_left
                      </span>
                    </button>
                    <span className="font-label text-label-sm text-on-surface px-2 tabular-nums whitespace-nowrap">
                      {formatMonthLabel(month)}
                    </span>
                    <button
                      type="button"
                      aria-label="Next billing month"
                      disabled={month >= getIstMonth()}
                      onClick={() => {
                        setMonth((m) => shiftMonth(m, 1));
                        setPage(1);
                      }}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest disabled:opacity-40"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        chevron_right
                      </span>
                    </button>
                  </div>
                  <input
                    type="search"
                    autoComplete="off"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search customer..."
                    className="w-full sm:w-64 min-h-[44px] px-gutter-md rounded-md bg-surface-container-low border border-outline-variant text-body-md"
                  />
                </div>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-container text-on-surface">
                    <tr>
                      <th className="px-gutter-md py-3 font-label text-label-sm">Customer</th>
                      <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                        Month Bill
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                        Paid
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                        Due / Advance
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {(overview?.customers ?? []).map((c) => (
                      <tr key={c.id}>
                        <td className="px-gutter-md py-3">
                          <p className="font-label text-label-md text-on-surface">{c.name}</p>
                          <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                            {formatIndianPhone(c.phone)}
                          </p>
                        </td>
                        <td className="px-gutter-md py-3 font-body text-body-md text-on-surface tabular-nums">
                          {c.billFinalAmountPaise !== null
                            ? formatInr(c.billFinalAmountPaise)
                            : '—'}
                        </td>
                        <td className="px-gutter-md py-3 font-body text-body-md text-on-surface tabular-nums">
                          {formatInr(c.paidForMonthPaise)}
                        </td>
                        <td
                          className={`px-gutter-md py-3 font-label text-label-md tabular-nums ${
                            c.duePaise > 0
                              ? 'text-error'
                              : c.advancePaise > 0
                                ? 'text-primary'
                                : 'text-on-surface-variant'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-gutter-sm">
                            <span>
                              {c.duePaise > 0
                                ? formatInr(c.duePaise)
                                : c.advancePaise > 0
                                  ? `- ${formatInr(c.advancePaise)} adv`
                                  : '₹0'}
                            </span>
                            <button
                              type="button"
                              onClick={() => openBillModal(c)}
                              className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-md bg-surface-container text-primary border border-outline-variant hover:border-primary font-label text-label-sm whitespace-nowrap"
                            >
                              <span
                                className="material-symbols-outlined text-body-lg"
                                aria-hidden="true"
                              >
                                visibility
                              </span>
                              <span>View bill</span>
                            </button>
                          </div>
                        </td>
                        <td className="px-gutter-md py-3">
                          {c.paymentStatus ? (
                            <PaymentStatusChip status={c.paymentStatus} />
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm">
                              No bill
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* PAYMENTS TAB */}
          {tab === 'payments' && (
            <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
              <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-headline text-title-lg text-on-surface">
                    My Payments · {formatMonthLabel(month)}
                  </h2>
                  <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                    Total received this month: {formatInr(payData?.totalPaidPaise ?? 0)}
                  </p>
                </div>
                <select
                  aria-label="Select payment month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="min-h-[40px] px-3 rounded-full bg-surface-container border border-outline-variant font-label text-label-sm tabular-nums"
                >
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatMonthLabel(m)}
                    </option>
                  ))}
                </select>
              </header>

              {(payData?.payments.length ?? 0) === 0 ? (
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
                        {p.reference && (
                          <p className="font-body text-label-sm text-on-surface-variant">
                            Ref: {p.reference}
                          </p>
                        )}
                      </div>
                      <span className="font-headline text-title-md text-on-success-container tabular-nums">
                        {formatInr(p.amountPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </main>
      </div>

      {/* Read-only Complete Bill View Modal */}
      {billModalCustomer && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md overflow-y-auto"
          onClick={() => setBillModalCustomer(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deliveryBillModalTitle"
            className="w-full max-w-2xl bg-surface-container-lowest rounded-lg border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md my-auto max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-gutter-sm border-b border-outline-variant pb-gutter-sm">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <h2
                    id="deliveryBillModalTitle"
                    className="font-headline text-headline-sm text-on-surface truncate"
                  >
                    {billModalCustomer.name}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label text-label-sm">
                    Read-only
                  </span>
                </div>
                <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {formatIndianPhone(billModalCustomer.phone)}
                </p>
              </div>

              <div className="flex items-center gap-gutter-xs shrink-0">
                <div className="inline-flex items-center gap-0.5 min-h-[36px] px-1 rounded-full bg-surface-container border border-outline-variant">
                  <button
                    type="button"
                    aria-label="Previous bill month"
                    disabled={billModalLoading}
                    onClick={() => changeBillModalMonth(shiftMonth(billModalMonth, -1))}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      chevron_left
                    </span>
                  </button>
                  <span className="font-label text-label-sm text-on-surface px-1.5 tabular-nums whitespace-nowrap">
                    {formatMonthLabel(billModalMonth)}
                  </span>
                  <button
                    type="button"
                    aria-label="Next bill month"
                    disabled={billModalLoading || billModalMonth >= getIstMonth()}
                    onClick={() => changeBillModalMonth(shiftMonth(billModalMonth, 1))}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      chevron_right
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setBillModalCustomer(null)}
                  aria-label="Close bill view"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
            </header>

            {billModalError && (
              <div
                role="alert"
                className="rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md"
              >
                {billModalError}
              </div>
            )}

            {billModalLoading ? (
              <p className="py-gutter-lg text-center font-body text-body-md text-on-surface-variant">
                Loading bill details for {formatMonthLabel(billModalMonth)}...
              </p>
            ) : (
              <>
                {/* Bill Summary Breakdown */}
                {billModalBill ? (
                  <section className="rounded-lg bg-surface-container-low border border-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <span className="font-headline text-title-md text-on-surface">
                        {formatMonthLabel(billModalBill.month, true)} Bill Summary
                      </span>
                      <PaymentStatusChip status={billModalBill.paymentStatus} />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm text-body-md tabular-nums">
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          Total Milk
                        </span>
                        <span className="font-label text-label-lg text-on-surface">
                          {formatLitres(billModalBill.totalMl)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          Price / L
                        </span>
                        <span className="font-label text-label-lg text-on-surface">
                          {formatInr(billModalBill.priceSnapshotPaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          Milk Charges
                        </span>
                        <span className="font-label text-label-lg text-on-surface">
                          {formatInr(billModalBill.milkChargesPaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          Previous Due
                        </span>
                        <span className="font-label text-label-lg text-on-surface">
                          {formatInr(billModalBill.previousDuePaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          Advance Applied
                        </span>
                        <span className="font-label text-label-lg text-primary">
                          - {formatInr(billModalBill.advanceAppliedPaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          Final Amount
                        </span>
                        <span className="font-headline text-title-md text-on-surface">
                          {formatInr(billModalBill.finalAmountPaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          Paid (this month)
                        </span>
                        <span className="font-label text-label-lg text-on-success-container">
                          {formatInr(billModalBill.paidForMonthPaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          Remaining Due
                        </span>
                        <span
                          className={`font-label text-label-lg ${
                            billModalBill.remainingForMonthPaise > 0
                              ? 'text-error'
                              : 'text-on-surface'
                          }`}
                        >
                          {formatInr(billModalBill.remainingForMonthPaise)}
                        </span>
                      </div>
                    </div>
                  </section>
                ) : (
                  <section className="rounded-lg bg-surface-container-low border border-outline-variant p-gutter-md flex flex-col gap-1">
                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <span className="font-headline text-title-md text-on-surface">
                        No bill generated yet for {formatMonthLabel(billModalMonth)}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm">
                        No bill
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                      Milk recorded: {formatLitres(billModalMilk?.totalMl ?? 0)} (
                      {formatLitres(billModalMilk?.morningMl ?? 0)} Morning ·{' '}
                      {formatLitres(billModalMilk?.eveningMl ?? 0)} Evening)
                    </p>
                  </section>
                )}

                {/* Overall Ledger Balance */}
                {billModalPayments && (
                  <div className="rounded-md bg-surface-container px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm tabular-nums">
                    <span className="font-label text-label-md text-on-surface-variant">
                      Overall account balance
                    </span>
                    <span
                      className={`font-headline text-title-md ${
                        billModalPayments.ledger.duePaise > 0
                          ? 'text-error'
                          : 'text-on-success-container'
                      }`}
                    >
                      {billModalPayments.ledger.advancePaise > 0
                        ? `${formatInr(billModalPayments.ledger.advancePaise)} advance`
                        : `${formatInr(billModalPayments.ledger.duePaise)} due`}
                    </span>
                  </div>
                )}

                {/* Day-wise Milk Entries */}
                <section className="border border-outline-variant rounded-md overflow-hidden">
                  <header className="px-gutter-md py-2 bg-surface-container flex items-center justify-between">
                    <h3 className="font-label text-label-md text-on-surface">
                      Daily Milk Entries · {formatMonthLabel(billModalMonth)}
                    </h3>
                    <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                      {billModalMilk?.entries.length ?? 0} entries
                    </span>
                  </header>
                  {(billModalMilk?.entries.length ?? 0) === 0 ? (
                    <p className="p-gutter-md font-body text-body-md text-on-surface-variant">
                      No milk entries recorded for {formatMonthLabel(billModalMonth)}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-surface-container-low text-on-surface-variant">
                          <tr>
                            <th className="px-gutter-md py-2 font-label text-label-sm">Date</th>
                            <th className="px-gutter-md py-2 font-label text-label-sm">Session</th>
                            <th className="px-gutter-md py-2 font-label text-label-sm tabular-nums">
                              Qty
                            </th>
                            <th className="px-gutter-md py-2 font-label text-label-sm text-right tabular-nums">
                              Amount
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant">
                          {billModalMilk!.entries.map((entry) => (
                            <tr key={entry.id}>
                              <td className="px-gutter-md py-2 font-body text-body-md text-on-surface tabular-nums">
                                {formatBusinessDate(entry.date)}
                              </td>
                              <td className="px-gutter-md py-2 font-body text-body-md text-on-surface">
                                {entry.session === 'morning' ? 'Morning' : 'Evening'}
                              </td>
                              <td className="px-gutter-md py-2 font-label text-label-md text-on-surface tabular-nums">
                                {formatLitres(entry.quantityMl)}
                              </td>
                              <td className="px-gutter-md py-2 font-body text-body-md text-on-surface text-right tabular-nums">
                                {entry.amountPaise !== null ? formatInr(entry.amountPaise) : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* Payments for Selected Month */}
                <section className="border border-outline-variant rounded-md overflow-hidden">
                  <header className="px-gutter-md py-2 bg-surface-container flex items-center justify-between">
                    <h3 className="font-label text-label-md text-on-surface">
                      Payments · {formatMonthLabel(billModalMonth)}
                    </h3>
                    <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                      {formatInr(billModalPayments?.monthPaidPaise ?? 0)}
                    </span>
                  </header>
                  {(billModalPayments?.payments.length ?? 0) === 0 ? (
                    <p className="p-gutter-md font-body text-body-md text-on-surface-variant">
                      No payments recorded for {formatMonthLabel(billModalMonth)}.
                    </p>
                  ) : (
                    <div className="divide-y divide-outline-variant">
                      {billModalPayments!.payments.map((p) => (
                        <div
                          key={p.id}
                          className="px-gutter-md py-2 flex items-center justify-between gap-gutter-sm text-body-md tabular-nums"
                        >
                          <div>
                            <p className="font-label text-label-md text-on-surface">
                              {formatBusinessDate(p.paidOn)} · {METHOD_LABELS[p.method]}
                            </p>
                            <p className="font-body text-label-sm text-on-surface-variant">
                              {p.receiptNumber}
                              {p.reference ? ` · Ref: ${p.reference}` : ''}
                            </p>
                          </div>
                          <span className="font-label text-label-md text-on-success-container">
                            {formatInr(p.amountPaise)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Quick Switcher for Earlier Bill Months */}
                {billModalAllBills.length > 1 && (
                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    <span className="font-label text-label-sm text-on-surface-variant mr-1">
                      Other bills:
                    </span>
                    {billModalAllBills.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => changeBillModalMonth(b.month)}
                        className={
                          b.month === billModalMonth
                            ? 'px-3 py-1 rounded-full bg-primary text-on-primary font-label text-label-sm tabular-nums'
                            : 'px-3 py-1 rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-sm tabular-nums hover:border-primary'
                        }
                      >
                        {formatMonthLabel(b.month)}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            <footer className="flex justify-end pt-gutter-xs border-t border-outline-variant">
              <button
                type="button"
                onClick={() => setBillModalCustomer(null)}
                className="min-h-[44px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-md"
              >
                Close
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface-container-lowest border-t border-outline-variant grid grid-cols-4"
        aria-label="Delivery mobile navigation"
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={
              tab === item.id
                ? 'flex flex-col items-center justify-center py-2 text-primary font-label text-label-sm'
                : 'flex flex-col items-center justify-center py-2 text-on-surface-variant font-label text-label-sm'
            }
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              {item.icon}
            </span>
            <span>{item.label.replace("Today's ", '').replace('Customer ', '').replace('My ', '')}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => void logout().then(() => navigate('/login', { replace: true }))}
          className="flex flex-col items-center justify-center py-2 text-on-surface-variant font-label text-label-sm"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            logout
          </span>
          <span>Sign out</span>
        </button>
      </nav>
    </div>
  );
}
