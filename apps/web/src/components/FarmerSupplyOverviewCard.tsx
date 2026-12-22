import { useCallback, useEffect, useState } from 'react';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  shiftIstDate,
  type FarmerSupplyOverviewResponse,
  type FarmerSupplyPeriodSummary,
} from '@raithupaladairy/shared';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';

interface Props {
  month: string;
}

export default function FarmerSupplyOverviewCard({ month }: Props) {
  const { t } = useLanguage();
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [data, setData] = useState<FarmerSupplyOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ month });
      if (selectedDate) qs.set('date', selectedDate);
      const res = await apiFetch<FarmerSupplyOverviewResponse>(
        `/admin/farmers/supply-overview?${qs.toString()}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load farmer supply overview');
    } finally {
      setLoading(false);
    }
  }, [selectedDate, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const todayIst = data?.todayIst ?? getIstDate();
  const displayedDate = selectedDate ?? data?.date ?? todayIst;
  const isToday = displayedDate === todayIst;

  const renderPeriodBody = (
    period: FarmerSupplyPeriodSummary,
    emptyText: string,
  ) => {
    if (period.entryCount === 0) {
      return (
        <p className="font-body text-body-md text-on-surface-variant py-3">
          {emptyText}
        </p>
      );
    }

    return (
      <div className="flex flex-col gap-gutter-sm">
        {/* Main KPI row */}
        <div className="flex items-end justify-between gap-gutter-sm flex-wrap">
          <div>
            <span className="block font-headline text-headline-md text-on-surface tabular-nums leading-tight">
              {formatLitres(period.totalMl)}
            </span>
            <span className="font-body text-body-sm text-on-surface-variant">
              {period.farmerCount} {t('farmerSupplyFarmersCount')} · {period.entryCount}{' '}
              {t('farmerSupplyEntriesCount')}
            </span>
          </div>
          <div className="text-right">
            <span className="block font-label text-label-sm text-on-surface-variant">
              {t('farmerSupplyPayable')}
            </span>
            <span className="font-headline text-headline-md text-primary tabular-nums leading-tight">
              {formatInr(period.totalAmountPaise)}
            </span>
          </div>
        </div>

        {/* Morning & Evening split */}
        <div className="grid grid-cols-2 gap-gutter-xs">
          <div className="rounded-md bg-surface-container px-3 py-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 font-label text-label-sm text-on-surface-variant">
              <span className="material-symbols-outlined text-title-sm text-accent" aria-hidden="true">
                wb_sunny
              </span>
              {t('morning')}
            </span>
            <span className="font-label text-label-sm text-on-surface tabular-nums text-right">
              {formatLitres(period.morning.quantityMl)} · {formatInr(period.morning.amountPaise)}
            </span>
          </div>
          <div className="rounded-md bg-surface-container px-3 py-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 font-label text-label-sm text-on-surface-variant">
              <span className="material-symbols-outlined text-title-sm text-secondary" aria-hidden="true">
                dark_mode
              </span>
              {t('evening')}
            </span>
            <span className="font-label text-label-sm text-on-surface tabular-nums text-right">
              {formatLitres(period.evening.quantityMl)} · {formatInr(period.evening.amountPaise)}
            </span>
          </div>
        </div>

        {/* Rate breakdown: qty × rate = amount */}
        <div className="border-t border-outline-variant/70 pt-2">
          <span className="block font-label text-label-sm text-on-surface-variant mb-1.5">
            {t('farmerSupplyRateBreakdown')}
          </span>
          <div className="flex flex-col gap-1">
            {period.byRate.map((bucket) => (
              <div
                key={bucket.pricePaisePerLitre}
                className="flex items-center justify-between gap-2 font-body text-body-md text-on-surface tabular-nums"
              >
                <span>
                  {formatLitres(bucket.quantityMl)} × {formatInr(bucket.pricePaisePerLitre)}
                </span>
                <span className="font-label text-label-md">
                  = {formatInr(bucket.amountPaise)}
                </span>
              </div>
            ))}
            <div className="flex items-center justify-between gap-2 border-t border-outline-variant/70 pt-1.5 mt-0.5 font-label text-label-md text-on-surface tabular-nums">
              <span>
                {t('farmerSupplyTotalLabel')} ({formatLitres(period.totalMl)})
              </span>
              <span className="text-primary">{formatInr(period.totalAmountPaise)}</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label={t('farmerSupplyOverviewTitle')}
      className="flex flex-col gap-gutter-sm"
    >
      <div className="flex items-center justify-between gap-gutter-sm flex-wrap">
        <h2 className="font-title text-title-lg text-on-surface">
          {t('farmerSupplyOverviewTitle')}
        </h2>
        {error && (
          <button
            type="button"
            onClick={() => void load()}
            className="min-h-[36px] px-3 rounded-full border border-outline-variant bg-surface-container-lowest font-label text-label-sm text-primary hover:border-primary"
          >
            {t('commonRetry')}
          </button>
        )}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-md bg-error-container text-on-error-container px-gutter-md py-3 font-body text-body-md"
        >
          {error}
        </div>
      ) : loading && !data ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-md font-body text-body-md text-on-surface-variant"
            >
              {t('commonLoading')}
            </div>
          ))}
        </div>
      ) : data ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
          {/* Selected day card */}
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-md shadow-sm flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-xs flex-wrap">
              <div>
                <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface-variant">
                  <span>{t('farmerSupplySelectedDay')}</span>
                  {isToday && (
                    <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                      {t('farmerSupplyTodayBtn')}
                    </span>
                  )}
                </span>
                <span className="block font-title text-title-md text-on-surface">
                  {formatBusinessDate(displayedDate)}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {!isToday && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(null)}
                    className="min-h-[34px] px-2.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm hover:opacity-90"
                  >
                    {t('farmerSupplyGoToTodayBtn')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedDate(shiftIstDate(displayedDate, -1))}
                  aria-label={t('farmerSupplyPreviousDay')}
                  className="w-8 h-8 rounded-full border border-outline-variant bg-surface-container-lowest flex items-center justify-center text-on-surface hover:border-primary"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    chevron_left
                  </span>
                </button>
                <input
                  type="date"
                  value={displayedDate}
                  max={todayIst}
                  aria-label={t('farmerSupplySelectedDay')}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val && val <= todayIst) {
                      setSelectedDate(val === todayIst ? null : val);
                    }
                  }}
                  className="min-h-[34px] px-2 rounded-md border border-outline-variant bg-surface-container-lowest font-label text-label-sm text-on-surface focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  disabled={isToday}
                  onClick={() => {
                    const next = shiftIstDate(displayedDate, 1);
                    if (next <= todayIst) {
                      setSelectedDate(next === todayIst ? null : next);
                    }
                  }}
                  aria-label={t('farmerSupplyNextDay')}
                  className="w-8 h-8 rounded-full border border-outline-variant bg-surface-container-lowest flex items-center justify-center text-on-surface hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    chevron_right
                  </span>
                </button>
              </div>
            </div>

            <div className={loading ? 'opacity-60 transition-opacity' : ''}>
              {renderPeriodBody(data.day, t('farmerSupplyNoEntriesDay'))}
            </div>
          </article>

          {/* Month total card */}
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-md shadow-sm flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-xs">
              <div>
                <span className="block font-label text-label-sm text-on-surface-variant">
                  {t('farmerSupplyMonthTotal')}
                </span>
                <span className="font-title text-title-md text-on-surface">
                  {formatMonthLabel(month, true)}
                </span>
              </div>
              <span className="w-9 h-9 rounded-md bg-success-container text-on-success-container flex items-center justify-center">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  calendar_month
                </span>
              </span>
            </div>

            <div className={loading ? 'opacity-60 transition-opacity' : ''}>
              {renderPeriodBody(data.monthSummary, t('farmerSupplyNoEntriesMonth'))}
            </div>
          </article>
        </div>
      ) : null}
    </section>
  );
}
