import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  MONTH_REGEX,
  formatInr,
  formatIstDateTime,
  formatIstTime,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  paiseToRupees,
  rupeesToPaise,
  shiftMonth,
  type BulkBillGenerateResponse,
  type BulkBillPreviewResponse,
  type EmailQueueSummaryDTO,
  type MilkPriceResponse,
  type NotificationDTO,
  type NotificationsListResponse,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import AdminSettingsExportsSection from '../components/AdminSettingsExportsSection';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';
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

export default function AdminGlobalPage() {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const initialMonthParam = searchParams.get('month');
  const initialMonth =
    initialMonthParam && MONTH_REGEX.test(initialMonthParam)
      ? initialMonthParam
      : getIstMonth();
  const [month, setMonth] = useState(initialMonth);

  // Bulk Generate Bills state
  const [billMonth, setBillMonth] = useState(initialMonth);
  const [preview, setPreview] = useState<BulkBillPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [billMsg, setBillMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Milk Price state
  const [priceData, setPriceData] = useState<MilkPriceResponse | null>(null);
  const [rupeeInput, setRupeeInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Notifications state (Phase 3)
  const [notifications, setNotifications] = useState<NotificationDTO[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [notifLoading, setNotifLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);

  // Email Queue state (Phase 3)
  const [emailSummary, setEmailSummary] = useState<EmailQueueSummaryDTO | null>(null);
  const [emailLoading, setEmailLoading] = useState(true);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [clearingFailed, setClearingFailed] = useState(false);
  const [deletingEmailId, setDeletingEmailId] = useState<string | null>(null);
  const [emailMsg, setEmailMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const monthOptions = [0, -1, -2, -3, -4, -5].map((d) => shiftMonth(getIstMonth(), d));

  const loadPreview = useCallback(async () => {
    setPreviewLoading(true);
    try {
      const res = await apiFetch<BulkBillPreviewResponse>(
        `/admin/bills/preview?month=${encodeURIComponent(billMonth)}`,
      );
      setPreview(res);
    } catch (err) {
      setBillMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Failed to load eligible customers',
      });
    } finally {
      setPreviewLoading(false);
    }
  }, [billMonth]);

  const loadMilkPrice = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<MilkPriceResponse>(
        `/settings/milk-price?month=${encodeURIComponent(month)}`,
      );
      setPriceData(data);
      setRupeeInput(
        data.pricePaisePerLitre !== null ? String(paiseToRupees(data.pricePaisePerLitre)) : '',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load milk price');
    } finally {
      setLoading(false);
    }
  }, [month]);

  const loadNotifications = useCallback(async () => {
    setNotifLoading(true);
    try {
      const data = await apiFetch<NotificationsListResponse>(
        `/notifications?unreadOnly=${unreadOnly ? 'true' : 'false'}&limit=50`,
      );
      setNotifications(data.items);
      setUnreadCount(data.unreadCount);
    } catch {
      // Keep previous list on transient error
    } finally {
      setNotifLoading(false);
    }
  }, [unreadOnly]);

  const loadEmailSummary = useCallback(async () => {
    setEmailLoading(true);
    try {
      const data = await apiFetch<EmailQueueSummaryDTO>('/admin/email-queue/summary');
      setEmailSummary(data);
    } catch {
      // Keep previous summary on transient error
    } finally {
      setEmailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  useEffect(() => {
    void loadMilkPrice();
  }, [loadMilkPrice]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    void loadEmailSummary();
  }, [loadEmailSummary]);

  const handleMarkRead = async (item: NotificationDTO) => {
    if (item.isRead) return;
    try {
      await apiFetch(`/notifications/${item.id}/read`, { method: 'PATCH' });
      await loadNotifications();
    } catch {
      // Ignore
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await apiFetch('/notifications/read-all', { method: 'POST' });
      await loadNotifications();
    } finally {
      setMarkingAll(false);
    }
  };

  const handleRetryEmail = async (id: string) => {
    setEmailMsg(null);
    setRetryingId(id);
    try {
      const res = await apiFetch<{ ok: boolean; summary: EmailQueueSummaryDTO }>(
        `/admin/email-queue/${id}/retry`,
        { method: 'POST' },
      );
      setEmailSummary(res.summary);
      setEmailMsg({ ok: true, text: 'Email re-queued for sending.' });
    } catch (err) {
      setEmailMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Could not retry email.',
      });
    } finally {
      setRetryingId(null);
    }
  };

  const handleClearFailedEmails = async () => {
    setEmailMsg(null);
    setClearingFailed(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        deletedCount: number;
        summary: EmailQueueSummaryDTO;
      }>('/admin/email-queue/failed', { method: 'DELETE' });
      setEmailSummary(res.summary);
      setEmailMsg({
        ok: true,
        text: `Cleared ${res.deletedCount} failed email${res.deletedCount === 1 ? '' : 's'}.`,
      });
    } catch (err) {
      setEmailMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Could not clear failed emails.',
      });
    } finally {
      setClearingFailed(false);
    }
  };

  const handleDeleteFailedEmail = async (id: string) => {
    setEmailMsg(null);
    setDeletingEmailId(id);
    try {
      const res = await apiFetch<{ ok: boolean; summary: EmailQueueSummaryDTO }>(
        `/admin/email-queue/${id}`,
        { method: 'DELETE' },
      );
      setEmailSummary(res.summary);
      setEmailMsg({ ok: true, text: 'Removed failed email entry.' });
    } catch (err) {
      setEmailMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Could not remove failed email.',
      });
    } finally {
      setDeletingEmailId(null);
    }
  };

  const handleConfirmBulkBills = async () => {
    setBillMsg(null);
    setGenerating(true);
    try {
      const res = await apiFetch<BulkBillGenerateResponse>('/admin/bills/generate-bulk', {
        method: 'POST',
        body: JSON.stringify({ month: billMonth }),
      });
      setBillMsg({
        ok: true,
        text: `Generated ${res.createdCount} bill${res.createdCount === 1 ? '' : 's'} for ${formatMonthLabel(res.month, true)} (${res.skippedCount} already existed and were skipped).`,
      });
      await loadPreview();
      await loadEmailSummary();
    } catch (err) {
      setBillMsg({
        ok: false,
        text: err instanceof ApiError ? err.message : 'Could not generate bills',
      });
    } finally {
      setGenerating(false);
    }
  };

  const currentIstMonth = priceData?.currentIstMonth ?? getIstMonth();
  const isCurrentMonth = month === currentIstMonth;
  const isPastMonth = month < currentIstMonth;
  const hasExactSavedRow = Boolean(
    priceData && !priceData.isInherited && priceData.effectiveMonth === month,
  );
  const canEditPrice = isCurrentMonth || (isPastMonth && !hasExactSavedRow);

  const handleUpdate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const parsed = Number(rupeeInput);
    if (!Number.isFinite(parsed) || parsed < 1) {
      setError('Enter a valid price per litre in rupees (at least ₹1)');
      return;
    }

    setSaving(true);
    try {
      const updated = await apiFetch<MilkPriceResponse>('/settings/milk-price', {
        method: 'PUT',
        body: JSON.stringify({
          month,
          pricePaisePerLitre: rupeesToPaise(parsed),
        }),
      });
      setPriceData(updated);
      setRupeeInput(
        updated.pricePaisePerLitre !== null
          ? String(paiseToRupees(updated.pricePaisePerLitre))
          : '',
      );
      setSuccess(
        isCurrentMonth
          ? `Updated ${formatMonthLabel(month)} milk price to ${formatInr(updated.pricePaisePerLitre ?? 0)} / L. Past months remain unchanged.`
          : `Saved initial ${formatMonthLabel(month)} milk price as ${formatInr(updated.pricePaisePerLitre ?? 0)} / L. Past months cannot be edited again once saved.`,
      );
      await loadPreview();
      await loadEmailSummary();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update milk price');
    } finally {
      setSaving(false);
    }
  };

  const previousHistory = (priceData?.history ?? []).filter((h) => h.month !== month);

  return (
    <AdminLayout title={t('tabGlobal')} month={month} onMonthChange={setMonth}>
      <main className="max-w-6xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        {/* (1) Generate Bills Card (matches docs/design/admin_global/code.html) */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div>
              <h2 className="font-headline text-title-lg text-on-surface">{t('bulkBillsTitle')}</h2>
              <p className="font-body text-body-md text-on-surface-variant">
                {t('generateEligibleBills')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <select
                aria-label="Select billing month"
                value={billMonth}
                onChange={(e) => {
                  setBillMonth(e.target.value);
                  setBillMsg(null);
                }}
                className="min-h-[48px] px-gutter-md rounded-md bg-surface-container-lowest border border-outline-variant font-label text-label-md text-on-surface"
              >
                {monthOptions.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m, true)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={
                  previewLoading ||
                  generating ||
                  !preview ||
                  preview.eligibleCount === 0 ||
                  preview.pricePaisePerLitre === null
                }
                onClick={() => void handleConfirmBulkBills()}
                className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50"
              >
                <span>
                  {generating ? 'Generating...' : `Confirm (${preview?.eligibleCount ?? 0})`}
                </span>
              </button>
            </div>
          </header>

          {billMsg && (
            <div
              role="status"
              className={
                billMsg.ok
                  ? 'rounded-md bg-success-container text-on-success-container p-gutter-md font-body text-body-md'
                  : 'rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md'
              }
            >
              {billMsg.text}
            </div>
          )}

          {preview && preview.pricePaisePerLitre === null && (
            <div className="rounded-md bg-warning-container text-on-warning-container p-gutter-md font-body text-body-md">
              Set the milk price below before generating bills for{' '}
              {formatMonthLabel(billMonth, true)}.
            </div>
          )}

          {previewLoading ? (
            <p className="font-body text-body-md text-on-surface-variant py-gutter-sm">
              Loading eligible customers...
            </p>
          ) : !preview || preview.items.length === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant py-gutter-sm">
              No eligible active customers for {formatMonthLabel(billMonth, true)}.
            </p>
          ) : (
            <div className="overflow-x-auto border border-outline-variant rounded-md">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container text-on-surface">
                  <tr>
                    <th className="px-gutter-md py-3 font-label text-label-md">{t('customerLabel')}</th>
                    <th className="px-gutter-md py-3 font-label text-label-md tabular-nums">
                      {t('tabMilk')} (L)
                    </th>
                    <th className="px-gutter-md py-3 font-label text-label-md tabular-nums">
                      {t('previousDue')} / {t('advance')}
                    </th>
                    <th className="px-gutter-md py-3 font-label text-label-md tabular-nums">
                      {t('finalAmount')}
                    </th>
                    <th className="px-gutter-md py-3 font-label text-label-md">{t('statusLabel')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {preview.items.map((item) => (
                    <tr key={item.customerId}>
                      <td className="px-gutter-md py-3 font-body text-body-md text-on-surface">
                        {item.customerName}
                      </td>
                      <td className="px-gutter-md py-3 font-body text-body-md text-on-surface tabular-nums">
                        {formatLitres(item.totalMl)}
                      </td>
                      <td
                        className={`px-gutter-md py-3 font-body text-body-md tabular-nums ${
                          item.previousDuePaise > 0
                            ? 'text-error'
                            : item.advanceAppliedPaise > 0
                              ? 'text-primary'
                              : 'text-on-surface-variant'
                        }`}
                      >
                        {item.previousDuePaise > 0
                          ? formatInr(item.previousDuePaise)
                          : item.advanceAppliedPaise > 0
                            ? `- ${formatInr(item.advanceAppliedPaise)}`
                            : '₹0'}
                      </td>
                      <td className="px-gutter-md py-3 font-label text-label-md text-on-surface tabular-nums">
                        {formatInr(item.finalAmountPaise)}
                      </td>
                      <td className="px-gutter-md py-3">
                        <span
                          className={
                            item.alreadyExists
                              ? 'px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm'
                              : 'px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
                          }
                        >
                          {item.alreadyExists ? 'Already exists' : 'Ready'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        {/* (2) Milk Price Card */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-title-lg text-on-surface">{t('milkPriceTitle')}</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  {isPastMonth && !hasExactSavedRow
                    ? `No price is saved for ${formatMonthLabel(month, true)} yet. Set its initial price once to generate bills — after saving, it cannot be changed.`
                    : `One customer price per month. Changing it affects the current month only (${formatMonthLabel(currentIstMonth, true)}).`}
                </p>
              </div>
              {priceData?.isInherited && priceData.effectiveMonth && (
                <span className="px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm">
                  Inherited from {formatMonthLabel(priceData.effectiveMonth)}
                </span>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md"
              >
                {error}
              </div>
            )}
            {success && (
              <div
                role="status"
                className="rounded-md bg-success-container text-on-success-container p-gutter-md font-body text-body-md"
              >
                {success}
              </div>
            )}

            <form
              onSubmit={(e) => void handleUpdate(e)}
              className="flex flex-col sm:flex-row sm:items-end gap-gutter-sm"
            >
              <label className="flex-1 flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface-variant">
                  {isCurrentMonth
                    ? `Current price per litre (₹) · ${formatMonthLabel(month)}`
                    : canEditPrice
                      ? `Initial price per litre (₹) · ${formatMonthLabel(month)} (not set yet)`
                      : `Price per litre (₹) · ${formatMonthLabel(month)} (read-only)`}
                </span>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  autoComplete="off"
                  disabled={loading || !canEditPrice}
                  value={rupeeInput}
                  onChange={(e) => {
                    setRupeeInput(e.target.value);
                    setSuccess(null);
                  }}
                  placeholder={loading ? 'Loading...' : 'e.g. 72'}
                  className="w-full min-h-[48px] px-gutter-md py-2 rounded-md bg-surface-container-lowest border border-outline-variant font-headline text-title-lg text-on-surface tabular-nums disabled:opacity-60"
                />
              </label>
              <button
                type="submit"
                disabled={loading || saving || !canEditPrice}
                className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg disabled:opacity-50"
              >
                <span>
                  {saving ? t('commonSaving') : isCurrentMonth ? t('setMilkPriceBtn') : t('commonSave')}
                </span>
              </button>
            </form>
          </div>

          <div className="pt-gutter-sm border-t border-outline-variant flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface-variant">
              Previous months
            </span>
            <p className="font-body text-body-md text-on-surface-variant tabular-nums">
              {previousHistory.length > 0
                ? previousHistory
                    .slice(0, 6)
                    .map(
                      (h) => `${formatMonthLabel(h.month)}: ${formatInr(h.pricePaisePerLitre)} / L`,
                    )
                    .join(' · ')
                : 'No earlier monthly prices recorded yet.'}
            </p>
          </div>
        </article>

        {/* (4) Notifications (matches docs/design/admin_global/code.html) */}
        <article
          id="notifications"
          className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md"
        >
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <h2 className="font-headline text-title-lg text-on-surface">{t('notificationsTitle')}</h2>
              {unreadCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-error text-on-error font-label text-label-sm tabular-nums">
                  {unreadCount} {t('unreadLabel')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly((prev) => !prev)}
                className={
                  unreadOnly
                    ? 'min-h-[40px] px-3 rounded-full bg-primary text-on-primary border border-primary font-label text-label-sm'
                    : 'min-h-[40px] px-3 rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-sm'
                }
              >
                {t('unreadLabel')}
              </button>
              <button
                type="button"
                disabled={unreadCount === 0 || markingAll}
                onClick={() => void handleMarkAllRead()}
                className="min-h-[40px] px-3 rounded-md text-primary font-label text-label-md hover:bg-success-container disabled:opacity-50"
              >
                {markingAll ? t('markingAllRead') : t('markAllRead')}
              </button>
            </div>
          </header>

          {notifLoading ? (
            <p className="font-body text-body-md text-on-surface-variant py-gutter-sm">
              Loading notifications...
            </p>
          ) : notifications.length === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant py-gutter-sm">
              {unreadOnly ? 'No unread notifications.' : 'No notifications yet.'}
            </p>
          ) : (
            <ul className="flex flex-col gap-gutter-sm">
              {notifications.map((item) => {
                const visual = getNotificationVisual(item.type);
                return (
                  <li
                    key={item.id}
                    className={`p-gutter-md rounded-md border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm ${
                      item.isRead ? 'bg-surface-container-lowest' : 'bg-surface-container-low'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-gutter-sm min-w-0">
                      <span
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${visual.iconWrapClass}`}
                      >
                        <span
                          className="material-symbols-outlined text-title-md"
                          aria-hidden="true"
                        >
                          {visual.icon}
                        </span>
                      </span>
                      <div className="flex flex-col min-w-0">
                        <span className="font-body text-body-md text-on-surface">
                          {item.message}
                        </span>
                        <span className="font-label text-label-sm text-on-surface-variant">
                          {t(NOTIF_LABEL_KEYS[item.type] ?? 'notifMilkEntry')}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-gutter-sm shrink-0 pl-11 sm:pl-0">
                      <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                        {formatIstTime(item.createdAt)}
                      </span>
                      {!item.isRead && (
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(item)}
                          className="min-h-[36px] px-2.5 rounded-full bg-surface-container text-primary font-label text-label-sm hover:bg-success-container"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        {/* (5) Email Queue & Failed Emails Count */}
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-title-lg text-on-surface">{t('emailDeliveryStatus')}</h2>
              <p className="font-body text-body-md text-on-surface-variant">
                {t('emailQueueSub')}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {emailSummary && emailSummary.failedCount > 0 && (
                <button
                  type="button"
                  disabled={clearingFailed}
                  onClick={() => void handleClearFailedEmails()}
                  className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-md bg-error-container text-on-error-container border border-error font-label text-label-sm hover:opacity-90 disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                    delete_sweep
                  </span>
                  <span>{clearingFailed ? t('clearingBtn') : t('clearFailedBtn')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadEmailSummary()}
                className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-sm hover:border-primary"
              >
                <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                  refresh
                </span>
                <span>{t('refreshBtn')}</span>
              </button>
            </div>
          </header>

          {emailMsg && (
            <div
              role="status"
              className={
                emailMsg.ok
                  ? 'rounded-md bg-success-container text-on-success-container p-gutter-sm font-body text-body-md'
                  : 'rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md'
              }
            >
              {emailMsg.text}
            </div>
          )}

          {emailLoading && !emailSummary ? (
            <p className="font-body text-body-md text-on-surface-variant">
              Loading email queue status...
            </p>
          ) : emailSummary ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <div className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant">
                  <span className="font-label text-label-sm text-on-surface-variant">
                    {t('sentTodayIst')}
                  </span>
                  <p className="font-headline text-headline-sm text-on-surface tabular-nums mt-1">
                    {emailSummary.sentTodayCount} / {emailSummary.dailyLimit}
                  </p>
                </div>
                <div className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant">
                  <span className="font-label text-label-sm text-on-surface-variant">
                    {t('pendingInQueue')}
                  </span>
                  <p className="font-headline text-headline-sm text-on-surface tabular-nums mt-1">
                    {emailSummary.pendingCount + emailSummary.processingCount}
                    {emailSummary.retryingCount > 0 && (
                      <span className="font-label text-label-sm text-secondary ml-2">
                        ({emailSummary.retryingCount} {t('retryingSuffix')})
                      </span>
                    )}
                  </p>
                </div>
                <div
                  className={`p-gutter-md rounded-md border ${
                    emailSummary.failedCount > 0
                      ? 'bg-error-container border-error text-on-error-container'
                      : 'bg-success-container border-outline-variant text-on-success-container'
                  }`}
                >
                  <span className="font-label text-label-sm">{t('failedEmailsLabel')}</span>
                  <p className="font-headline text-headline-sm tabular-nums mt-1">
                    {emailSummary.failedCount}
                  </p>
                </div>
              </div>

              {emailSummary.recentFailed.length > 0 && (
                <div className="overflow-x-auto border border-outline-variant rounded-md">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-container text-on-surface">
                      <tr>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm">{t('recipientCol')}</th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm">{t('subjectCol')}</th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm">{t('statusLabel')}</th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm tabular-nums">
                          {t('attemptsCol')}
                        </th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm">{t('lastErrorCol')}</th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm">{t('nextRetryCol')}</th>
                        <th className="px-gutter-md py-2.5 font-label text-label-sm text-right">
                          {t('actionCol')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant">
                      {emailSummary.recentFailed.map((f) => (
                        <tr key={f.id}>
                          <td className="px-gutter-md py-2.5 font-body text-body-md text-on-surface">
                            {f.to}
                          </td>
                          <td className="px-gutter-md py-2.5 font-body text-body-md text-on-surface">
                            {f.subject}
                          </td>
                          <td className="px-gutter-md py-2.5">
                            <span
                              className={
                                f.status === 'failed'
                                  ? 'px-2 py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-sm'
                                  : 'px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm'
                              }
                            >
                              {f.status === 'failed' ? t('failedStatus') : t('retryingStatus')}
                            </span>
                          </td>
                          <td className="px-gutter-md py-2.5 font-label text-label-sm text-on-surface tabular-nums whitespace-nowrap">
                            {f.attempts} / {f.maxAttempts}
                          </td>
                          <td
                            title={f.lastError ?? undefined}
                            className="px-gutter-md py-2.5 font-body text-label-sm text-error max-w-xs break-words"
                          >
                            {f.lastError ?? 'Delivery failed'}
                          </td>
                          <td className="px-gutter-md py-2.5 font-label text-label-sm text-on-surface-variant tabular-nums whitespace-nowrap">
                            {f.nextAttemptAt ? `${formatIstDateTime(f.nextAttemptAt)} IST` : '—'}
                          </td>
                          <td className="px-gutter-md py-2.5 text-right">
                            {f.status === 'failed' ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={retryingId === f.id || deletingEmailId === f.id}
                                  onClick={() => void handleRetryEmail(f.id)}
                                  className="min-h-[36px] px-3 rounded-md bg-primary text-on-primary font-label text-label-sm disabled:opacity-50"
                                >
                                  {retryingId === f.id ? t('retryingBtn') : t('retryBtn')}
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingEmailId === f.id || retryingId === f.id}
                                  onClick={() => void handleDeleteFailedEmail(f.id)}
                                  className="min-h-[36px] px-3 rounded-md border border-error text-error font-label text-label-sm hover:bg-error-container/40 disabled:opacity-50"
                                >
                                  {deletingEmailId === f.id ? t('removingBtn') : t('clearBtn')}
                                </button>
                              </div>
                            ) : (
                              <span className="font-label text-label-sm text-on-surface-variant">
                                {t('scheduledLabel')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : null}
        </article>

        {/* Phase 7: Session timings, reading bounds & CSV exports */}
        <AdminSettingsExportsSection month={month} />
      </main>
    </AdminLayout>
  );
}
