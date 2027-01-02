import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DELIVERY_ROUTE_FILTERS,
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
  type DeliveryRouteFilter,
  type MilkSession,
  type PaymentMethod,
  getInitials,
  type WorkerPaymentsResponse,
} from '@raithupaladairy/shared';
import NotificationBell from '../components/NotificationBell';
import { PaymentStatusChip } from '../components/PaymentStatusChip';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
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
const METHOD_LABEL_KEYS: Record<PaymentMethod, 'methodCash' | 'methodUpi' | 'methodBankTransfer' | 'methodOther'> = {
  cash: 'methodCash',
  upi: 'methodUpi',
  bank: 'methodBankTransfer',
  other: 'methodOther',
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

function getDefaultRouteFilter(): 'morning' | 'evening' {
  const istHour = new Date(Date.now() + 330 * 60_000).getUTCHours();
  return istHour < 12 ? 'morning' : 'evening';
}

export default function DeliveryDashboardPage() {
  const { user, logout, updateLanguagePreference } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const navigate = useNavigate();

  const handleToggleLang = () => {
    const next = lang === 'en' ? 'te' : 'en';
    setLang(next);
    void updateLanguagePreference(next);
  };

  const [tab, setTab] = useState<DeliveryTab>('route');
  const [month, setMonth] = useState(getIstMonth());
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [session, setSession] = useState<MilkSession>(() => getDefaultRouteFilter());
  const [routeFilter, setRouteFilter] = useState<DeliveryRouteFilter>(() =>
    getDefaultRouteFilter(),
  );
  const [pendingOnly, setPendingOnly] = useState(false);
  const [quantityMl, setQuantityMl] = useState<number>(0);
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
      setBillModalError(err instanceof ApiError ? err.message : t('failedLoadBillDetails'));
    } finally {
      setBillModalLoading(false);
    }
  }, [t]);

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
        session: routeFilter,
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
  }, [month, page, routeFilter, search, showToast, withSlowConnectingHint]);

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
          showToast(true, `${t('syncedPrefix')}: ${item.customerName} (${formatLitres(item.quantityMl)}).`);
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
      showToast(false, t('buildQtyGtZero'));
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
        `${t('savedLabel')}: ${formatLitres(quantityMl)} (${session === 'morning' ? t('morning') : t('evening')}) · ${selectedCustomer.name}.`,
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
          `${t('savedOfflinePrefix')} ${selectedCustomer.name} (${formatLitres(quantityMl)}) ${t('asPendingSync')}`,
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

  const navItems: { id: DeliveryTab; label: string; mobileLabel: string; icon: string }[] = [
    { id: 'route', label: t('todaysRoute'), mobileLabel: t('tabRoute'), icon: 'local_shipping' },
    { id: 'bills', label: t('customerBills'), mobileLabel: t('tabBills'), icon: 'receipt_long' },
    { id: 'payments', label: t('myPayments'), mobileLabel: t('tabPayments'), icon: 'payments' },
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
              <span className="font-headline text-title-md text-on-surface">{t('brand')}</span>
              <span className="font-body text-label-sm text-on-surface-variant">
                {t('deliveryPortal')}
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
              <span>{t('signOut')}</span>
            </button>
          </nav>
        </div>

        <div className="p-gutter-sm rounded-md bg-surface-container text-on-surface flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-surface-variant">{t('todayIstLabel')}</span>
          <span className="font-label text-label-md text-on-surface tabular-nums">
            {formatIstShortDate(new Date())}
          </span>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-24 lg:pb-0">
        <header className="sticky top-0 z-20 bg-surface border-b border-outline-variant px-gutter-md lg:px-gutter-xl h-16 lg:h-20 flex items-center justify-between gap-gutter-sm">
          <h1 className="font-headline text-title-lg lg:text-headline-md text-on-surface truncate">
            {navItems.find((n) => n.id === tab)?.label ?? t('todaysRoute')}
          </h1>

          <div className="flex items-center gap-gutter-xs sm:gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={handleToggleLang}
              className="min-h-[40px] px-3 rounded-full bg-surface-container border border-outline-variant font-label text-label-sm text-on-surface hover:border-primary whitespace-nowrap"
            >
              {lang === 'en' ? 'తెలుగు' : 'EN'}
            </button>
            {!isOnline && (
              <span className="px-2.5 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                {t('offlineBadge')}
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
              <span>{t('connectingWakeup')}</span>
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
                  {t('offlineQueueTitle')} ({offlineQueue.length})
                </h2>
                <button
                  type="button"
                  onClick={() => void syncOfflineQueue()}
                  className="min-h-[36px] px-3 rounded-md bg-primary text-on-primary font-label text-label-sm"
                >
                  {t('retrySyncBtn')}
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
                        {item.customerName} · {item.session === 'morning' ? t('morning') : t('evening')} ·{' '}
                        {formatLitres(item.quantityMl)} ({item.queuedDateIst})
                      </span>
                      {item.status === 'expired' ? (
                        <span className="font-body text-label-sm text-error">
                          {t('expiredEntryMsg')}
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
                          ? t('expiredEntry')
                          : item.status === 'failed'
                            ? t('failedSync')
                            : t('pendingSync')}
                      </span>
                      {(item.status === 'expired' || item.status === 'failed') && (
                        <button
                          type="button"
                          onClick={() => dismissQueuedItem(item.clientRequestId)}
                          className="min-h-[36px] px-3 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-sm"
                        >
                          {t('dismissBtn')}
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
                      {t('deliveredToday')} ({formatBusinessDate(overview?.todayIst ?? getIstDate())})
                    </span>
                    <p className="font-headline text-headline-sm text-on-success-container tabular-nums">
                      {overview?.todayDeliveredCount ?? 0} {t('householdsLabel')} ·{' '}
                      {formatLitres(overview?.todayTotalMl ?? 0)}
                    </p>
                    {overview?.sessionDeliveredCount !== undefined &&
                      overview?.sessionPendingCount !== undefined && (
                        <p className="font-body text-label-sm text-on-surface-variant tabular-nums mt-0.5">
                          {routeFilter === 'morning'
                            ? t('morning')
                            : routeFilter === 'evening'
                              ? t('evening')
                              : routeFilter === 'both'
                                ? t('scheduleBoth')
                                : t('allFilter')}
                          : {overview.sessionDeliveredCount} {t('savedLabel')} ·{' '}
                          {overview.sessionPendingCount} {t('pendingLabel')}
                        </p>
                      )}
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
                    <span>{t('morning')}</span>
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
                    <span>{t('evening')}</span>
                  </button>
                </div>
              </section>

              {/* Selected Customer Quantity Entry Card */}
              {selectedCustomer && (
                <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border-2 border-primary shadow-sm flex flex-col gap-gutter-md">
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <div>
                      <h2 className="font-headline text-title-lg text-on-surface">
                        {t('addMilkTitle')} ({session === 'morning' ? t('morning') : t('evening')}) ·{' '}
                        {selectedCustomer.name}
                      </h2>
                      <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                        {formatIndianPhone(selectedCustomer.phone)} · {t('fixedTodayIst')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedCustomer(null)}
                      aria-label={t('commonCancel')}
                      className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                    >
                      <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                        close
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm bg-surface-container rounded-md px-gutter-md py-gutter-sm">
                    <span className="font-label text-label-md text-on-surface-variant">
                      {t('selectedQuantity')}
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
                        {t('resetBtn')}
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
                      {t('commonCancel')}
                    </button>
                    <button
                      type="button"
                      disabled={saving || quantityMl <= 0}
                      onClick={() => void handleSaveEntry()}
                      className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50"
                    >
                      {saving
                        ? t('commonSaving')
                        : `${t('commonSave')} (${session === 'morning' ? t('morning') : t('evening')} · ${formatLitres(quantityMl)})`}
                    </button>
                  </div>
                </section>
              )}

              {/* Searchable Customer Picker */}
              <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
                <div
                  className="flex flex-wrap items-center gap-gutter-xs"
                  role="tablist"
                  aria-label={t('deliveryScheduleLabel')}
                >
                  {DELIVERY_ROUTE_FILTERS.map((rf) => {
                    const active = routeFilter === rf;
                    const count = overview?.sessionCounts?.[rf];
                    const label =
                      rf === 'morning'
                        ? t('morning')
                        : rf === 'evening'
                          ? t('evening')
                          : rf === 'both'
                            ? t('scheduleBoth')
                            : t('allFilter');
                    return (
                      <button
                        key={rf}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setRouteFilter(rf);
                          setPage(1);
                          if (rf === 'morning' || rf === 'evening') {
                            setSession(rf);
                          }
                        }}
                        className={
                          active
                            ? 'min-h-[40px] px-4 rounded-full bg-primary text-on-primary font-label text-label-md whitespace-nowrap'
                            : 'min-h-[40px] px-4 rounded-full bg-surface-container text-on-surface border border-outline-variant hover:border-primary font-label text-label-md whitespace-nowrap'
                        }
                      >
                        {label}
                        {typeof count === 'number' ? ` (${count})` : ''}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-headline text-title-lg text-on-surface">
                      {t('activeCustomers')} ({overview?.total ?? 0})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setPendingOnly((v) => !v)}
                      className={`inline-flex items-center gap-1 min-h-[34px] px-3 rounded-full border font-label text-label-sm transition-colors ${
                        pendingOnly
                          ? 'bg-warning-container border-warning text-on-warning-container'
                          : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:border-primary'
                      }`}
                    >
                      <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                        {pendingOnly ? 'filter_alt' : 'hourglass_empty'}
                      </span>
                      <span>{pendingOnly ? 'Showing Pending Only' : 'Pending Only'}</span>
                    </button>
                  </div>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder={t('searchNameOrPhone')}
                    className="w-full sm:w-72 min-h-[44px] px-gutter-md rounded-md bg-surface-container-low border border-outline-variant text-body-md text-on-surface focus:border-primary focus:outline-none"
                  />
                </div>

                {overview && overview.customers.length > 0 && (() => {
                  const totalLoaded = overview.customers.length;
                  const doneCount = overview.customers.filter((c) =>
                    session === 'morning' ? c.todayMorningMl !== null : c.todayEveningMl !== null,
                  ).length;
                  const pendCount = totalLoaded - doneCount;
                  const pct = totalLoaded > 0 ? Math.round((doneCount / totalLoaded) * 100) : 0;
                  return (
                    <div className="flex flex-col gap-1.5 bg-surface-container-low rounded-md p-3 border border-outline-variant/60">
                      <div className="flex items-center justify-between text-label-sm font-label tabular-nums">
                        <span className="text-on-success-container">✓ {doneCount} done</span>
                        <span className="text-on-surface-variant">{pct}%</span>
                        <span className={pendCount > 0 ? 'text-on-warning-container' : 'text-primary'}>
                          ⏳ {pendCount} pending
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })()}

                {loading && !overview ? (
                  <p className="font-body text-body-md text-on-surface-variant">
                    {t('loadingCustomers')}
                  </p>
                ) : (overview?.customers.length ?? 0) === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                    <p className="font-body text-body-md text-on-surface-variant">
                      {routeFilter !== 'all' && !search.trim()
                        ? t('noCustomersInSession')
                        : t('noCustomersMatch')}
                    </p>
                    {routeFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => {
                          setRouteFilter('all');
                          setPage(1);
                        }}
                        className="min-h-[38px] px-4 rounded-full bg-surface-container border border-outline-variant hover:border-primary font-label text-label-sm text-primary"
                      >
                        {t('viewAllCustomersBtn')}
                      </button>
                    )}
                  </div>
                ) : (
                  (() => {
                    const visibleCustomers = pendingOnly
                      ? overview!.customers.filter((c) =>
                          session === 'morning' ? c.todayMorningMl === null : c.todayEveningMl === null,
                        )
                      : overview!.customers;
                    if (visibleCustomers.length === 0) {
                      return (
                        <div className="rounded-md bg-success-container/50 p-gutter-lg text-center flex flex-col items-center gap-1">
                          <span className="material-symbols-outlined text-headline-sm text-primary" aria-hidden="true">
                            task_alt
                          </span>
                          <p className="font-label text-label-lg text-on-success-container">
                            All caught up — no pending deliveries!
                          </p>
                        </div>
                      );
                    }
                    const groups: Array<{
                      key: string;
                      label: string;
                      items: DeliveryCustomerOverviewDTO[];
                    }> = [];
                    for (const c of visibleCustomers) {
                      const key = c.deliverySchedule ?? 'unassigned';
                      const label =
                        key === 'morning'
                          ? t('morning')
                          : key === 'evening'
                            ? t('evening')
                            : key === 'both'
                              ? t('scheduleBoth')
                              : t('scheduleUnassigned');
                      const last = groups[groups.length - 1];
                      if (last && last.key === key) {
                        last.items.push(c);
                      } else {
                        groups.push({ key, label, items: [c] });
                      }
                    }
                    const showHeaders = groups.length > 1 || routeFilter === 'all';
                    return (
                      <div className="flex flex-col gap-gutter-md">
                        {groups.map((group) => (
                          <div key={group.key} className="flex flex-col gap-gutter-xs">
                            {showHeaders && (
                              <h3 className="font-label text-label-sm text-on-surface-variant uppercase tracking-wide px-1">
                                {group.label} ({group.items.length})
                              </h3>
                            )}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
                              {group.items.map((c) => {
                                const sessionMl =
                                  session === 'morning' ? c.todayMorningMl : c.todayEveningMl;
                                const alreadyDelivered = sessionMl !== null;
                                const telHref = `tel:${c.phone.replace(/\s+/g, '')}`;
                                return (
                                  <div
                                    key={c.id}
                                    className={`min-h-[68px] p-gutter-md rounded-md border border-l-4 flex items-center justify-between gap-gutter-sm transition-colors ${
                                      alreadyDelivered
                                        ? 'bg-surface-container-low border-outline-variant border-l-primary'
                                        : 'bg-surface-container-lowest border-outline-variant border-l-warning hover:bg-surface-container hover:border-primary'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedCustomer(c);
                                        setQuantityMl(0);
                                        if (routeFilter === 'morning' || routeFilter === 'evening') {
                                          setSession(routeFilter);
                                        }
                                      }}
                                      className="flex-1 min-w-0 text-left flex items-center justify-between gap-gutter-sm"
                                    >
                                      <div className="min-w-0">
                                        <p className="font-headline text-title-md text-on-surface truncate flex items-center gap-1.5">
                                          {c.customerCode && (
                                            <span className="px-2 py-0.5 rounded-md bg-secondary-container text-on-secondary-container font-label text-label-sm tabular-nums shrink-0">
                                              {c.customerCode}
                                            </span>
                                          )}
                                          <span className="truncate">{c.name}</span>
                                        </p>
                                        <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                                          {formatIndianPhone(c.phone)} · {group.label}
                                        </p>
                                      </div>
                                      {alreadyDelivered ? (
                                        <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0 tabular-nums">
                                          ✓ {formatLitres(sessionMl)}
                                        </span>
                                      ) : (
                                        <span className="px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm shrink-0">
                                          ⏳ {t('pendingLabel')}
                                        </span>
                                      )}
                                    </button>
                                    <a
                                      href={telHref}
                                      aria-label={`Call ${c.name}`}
                                      className="w-10 h-10 rounded-full bg-success-container text-on-success-container flex items-center justify-center shrink-0 hover:opacity-90"
                                    >
                                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                        call
                                      </span>
                                    </a>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()
                )}

                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-gutter-sm border-t border-outline-variant">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="min-h-[40px] px-gutter-md rounded-md bg-surface-container border border-outline-variant font-label text-label-sm disabled:opacity-50"
                    >
                      {t('previousBtn')}
                    </button>
                    <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                      {t('pageOfLabel')} {page} {t('ofLabel')} {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="min-h-[40px] px-gutter-md rounded-md bg-surface-container border border-outline-variant font-label text-label-sm disabled:opacity-50"
                    >
                      {t('nextBtn')}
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
                    {t('customerBills')} · {formatMonthLabel(month)}
                  </h2>
                  <p className="font-body text-label-sm text-on-surface-variant">{t('readOnlyView')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-gutter-sm w-full sm:w-auto">
                  <div className="inline-flex items-center gap-0.5 min-h-[44px] px-1 rounded-full bg-surface-container border border-outline-variant">
                    <button
                      type="button"
                      aria-label={t('prevMonth')}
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
                      aria-label={t('nextMonth')}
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
                    placeholder={t('searchCustomerPlaceholder')}
                    className="w-full sm:w-64 min-h-[44px] px-gutter-md rounded-md bg-surface-container-low border border-outline-variant text-body-md"
                  />
                </div>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-container text-on-surface">
                    <tr>
                      <th className="px-gutter-md py-3 font-label text-label-sm">{t('customerLabel')}</th>
                      <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                        {t('monthBillCol')}
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                        {t('paidLabel')}
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm tabular-nums">
                        {t('dueAdvanceCol')}
                      </th>
                      <th className="px-gutter-md py-3 font-label text-label-sm">{t('statusLabel')}</th>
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
                                  ? `- ${formatInr(c.advancePaise)} ${t('advance')}`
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
                              <span>{t('viewBillBtn')}</span>
                            </button>
                          </div>
                        </td>
                        <td className="px-gutter-md py-3">
                          {c.paymentStatus ? (
                            <PaymentStatusChip status={c.paymentStatus} />
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm">
                              {t('noBillShort')}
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
                    {t('myPayments')} · {formatMonthLabel(month)}
                  </h2>
                  <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                    {t('totalReceivedMonth')}: {formatInr(payData?.totalPaidPaise ?? 0)}
                  </p>
                </div>
                <select
                  aria-label={t('selectMonthLabel')}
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
                  {t('noPaymentsYetFor')} {formatMonthLabel(month, true)}.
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
                        {p.reference && (
                          <p className="font-body text-label-sm text-on-surface-variant">
                            {t('refShort')}: {p.reference}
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
                    {t('readOnlyLabel')}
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
                    aria-label={t('prevMonth')}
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
                    aria-label={t('nextMonth')}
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
                  aria-label={t('commonClose')}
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
                {t('loadingBillDetails')} {formatMonthLabel(billModalMonth)}...
              </p>
            ) : (
              <>
                {/* Bill Summary Breakdown */}
                {billModalBill ? (
                  <section className="rounded-lg bg-surface-container-low border border-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <span className="font-headline text-title-md text-on-surface">
                        {formatMonthLabel(billModalBill.month, true)} · {t('billSummary')}
                      </span>
                      <PaymentStatusChip status={billModalBill.paymentStatus} />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm text-body-md tabular-nums">
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          {t('totalThisMonth')}
                        </span>
                        <span className="font-label text-label-lg text-on-surface">
                          {formatLitres(billModalBill.totalMl)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          {t('pricePerLitre')}
                        </span>
                        <span className="font-label text-label-lg text-on-surface">
                          {formatInr(billModalBill.priceSnapshotPaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          {t('milkCharges')}
                        </span>
                        <span className="font-label text-label-lg text-on-surface">
                          {formatInr(billModalBill.milkChargesPaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          {t('previousDue')}
                        </span>
                        <span className="font-label text-label-lg text-on-surface">
                          {formatInr(billModalBill.previousDuePaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          {t('advanceApplied')}
                        </span>
                        <span className="font-label text-label-lg text-primary">
                          - {formatInr(billModalBill.advanceAppliedPaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          {t('finalAmount')}
                        </span>
                        <span className="font-headline text-title-md text-on-surface">
                          {formatInr(billModalBill.finalAmountPaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          {t('paidLabel')}
                        </span>
                        <span className="font-label text-label-lg text-on-success-container">
                          {formatInr(billModalBill.paidForMonthPaise)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-label-sm text-on-surface-variant">
                          {t('remainingBalance')}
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
                        {t('noBillGeneratedYetFor')} {formatMonthLabel(billModalMonth)}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm">
                        {t('noBillShort')}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                      {t('milkRecordedLabel')}: {formatLitres(billModalMilk?.totalMl ?? 0)} (
                      {formatLitres(billModalMilk?.morningMl ?? 0)} {t('morning')} ·{' '}
                      {formatLitres(billModalMilk?.eveningMl ?? 0)} {t('evening')})
                    </p>
                  </section>
                )}

                {/* Overall Ledger Balance */}
                {billModalPayments && (
                  <div className="rounded-md bg-surface-container px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm tabular-nums">
                    <span className="font-label text-label-md text-on-surface-variant">
                      {t('accountBalance')}
                    </span>
                    <span
                      className={`font-headline text-title-md ${
                        billModalPayments.ledger.duePaise > 0
                          ? 'text-error'
                          : 'text-on-success-container'
                      }`}
                    >
                      {billModalPayments.ledger.advancePaise > 0
                        ? `${formatInr(billModalPayments.ledger.advancePaise)} ${t('advance')}`
                        : `${formatInr(billModalPayments.ledger.duePaise)} ${t('due')}`}
                    </span>
                  </div>
                )}

                {/* Day-wise Milk Entries */}
                <section className="border border-outline-variant rounded-md overflow-hidden">
                  <header className="px-gutter-md py-2 bg-surface-container flex items-center justify-between">
                    <h3 className="font-label text-label-md text-on-surface">
                      {t('dailyMilkEntriesTitle')} · {formatMonthLabel(billModalMonth)}
                    </h3>
                    <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                      {billModalMilk?.entries.length ?? 0} {t('entriesCountLabel')}
                    </span>
                  </header>
                  {(billModalMilk?.entries.length ?? 0) === 0 ? (
                    <p className="p-gutter-md font-body text-body-md text-on-surface-variant">
                      {t('noEntriesFor')} {formatMonthLabel(billModalMonth)}.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-surface-container-low text-on-surface-variant">
                          <tr>
                            <th className="px-gutter-md py-2 font-label text-label-sm">{t('dateLabel')}</th>
                            <th className="px-gutter-md py-2 font-label text-label-sm">{t('sessionLabel')}</th>
                            <th className="px-gutter-md py-2 font-label text-label-sm tabular-nums">
                              {t('quantityLabel')}
                            </th>
                            <th className="px-gutter-md py-2 font-label text-label-sm text-right tabular-nums">
                              {t('amountLabel')}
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
                                {entry.session === 'morning' ? t('morning') : t('evening')}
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
                      {t('tabPayments')} · {formatMonthLabel(billModalMonth)}
                    </h3>
                    <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                      {formatInr(billModalPayments?.monthPaidPaise ?? 0)}
                    </span>
                  </header>
                  {(billModalPayments?.payments.length ?? 0) === 0 ? (
                    <p className="p-gutter-md font-body text-body-md text-on-surface-variant">
                      {t('noPaymentsYetFor')} {formatMonthLabel(billModalMonth)}.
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
                              {formatBusinessDate(p.paidOn)} · {t(METHOD_LABEL_KEYS[p.method])}
                            </p>
                            <p className="font-body text-label-sm text-on-surface-variant">
                              {p.receiptNumber}
                              {p.reference ? ` · ${t('refShort')}: ${p.reference}` : ''}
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
                      {t('otherBillsLabel')}:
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
                {t('commonClose')}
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
            <span>{item.mobileLabel}</span>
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
          <span>{t('signOut')}</span>
        </button>
      </nav>
    </div>
  );
}
