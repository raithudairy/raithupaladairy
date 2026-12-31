import { useCallback, useEffect, useState } from 'react';
import {
  formatInr,
  formatMonthLabel,
  type ProfitTrendResponse,
} from '@raithupaladairy/shared';
import { ApiError, apiFetch } from '../lib/api';

export default function ProfitTrendCard({ month }: { month: string }) {
  const [data, setData] = useState<ProfitTrendResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ProfitTrendResponse>(
        `/admin/profit-trend?month=${encodeURIComponent(month)}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load profit trend');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  const maxVal = Math.max(
    1,
    ...(data?.points ?? []).flatMap((p) => [p.incomePaise, p.outflowPaise]),
  );

  return (
    <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-headline text-title-lg text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-primary" aria-hidden="true">
              bar_chart
            </span>
            6-Month Profit Trend
          </h2>
          <p className="font-body text-label-sm text-on-surface-variant">
            Income vs Business Outflow (ending {formatMonthLabel(month)})
          </p>
        </div>
        <div className="flex items-center gap-3 font-label text-label-sm text-on-surface-variant">
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded-sm bg-primary inline-block" /> Income
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3 h-3 rounded-sm bg-error/70 inline-block" /> Outflow
          </span>
        </div>
      </div>

      {error && (
        <p className="font-body text-body-md text-error">{error}</p>
      )}

      {loading && !data ? (
        <p className="font-body text-body-md text-on-surface-variant">Loading trend...</p>
      ) : data ? (
        <>
          <div className="grid grid-cols-6 gap-2 items-end h-40 pt-4 pb-1 border-b border-outline-variant">
            {data.points.map((p) => {
              const incH = Math.max(2, Math.round((p.incomePaise / maxVal) * 100));
              const outH = Math.max(2, Math.round((p.outflowPaise / maxVal) * 100));
              return (
                <div key={p.month} className="flex flex-col items-center h-full justify-end gap-1">
                  <div className="w-full flex items-end justify-center gap-1 flex-1">
                    <div
                      title={`Income: ${formatInr(p.incomePaise)}`}
                      className="w-3 sm:w-5 rounded-t bg-primary transition-all"
                      style={{ height: `${p.incomePaise > 0 ? incH : 0}%` }}
                    />
                    <div
                      title={`Outflow: ${formatInr(p.outflowPaise)}`}
                      className="w-3 sm:w-5 rounded-t bg-error/70 transition-all"
                      style={{ height: `${p.outflowPaise > 0 ? outH : 0}%` }}
                    />
                  </div>
                  <span className="font-label text-label-sm text-on-surface-variant truncate">
                    {formatMonthLabel(p.month).split(' ')[0]?.slice(0, 3)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="font-label text-label-sm text-on-surface-variant">
                  <th className="pb-1.5 pr-2">Month</th>
                  <th className="pb-1.5 px-2 text-right">Income</th>
                  <th className="pb-1.5 px-2 text-right">Outflow</th>
                  <th className="pb-1.5 pl-2 text-right">Net Profit</th>
                </tr>
              </thead>
              <tbody>
                {data.points.map((p) => (
                  <tr key={p.month} className="border-t border-outline-variant/60">
                    <td className="py-1.5 pr-2 font-body text-body-md text-on-surface">
                      {formatMonthLabel(p.month)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-body text-body-md tabular-nums text-primary">
                      {formatInr(p.incomePaise)}
                    </td>
                    <td className="py-1.5 px-2 text-right font-body text-body-md tabular-nums text-error">
                      {formatInr(p.outflowPaise)}
                    </td>
                    <td
                      className={`py-1.5 pl-2 text-right font-label text-label-md tabular-nums ${
                        p.profitPaise >= 0 ? 'text-on-success-container' : 'text-error'
                      }`}
                    >
                      {p.profitPaise < 0 ? '-' : ''}
                      {formatInr(Math.abs(p.profitPaise))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </article>
  );
}
