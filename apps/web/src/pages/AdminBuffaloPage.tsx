import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  BUFFALO_STATUSES,
  formatBusinessDate,
  formatLitres,
  getIstDate,
  getIstMonth,
  type BuffaloListItemDTO,
  type BuffaloListResponse,
  type BuffaloStatus,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import {
  BUFFALO_STATUS_LABELS,
  BuffaloStateChip,
  BuffaloStatusChip,
} from '../components/BuffaloStatusChip';
import { useLanguage } from '../context/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';

type ListTab = 'active' | 'archived';

function parseLitresToMl(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 1000);
}

export default function AdminBuffaloPage() {
  const { t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [tab, setTab] = useState<ListTab>('active');
  const [data, setData] = useState<BuffaloListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Add Buffalo modal state
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [breed, setBreed] = useState('');
  const [sellerLitres, setSellerLitres] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [dob, setDob] = useState('');
  const [status, setStatus] = useState<BuffaloStatus>('milk_giving');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const todayIst = getIstDate();

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 4500);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<BuffaloListResponse>(`/buffaloes?state=${tab}`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load buffaloes');
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAddModal = () => {
    setName('');
    setBreed('');
    setSellerLitres('');
    setDeliveryDate('');
    setDob('');
    setStatus('milk_giving');
    setFormError(null);
    setAddOpen(true);
  };

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    const trimmedBreed = breed.trim();
    if (!trimmedName) {
      setFormError('Enter a buffalo name.');
      return;
    }
    if (!trimmedBreed) {
      setFormError('Enter the breed.');
      return;
    }

    const sellerReportedMl = parseLitresToMl(sellerLitres);
    if (sellerReportedMl === null || sellerReportedMl > 100_000) {
      setFormError('Enter a valid seller-reported milk quantity in litres (0 to 100 L/day).');
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/admin/buffaloes', {
        method: 'POST',
        body: JSON.stringify({
          name: trimmedName,
          breed: trimmedBreed,
          sellerReportedMl,
          deliveryDate: deliveryDate || null,
          dob: dob || null,
          status,
        }),
      });
      setAddOpen(false);
      showToast(true, `Added ${trimmedName} to active buffaloes.`);
      if (tab !== 'active') {
        setTab('active');
      } else {
        await load();
      }
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not add buffalo');
    } finally {
      setSaving(false);
    }
  };

  const activeCount = data?.counts?.active ?? (tab === 'active' ? (data?.buffaloes.length ?? 0) : 0);
  const archivedCount =
    data?.counts?.soldOrDeceased ?? (tab === 'archived' ? (data?.buffaloes.length ?? 0) : 0);
  const buffaloes: BuffaloListItemDTO[] = data?.buffaloes ?? [];

  return (
    <AdminLayout title={t('tabBuffalo')} month={month} onMonthChange={setMonth}>
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-md lg:py-gutter-lg flex flex-col gap-gutter-md lg:gap-gutter-lg">
        {toast && (
          <div
            role={toast.ok ? 'status' : 'alert'}
            className={
              toast.ok
                ? 'rounded-md bg-success-container text-on-success-container p-gutter-md font-body text-body-md flex items-center justify-between gap-gutter-sm'
                : 'rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md flex items-center justify-between gap-gutter-sm'
            }
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss message"
              className="p-1 rounded-full hover:bg-surface-container"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-md bg-error-container text-on-error-container p-gutter-md flex items-center justify-between gap-gutter-sm"
          >
            <span className="font-body text-body-md">{error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="font-label text-label-md underline shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* Tabs & Add Buffalo (matches docs/design/admin_buffalo & mobile_admin_buffalo) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
          <div
            className="flex items-center gap-gutter-xs sm:gap-gutter-sm flex-wrap"
            role="tablist"
            aria-label="Buffalo status tabs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'active'}
              onClick={() => setTab('active')}
              className={
                tab === 'active'
                  ? 'min-h-[44px] px-gutter-md py-2 rounded-full bg-primary text-on-primary font-label text-label-md tabular-nums'
                  : 'min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-md hover:border-primary tabular-nums'
              }
            >
              {t('activeBadge')} ({activeCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'archived'}
              onClick={() => setTab('archived')}
              className={
                tab === 'archived'
                  ? 'min-h-[44px] px-gutter-md py-2 rounded-full bg-primary text-on-primary font-label text-label-md tabular-nums'
                  : 'min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-md hover:border-primary tabular-nums'
              }
            >
              {t('buffaloSold')} / {t('buffaloDeceased')} ({archivedCount})
            </button>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95 transition-opacity duration-state-change"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              add
            </span>
            <span>{t('addBuffaloBtn')}</span>
          </button>
        </div>

        {/* Loading skeletons */}
        {loading ? (
          <section
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-sm lg:gap-gutter-lg"
            aria-label="Loading buffaloes"
          >
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-md animate-pulse"
              >
                <div className="flex items-start justify-between gap-gutter-sm">
                  <div className="flex flex-col gap-2 w-1/2">
                    <div className="h-5 rounded-sm bg-surface-container" />
                    <div className="h-4 rounded-sm bg-surface-container w-2/3" />
                  </div>
                  <div className="h-6 w-20 rounded-full bg-surface-container" />
                </div>
                <div className="h-16 rounded-md bg-surface-container" />
              </div>
            ))}
          </section>
        ) : tab === 'active' ? (
          buffaloes.length === 0 ? (
            <section className="bg-surface-container-lowest rounded-lg p-gutter-xl border border-outline-variant shadow-sm text-center flex flex-col items-center gap-gutter-sm">
              <span className="w-12 h-12 rounded-full bg-surface-container text-on-surface-variant flex items-center justify-center">
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  agriculture
                </span>
              </span>
              <h2 className="font-headline text-title-lg text-on-surface">No active buffaloes yet</h2>
              <p className="font-body text-body-md text-on-surface-variant max-w-md">
                Add your first buffalo to start tracking daily milk production, seller claims, status history, and calves.
              </p>
              <button
                type="button"
                onClick={openAddModal}
                className="mt-2 inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  add
                </span>
                <span>{t('addBuffaloBtn')}</span>
              </button>
            </section>
          ) : (
            <section
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-sm lg:gap-gutter-lg items-stretch"
              aria-label="Active buffaloes"
            >
              {buffaloes.map((b) => (
                <Link
                  key={b.id}
                  to={`/admin/buffalo/${b.id}`}
                  className="h-full bg-surface-container-lowest rounded-lg p-gutter-md lg:p-gutter-lg border border-outline-variant shadow-sm hover:border-primary transition-colors duration-state-change flex flex-col justify-between gap-gutter-sm lg:gap-gutter-md"
                >
                  <header className="flex items-start justify-between gap-gutter-sm">
                    <div className="min-w-0">
                      <h2 className="font-headline text-title-lg text-on-surface truncate">
                        {b.name}
                      </h2>
                      <p className="font-body text-body-md text-on-surface-variant truncate">
                        {b.breed}
                        {b.motherId ? ' · Farm-born' : ''}
                      </p>
                    </div>
                    <BuffaloStatusChip status={b.status} />
                  </header>

                  <div className="grid grid-cols-2 gap-gutter-sm bg-surface-container rounded-md p-gutter-sm lg:p-gutter-md">
                    <div>
                      <span className="block font-body text-label-sm text-on-surface-variant">
                        Days since delivery
                      </span>
                      <span className="font-headline text-title-md text-on-surface tabular-nums">
                        {b.daysSinceDelivery !== null
                          ? `${b.daysSinceDelivery} ${b.daysSinceDelivery === 1 ? 'day' : 'days'}`
                          : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="block font-body text-label-sm text-on-surface-variant">
                        Today&apos;s milk
                      </span>
                      <span
                        className={
                          b.todayTotalMl > 0
                            ? 'font-headline text-title-md text-on-success-container tabular-nums'
                            : 'font-headline text-title-md text-on-surface-variant tabular-nums'
                        }
                      >
                        {formatLitres(b.todayTotalMl)}
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </section>
          )
        ) : buffaloes.length === 0 ? (
          <section className="bg-surface-container-lowest rounded-lg p-gutter-xl border border-outline-variant shadow-sm text-center flex flex-col items-center gap-gutter-sm">
            <span className="w-12 h-12 rounded-full bg-surface-container text-on-surface-variant flex items-center justify-center">
              <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                inventory_2
              </span>
            </span>
            <h2 className="font-headline text-title-lg text-on-surface">
              No sold or deceased buffaloes
            </h2>
            <p className="font-body text-body-md text-on-surface-variant max-w-md">
              When a buffalo is marked as sold or deceased, it moves here while keeping all production and calf history.
            </p>
          </section>
        ) : (
          <section
            className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm lg:gap-gutter-lg"
            aria-label="Sold or deceased buffaloes"
          >
            {buffaloes.map((b) => (
              <Link
                key={b.id}
                to={`/admin/buffalo/${b.id}`}
                className="bg-surface-container-low rounded-lg p-gutter-md lg:p-gutter-lg border border-outline-variant opacity-75 hover:opacity-100 hover:border-primary transition-all duration-state-change flex items-center justify-between gap-gutter-md"
              >
                <div className="min-w-0">
                  <h2 className="font-headline text-title-lg text-on-surface truncate">
                    {b.name}
                  </h2>
                  <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                    {b.breed} · {b.state === 'sold' ? 'Sold' : 'Deceased'}
                    {b.stateDate ? ` on ${formatBusinessDate(b.stateDate)}` : ''}
                  </p>
                  {b.stateReason && (
                    <p className="font-body text-label-sm text-on-surface-variant truncate mt-0.5">
                      {b.stateReason}
                    </p>
                  )}
                </div>
                <BuffaloStateChip state={b.state} />
              </Link>
            ))}
          </section>
        )}
      </main>

      {/* Add Buffalo Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-on-background/40 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-buffalo-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setAddOpen(false);
          }}
        >
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 id="add-buffalo-title" className="font-headline text-headline-sm text-on-surface">
                Add Buffalo
              </h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setAddOpen(false)}
                className="inline-flex items-center justify-center w-10 h-10 rounded-full text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md"
              >
                {formError}
              </div>
            )}

            <form onSubmit={(e) => void handleAddSubmit(e)} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-1">
                <label htmlFor="buf-name" className="font-label text-label-md text-on-surface">
                  Name *
                </label>
                <input
                  id="buf-name"
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Lakshmi"
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="buf-breed" className="font-label text-label-md text-on-surface">
                  Breed *
                </label>
                <input
                  id="buf-breed"
                  type="text"
                  required
                  maxLength={100}
                  value={breed}
                  onChange={(e) => setBreed(e.target.value)}
                  placeholder="e.g. Murrah"
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-1">
                  <label htmlFor="buf-seller" className="font-label text-label-md text-on-surface">
                    Seller-reported milk (L/day)
                  </label>
                  <input
                    id="buf-seller"
                    type="number"
                    min="0"
                    max="100"
                    step="0.25"
                    value={sellerLitres}
                    onChange={(e) => setSellerLitres(e.target.value)}
                    placeholder="0 if not applicable"
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="buf-status" className="font-label text-label-md text-on-surface">
                    Status
                  </label>
                  <select
                    id="buf-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as BuffaloStatus)}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {BUFFALO_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {BUFFALO_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-1">
                  <label htmlFor="buf-delivery" className="font-label text-label-md text-on-surface">
                    Delivery date (optional)
                  </label>
                  <input
                    id="buf-delivery"
                    type="date"
                    max={todayIst}
                    value={deliveryDate}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="buf-dob" className="font-label text-label-md text-on-surface">
                    Date of birth (optional)
                  </label>
                  <input
                    id="buf-dob"
                    type="date"
                    max={todayIst}
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setAddOpen(false)}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg hover:bg-surface-container disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95 disabled:opacity-50"
                >
                  {saving ? 'Adding...' : 'Add Buffalo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
