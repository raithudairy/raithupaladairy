import { formatMonthLabel, getDaysInMonth } from '@raithupaladairy/shared';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface CalendarDayMeta {
  primary: string;
  secondary?: string;
  hasData: boolean;
}

export default function ShopMonthCalendar({
  month,
  todayIst,
  title,
  getDayMeta,
  onSelectDate,
}: {
  month: string;
  todayIst: string;
  title: string;
  getDayMeta: (date: string) => CalendarDayMeta;
  onSelectDate: (date: string) => void;
}) {
  const [y, m] = month.split('-').map(Number);
  const firstWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysInMonth = getDaysInMonth(month);

  const cells: Array<{ date: string; day: number } | null> = [];
  for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
  daysInMonth.forEach((date, idx) => {
    cells.push({
      date,
      day: idx + 1,
    });
  });

  return (
    <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-headline text-title-md text-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-primary" aria-hidden="true">
              calendar_month
            </span>
            {title} · {formatMonthLabel(month)}
          </h3>
          <p className="font-body text-label-sm text-on-surface-variant">
            Tap any day (including empty days) to view or add sales for that date.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
        {WEEKDAYS.map((wd) => (
          <div key={wd} className="font-label text-label-sm text-on-surface-variant py-1">
            {wd}
          </div>
        ))}
        {cells.map((cell, idx) => {
          if (!cell) return <div key={`blank-${idx}`} />;
          const isFuture = cell.date > todayIst;
          const isToday = cell.date === todayIst;
          const meta = getDayMeta(cell.date);
          return (
            <button
              key={cell.date}
              type="button"
              disabled={isFuture}
              onClick={() => onSelectDate(cell.date)}
              className={`min-h-[64px] sm:min-h-[74px] p-1 sm:p-1.5 rounded-md border flex flex-col items-center justify-start gap-0.5 transition-colors ${
                isFuture
                  ? 'bg-surface-container/40 border-outline-variant/40 opacity-40 cursor-not-allowed'
                  : meta.hasData
                    ? 'bg-success-container/55 border-primary/40 hover:border-primary hover:bg-success-container/80'
                    : 'bg-surface-container-low border-outline-variant/70 hover:border-primary'
              } ${isToday ? 'ring-2 ring-primary/50' : ''}`}
            >
              <span className="font-label text-label-sm text-on-surface tabular-nums">
                {cell.day}
              </span>
              {!isFuture && meta.hasData ? (
                <>
                  <span className="font-label text-[11px] sm:text-label-sm leading-tight text-on-success-container tabular-nums">
                    {meta.primary}
                  </span>
                  {meta.secondary && (
                    <span className="font-body text-[10px] sm:text-label-sm leading-tight text-on-surface-variant tabular-nums">
                      {meta.secondary}
                    </span>
                  )}
                </>
              ) : !isFuture ? (
                <span className="font-body text-[10px] text-on-surface-variant/60 mt-1">—</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
