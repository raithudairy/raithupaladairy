import { useCallback, useEffect, useState } from 'react';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  type BulkCustomersOverviewResponse,
} from '@raithupaladairy/shared';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';

export default function BulkCustomersOverviewCard({ month }: { month: string }) {
  const { t } = useLanguage();
  const [data, setData] = useState<BulkCustomersOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<BulkCustomersOverviewResponse>(
        `/admin/people/bulk-customers/overview?month=${encodeURIComponent(month)}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load bulk customer overview');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="flex flex-col gap-gutter-sm" aria-label={t('bulkOverviewTitle')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-headline text-title-lg text-on-surface">
          {t('bulkOverviewTitle')}
        </h2>
        <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
          {data?.activeBulkCount ?? 0} {t('bulkOverviewActiveBuyers')}
        </span>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-md bg-error-container text-on-error-container p-gutter-md flex items-center justify-between gap-2"
        >
          <span className="font-body text-body-md">{error}</span>
          <button type="button" onClick={() => void load()} className="font-label text-label-md underline">
            {t('commonRetry')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
          {/* Today */}
          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="block font-label text-label-md text-on-surface-variant">
                  {t('bulkOverviewToday')} ({data ? formatBusinessDate(data.todayIst) : '—'})
                </span>
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {loading ? '—' : formatLitres(data?.today.totalMl ?? 0)}
                </span>
              </div>
              <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums">
                {formatInr(data?.today.totalAmountPaise ?? 0)}
              </span>
            </div>
            {(data?.today.entryCount ?? 0) === 0 ? (
              <p className="font-body text-body-md text-on-surface-variant">
                {t('bulkOverviewNoEntriesDay')}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-gutter-xs pt-2 border-t border-outline-variant">
                <div className="rounded-md bg-surface-container px-3 py-2 flex justify-between">
                  <span className="font-label text-label-sm text-on-surface-variant">{t('morning')}</span>
                  <span className="font-label text-label-md text-on-surface tabular-nums">
                    {formatLitres(data?.today.morningMl ?? 0)}
                  </span>
                </div>
                <div className="rounded-md bg-surface-container px-3 py-2 flex justify-between">
                  <span className="font-label text-label-sm text-on-surface-variant">{t('evening')}</span>
                  <span className="font-label text-label-md text-on-surface tabular-nums">
                    {formatLitres(data?.today.eveningMl ?? 0)}
                  </span>
                </div>
              </div>
            )}
            <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
              {data?.today.customerCount ?? 0} {t('bulkOverviewActiveBuyers')} ·{' '}
              {data?.today.entryCount ?? 0} {t('farmerSupplyEntriesCount')}
            </span>
          </article>

          {/* Month Total */}
          <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="block font-label text-label-md text-on-surface-variant">
                  {t('bulkOverviewMonth')} ({formatMonthLabel(month)})
                </span>
                <span className="font-headline text-headline-lg text-primary tabular-nums">
                  {loading ? '—' : formatLitres(data?.monthSummary.totalMl ?? 0)}
                </span>
              </div>
              <span className="px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm tabular-nums">
                {formatInr(data?.monthSummary.totalAmountPaise ?? 0)}
              </span>
            </div>
            {(data?.monthSummary.entryCount ?? 0) === 0 ? (
              <p className="font-body text-body-md text-on-surface-variant">
                {t('bulkOverviewNoEntriesMonth')}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-gutter-xs pt-2 border-t border-outline-variant">
                <div className="rounded-md bg-success-container px-3 py-2 flex justify-between">
                  <span className="font-label text-label-sm text-on-success-container">
                    {t('bulkOverviewReceived')}
                  </span>
                  <span className="font-label text-label-md text-on-success-container tabular-nums">
                    {formatInr(data?.monthSummary.receivedPaise ?? 0)}
                  </span>
                </div>
                <div className="rounded-md bg-warning-container px-3 py-2 flex justify-between">
                  <span className="font-label text-label-sm text-on-warning-container">
                    {t('bulkOverviewDue')}
                  </span>
                  <span className="font-label text-label-md text-on-warning-container tabular-nums">
                    {formatInr(data?.monthSummary.duePaise ?? 0)}
                  </span>
                </div>
              </div>
            )}
            <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
              {t('morning')}: {formatLitres(data?.monthSummary.morningMl ?? 0)} · {t('evening')}:{' '}
              {formatLitres(data?.monthSummary.eveningMl ?? 0)}
            </span>
          </article>
        </div>
      )}
    </section>
  );
}
