import { useEffect, useState } from 'react';
import {
  buildWhatsAppPaymentReminderMessage,
  buildWhatsAppUrl,
  formatInr,
  formatMonthLabel,
  getIstDate,
  type AdminOverviewResponse,
} from '@raithupaladairy/shared';
import { downloadAuthorizedFile } from '../lib/api';

type UnpaidCustomer = AdminOverviewResponse['needsAttention']['highBalanceCustomers'][number];

function storageKey(dateIst: string): string {
  return `rpd_reminded_${dateIst}`;
}

export function getRemindedIdsToday(): string[] {
  try {
    const raw = localStorage.getItem(storageKey(getIstDate()));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveRemindedIdsToday(ids: string[]): void {
  try {
    localStorage.setItem(storageKey(getIstDate()), JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

export default function ReminderQueueModal({
  customers,
  onClose,
}: {
  customers: UnpaidCustomer[];
  onClose: () => void;
}) {
  const [remindedIds, setRemindedIds] = useState<string[]>(() => getRemindedIdsToday());
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const firstPending = customers.findIndex((c) => !remindedIds.includes(c.customerId));
    if (firstPending >= 0) setIndex(firstPending);
  }, []);

  const current = customers[index] ?? null;
  const remindedCount = customers.filter((c) => remindedIds.includes(c.customerId)).length;

  const markAndNext = (id: string) => {
    const nextIds = remindedIds.includes(id) ? remindedIds : [...remindedIds, id];
    setRemindedIds(nextIds);
    saveRemindedIdsToday(nextIds);
    const nextPending = customers.findIndex(
      (c, i) => i > index && !nextIds.includes(c.customerId),
    );
    if (nextPending >= 0) setIndex(nextPending);
    else if (index + 1 < customers.length) setIndex(index + 1);
  };

  const handleSend = () => {
    if (!current) return;
    const url = buildWhatsAppUrl(
      current.phone,
      buildWhatsAppPaymentReminderMessage({
        lang: 'en',
        customerName: current.name,
        customerCode: current.customerCode,
        duePaise: current.balancePaise,
        bill: current.latestBill
          ? {
              month: current.latestBill.month,
              totalMl: current.latestBill.totalMl,
              pricePaisePerLitre: current.latestBill.priceSnapshotPaise,
              milkChargesPaise: current.latestBill.milkChargesPaise,
              previousDuePaise: current.latestBill.previousDuePaise,
              advanceAppliedPaise: current.latestBill.advanceAppliedPaise,
              finalAmountPaise: current.latestBill.finalAmountPaise,
              paidForMonthPaise: current.latestBill.paidForMonthPaise,
              remainingForMonthPaise: current.latestBill.remainingForMonthPaise,
            }
          : null,
      }),
    );
    if (current.latestBill) {
      void downloadAuthorizedFile(
        `/bills/${current.latestBill.billId}/pdf`,
        `${current.name}-${current.latestBill.month}.pdf`,
      ).catch(() => undefined);
    }
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
    markAndNext(current.customerId);
  };

  const handleReset = () => {
    setRemindedIds([]);
    saveRemindedIdsToday([]);
    setIndex(0);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl p-gutter-lg flex flex-col gap-gutter-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-lg text-on-surface">
              WhatsApp Reminder Queue
            </h2>
            <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
              {remindedCount} of {customers.length} reminded today (saved on this device)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-surface-container"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{
              width: `${customers.length > 0 ? Math.round((remindedCount / customers.length) * 100) : 0}%`,
            }}
          />
        </div>

        {customers.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant text-center py-4">
            All caught up — no unpaid customers right now!
          </p>
        ) : current ? (
          <div className="rounded-lg p-gutter-md bg-surface-container-low border border-outline-variant flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-on-surface-variant">
                Customer {index + 1} of {customers.length}
              </span>
              {remindedIds.includes(current.customerId) && (
                <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                  ✓ Reminded today
                </span>
              )}
            </div>
            <p className="font-headline text-headline-sm text-on-surface">
              {current.customerCode ? `${current.customerCode} · ` : ''}
              {current.name}
            </p>
            <p className="font-headline text-title-lg text-error tabular-nums">
              Due: {formatInr(current.balancePaise)}
            </p>
            {current.latestBill && (
              <p className="font-body text-label-sm text-on-surface-variant">
                Latest bill: {formatMonthLabel(current.latestBill.month)} (PDF will auto-download)
              </p>
            )}
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          {current && (
            <button
              type="button"
              onClick={handleSend}
              className="min-h-[48px] w-full rounded-md bg-primary text-on-primary font-label text-label-lg inline-flex items-center justify-center gap-2 hover:opacity-95"
            >
              <span className="material-symbols-outlined">chat</span>
              <span>Open WhatsApp &amp; Mark Sent</span>
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={index <= 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="min-h-[40px] px-3 rounded-md border border-outline-variant font-label text-label-sm disabled:opacity-40"
            >
              ← Prev
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[40px] px-3 rounded-md text-on-surface-variant font-label text-label-sm hover:underline"
            >
              Reset Today
            </button>
            <button
              type="button"
              disabled={index + 1 >= customers.length}
              onClick={() => setIndex((i) => Math.min(customers.length - 1, i + 1))}
              className="min-h-[40px] px-3 rounded-md border border-outline-variant font-label text-label-sm disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
