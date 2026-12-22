import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  formatIstTime,
  type NotificationDTO,
  type NotificationsListResponse,
  type UnreadCountResponse,
} from '@raithupaladairy/shared';
import { useLanguage } from '../context/LanguageContext';
import { apiFetch } from '../lib/api';
import { getNotificationVisual } from '../lib/notifications';

const NOTIF_LABEL_KEYS: Record<NotificationDTO['type'], 'notifNewCustomer' | 'notifMilkEntry' | 'notifGrazingAbsent' | 'notifBillGenerated' | 'notifPaymentRecorded' | 'notifWorkerPayment' | 'notifFarmerSupply' | 'notifFarmerPayment'> = {
  new_customer: 'notifNewCustomer',
  milk_entry: 'notifMilkEntry',
  grazing_absent: 'notifGrazingAbsent',
  bill_generated: 'notifBillGenerated',
  payment_recorded: 'notifPaymentRecorded',
  worker_payment_recorded: 'notifWorkerPayment',
  farmer_supply_recorded: 'notifFarmerSupply',
  farmer_payment_recorded: 'notifFarmerPayment',
};

interface NotificationBellProps {
  /** Optional footer link (e.g., /admin/global#notifications for admins). */
  viewAllTo?: string;
  viewAllLabel?: string;
  /** Compact sizing for mobile headers. */
  compact?: boolean;
}

export default function NotificationBell({
  viewAllTo,
  viewAllLabel,
  compact = false,
}: NotificationBellProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const data = await apiFetch<UnreadCountResponse>('/notifications/unread-count');
      setUnreadCount(data.unreadCount);
    } catch {
      // Non-fatal in background poll
    }
  }, []);

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<NotificationsListResponse>('/notifications?limit=20');
      setItems(data.items);
      setUnreadCount(data.unreadCount);
    } catch {
      // Keep current list on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchUnreadCount();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchUnreadCount();
      }
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [fetchUnreadCount]);

  useEffect(() => {
    if (!open) return;
    void fetchList();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, fetchList]);

  const handleMarkRead = async (item: NotificationDTO) => {
    if (!item.isRead) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        const res = await apiFetch<{ notification: NotificationDTO; unreadCount: number }>(
          `/notifications/${item.id}/read`,
          { method: 'PATCH' },
        );
        setUnreadCount(res.unreadCount);
      } catch {
        void fetchList();
      }
    }
    if (item.link) {
      setOpen(false);
      navigate(item.link);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await apiFetch<{ ok: boolean; unreadCount: number }>('/notifications/read-all', {
        method: 'POST',
      });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      void fetchList();
    } finally {
      setMarkingAll(false);
    }
  };

  const buttonSize = compact ? 'w-10 h-10' : 'w-11 h-11';
  const ariaLabel =
    unreadCount > 0 ? `${t('notificationsTitle')}, ${unreadCount} ${t('unreadLabel')}` : t('notificationsTitle');

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className={`relative inline-flex items-center justify-center ${buttonSize} rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors duration-state-change shrink-0`}
      >
        <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
          notifications
        </span>
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-error text-on-error font-label text-label-sm flex items-center justify-center tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section
          role="dialog"
          aria-label={t('notificationsPanel')}
          className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-lg bg-surface-container-lowest border border-outline-variant shadow-sm overflow-hidden z-40"
        >
          <header className="flex items-center justify-between gap-gutter-sm px-gutter-md py-3 bg-surface-container-low border-b border-outline-variant">
            <h2 className="font-headline text-title-md text-on-surface">{t('notificationsTitle')}</h2>
            <button
              type="button"
              disabled={unreadCount === 0 || markingAll}
              onClick={() => void handleMarkAllRead()}
              className="min-h-[36px] px-2.5 rounded-md text-primary font-label text-label-sm hover:bg-success-container disabled:opacity-50"
            >
              {markingAll ? t('markingAllRead') : t('markAllRead')}
            </button>
          </header>

          <div className="max-h-96 overflow-y-auto divide-y divide-outline-variant">
            {loading && items.length === 0 ? (
              <p className="px-gutter-md py-gutter-lg text-center font-body text-body-md text-on-surface-variant">
                {t('loadingNotifications')}
              </p>
            ) : items.length === 0 ? (
              <div className="px-gutter-md py-gutter-lg flex flex-col items-center text-center gap-gutter-xs">
                <span
                  className="material-symbols-outlined text-headline-md text-outline"
                  aria-hidden="true"
                >
                  notifications_none
                </span>
                <p className="font-body text-body-md text-on-surface-variant">
                  {t('noNotifications')}
                </p>
              </div>
            ) : (
              items.map((item) => {
                const visual = getNotificationVisual(item.type);
                const labelKey = NOTIF_LABEL_KEYS[item.type] ?? 'notifMilkEntry';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleMarkRead(item)}
                    className={`w-full text-left px-gutter-md py-3 flex items-start gap-gutter-sm hover:bg-surface-container transition-colors duration-state-change ${
                      item.isRead ? 'bg-surface-container-lowest' : 'bg-surface-container-low'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${visual.iconWrapClass}`}
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        {visual.icon}
                      </span>
                    </span>
                    <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <p className="font-body text-body-md text-on-surface leading-snug">
                        {item.message}
                      </p>
                      <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                        {t(labelKey)} · {formatIstTime(item.createdAt)}
                      </span>
                    </div>
                    {!item.isRead && (
                      <span
                        className="w-2.5 h-2.5 rounded-full bg-primary shrink-0 mt-1.5"
                        aria-label={t('unreadLabel')}
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {viewAllTo && (
            <footer className="border-t border-outline-variant bg-surface-container-low px-gutter-md py-2">
              <Link
                to={viewAllTo}
                onClick={() => setOpen(false)}
                className="flex items-center justify-center min-h-[40px] rounded-md text-primary font-label text-label-md hover:bg-success-container"
              >
                {viewAllLabel ?? t('viewAllNotifications')}
              </Link>
            </footer>
          )}
        </section>
      )}
    </div>
  );
}
