import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type CustomerMilkEntriesResponse,
} from '@raithupaladairy/shared';
import CustomerLayout from '../components/CustomerLayout';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';

interface DayRow {
  date: string;
  morningMl: number;
  eveningMl: number;
  totalMl: number;
  amountPaise: number | null;
}

export default function CustomerMilkPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [data, setData] = useState<CustomerMilkEntriesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<CustomerMilkEntriesResponse>(
        `/customers/${user.id}/milk-entries?month=${encodeURIComponent(month)}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('failedLoadMilk'));
    } finally {
      setLoading(false);
    }
  }, [user, month, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const dayRows = useMemo<DayRow[]>(() => {
    const map = new Map<string, DayRow>();
    for (const e of data?.entries ?? []) {
      const row = map.get(e.date) ?? {
        date: e.date,
        morningMl: 0,
        eveningMl: 0,
        totalMl: 0,
        amountPaise: e.amountPaise !== null ? 0 : null,
      };
      if (e.session === 'morning') row.morningMl += e.quantityMl;
      else row.eveningMl += e.quantityMl;
      row.totalMl += e.quantityMl;
      if (row.amountPaise !== null && e.amountPaise !== null) {
        row.amountPaise += e.amountPaise;
      }
      map.set(e.date, row);
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [data]);

  return (
    <CustomerLayout title={t('dailyMilkTitle')} month={month} onMonthChange={setMonth}>
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg flex flex-col gap-gutter-lg">
        {/* Month summary strip */}
        <section className="flex flex-wrap items-center justify-between gap-gutter-md bg-surface-container-lowest px-gutter-lg py-gutter-md rounded-lg border border-outline-variant shadow-sm">
          <div className="flex flex-wrap items-center gap-gutter-md">
            <span className="font-body text-body-md text-on-surface-variant tabular-nums">
              {t('morning')}: {formatLitres(data?.morningMl ?? 0)}
            </span>
            <span className="font-body text-body-md text-on-surface-variant tabular-nums">
              {t('evening')}: {formatLitres(data?.eveningMl ?? 0)}
            </span>
          </div>
          <span className="font-headline text-title-md text-on-surface tabular-nums">
            {t('totalLabel')}: {formatLitres(data?.totalMl ?? 0)}
            {data?.estimatedChargesPaise != null
              ? ` (${formatInr(data.estimatedChargesPaise)})`
              : ''}
          </span>
        </section>

        {error && (
          <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md">
            {error}
          </div>
        )}

        <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
          <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-title-lg text-on-surface">
              {t('dayByDayRecord')} · {formatMonthLabel(month)}
            </h2>
            {data?.pricePaisePerLitre != null && (
              <span className="font-label text-label-md text-on-surface-variant tabular-nums">
                {formatInr(data.pricePaisePerLitre)} {t('ratePerLitre')}
              </span>
            )}
          </header>

          {loading ? (
            <p className="p-gutter-xl text-center font-body text-body-md text-on-surface-variant">
              {t('loadingMilkRecords')}
            </p>
          ) : dayRows.length === 0 ? (
            <p className="p-gutter-xl text-center font-body text-body-md text-on-surface-variant">
              {t('noEntriesYetFor')} {formatMonthLabel(month, true)}.
            </p>
          ) : (
            <div className="divide-y divide-outline-variant">
              {dayRows.map((row) => (
                <div
                  key={row.date}
                  className="px-gutter-lg py-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
                >
                  <span className="font-headline text-title-md text-on-surface tabular-nums">
                    {formatBusinessDate(row.date)}
                  </span>
                  <div className="flex flex-wrap items-center gap-gutter-sm sm:gap-gutter-md tabular-nums">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm">
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        wb_sunny
                      </span>
                      {t('morning')}: {formatLitres(row.morningMl)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container text-on-surface font-label text-label-sm">
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        dark_mode
                      </span>
                      {t('evening')}: {formatLitres(row.eveningMl)}
                    </span>
                    <span className="font-headline text-title-md text-on-surface">
                      {formatLitres(row.totalMl)}
                      {row.amountPaise !== null ? ` · ${formatInr(row.amountPaise)}` : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </CustomerLayout>
  );
}
