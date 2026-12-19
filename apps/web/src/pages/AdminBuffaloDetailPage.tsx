import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  BUFFALO_STATUSES,
  CALF_SEXES,
  MILK_SESSIONS,
  formatBusinessDate,
  formatIstDateTime,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  shiftMonth,
  type BuffaloDailyProductionRowDTO,
  type BuffaloDetailResponse,
  type BuffaloProductionSessionCellDTO,
  type BuffaloStatus,
  type CalfDTO,
  type CalfSex,
  type MilkSession,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import {
  BUFFALO_STATUS_LABELS,
  BuffaloStateChip,
  BuffaloStatusChip,
} from '../components/BuffaloStatusChip';
import { ApiError, apiFetch } from '../lib/api';

const QUICK_LITRES = [2, 2.5, 3, 3.5, 4, 4.5, 5, 6] as const;

function parseLitresToMl(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 1000);
}

function mlToInputValue(ml: number): string {
  if (!ml) return '';
  return Number((ml / 1000).toFixed(3)).toString();
}

function computeCalfAgeLabel(dob: string, todayIst: string): string {
  const [dy, dm, dd] = dob.split('-').map(Number);
  const [ty, tm, td] = todayIst.split('-').map(Number);
  const days = Math.floor(
    (Date.UTC(ty!, tm! - 1, td!) - Date.UTC(dy!, dm! - 1, dd!)) / 86_400_000,
  );
  if (!Number.isFinite(days) || days < 0) return '';
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'} old`;
  if (days < 60) return `${Math.floor(days / 7)} weeks old`;
  const months = Math.floor(days / 30);
  if (months < 24) return `${months} ${months === 1 ? 'month' : 'months'} old`;
  const years = Math.floor(months / 12);
  return `${years} ${years === 1 ? 'yr' : 'yrs'} old`;
}

export default function AdminBuffaloDetailPage() {
  const { buffaloId } = useParams<{ buffaloId: string }>();
  const todayIst = getIstDate();
  const [month, setMonth] = useState(getIstMonth());
  const [data, setData] = useState<BuffaloDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  // Overflow menu
  const [menuOpen, setMenuOpen] = useState(false);

  // Edit buffalo modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBreed, setEditBreed] = useState('');
  const [editSellerLitres, setEditSellerLitres] = useState('');
  const [editDeliveryDate, setEditDeliveryDate] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editStatus, setEditStatus] = useState<BuffaloStatus>('milk_giving');
  const [editStatusDate, setEditStatusDate] = useState(todayIst);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Mark sold / deceased modal
  const [stateTarget, setStateTarget] = useState<'sold' | 'deceased' | null>(null);
  const [stateDate, setStateDate] = useState('');
  const [stateReason, setStateReason] = useState('');
  const [stateError, setStateError] = useState<string | null>(null);
  const [savingState, setSavingState] = useState(false);

  // Production add/edit modal
  const [prodOpen, setProdOpen] = useState(false);
  const [editingProdId, setEditingProdId] = useState<string | null>(null);
  const [prodDate, setProdDate] = useState(todayIst);
  const [prodSession, setProdSession] = useState<MilkSession>('morning');
  const [prodLitres, setProdLitres] = useState('4');
  const [prodError, setProdError] = useState<string | null>(null);
  const [savingProd, setSavingProd] = useState(false);

  // Delete production confirmation
  const [deleteProdTarget, setDeleteProdTarget] = useState<{
    id: string;
    date: string;
    session: MilkSession;
    quantityMl: number;
  } | null>(null);
  const [deletingProd, setDeletingProd] = useState(false);

  // Add calf modal
  const [calfOpen, setCalfOpen] = useState(false);
  const [calfName, setCalfName] = useState('');
  const [calfDob, setCalfDob] = useState(todayIst);
  const [calfSex, setCalfSex] = useState<CalfSex>('female');
  const [calfError, setCalfError] = useState<string | null>(null);
  const [savingCalf, setSavingCalf] = useState(false);

  // Mark calf grown confirmation
  const [growTarget, setGrowTarget] = useState<CalfDTO | null>(null);
  const [growDate, setGrowDate] = useState(todayIst);
  const [growError, setGrowError] = useState<string | null>(null);
  const [savingGrow, setSavingGrow] = useState(false);

  // Promote female calf modal
  const [promoteTarget, setPromoteTarget] = useState<CalfDTO | null>(null);
  const [promoteBreed, setPromoteBreed] = useState('');
  const [promoteStatus, setPromoteStatus] = useState<BuffaloStatus>('dry');
  const [promoteError, setPromoteError] = useState<string | null>(null);
  const [savingPromote, setSavingPromote] = useState(false);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    window.setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 4500);
  };

  const load = useCallback(async () => {
    if (!buffaloId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<BuffaloDetailResponse>(
        `/admin/buffaloes/${buffaloId}?month=${encodeURIComponent(month)}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load buffalo details');
    } finally {
      setLoading(false);
    }
  }, [buffaloId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const buffalo = data?.buffalo ?? null;
  const comparison = data?.comparison ?? null;
  const monthSummary = data?.monthSummary ?? null;
  const dailyRows: BuffaloDailyProductionRowDTO[] = data?.dailyProduction ?? [];
  const isArchived = buffalo ? buffalo.state !== 'active' : false;

  const openEditModal = () => {
    if (!buffalo) return;
    setEditName(buffalo.name);
    setEditBreed(buffalo.breed);
    setEditSellerLitres(mlToInputValue(buffalo.sellerReportedMl));
    setEditDeliveryDate(buffalo.deliveryDate ?? '');
    setEditDob(buffalo.dob ?? '');
    setEditStatus(buffalo.status);
    setEditStatusDate(todayIst);
    setEditError(null);
    setEditOpen(true);
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!buffalo) return;
    setEditError(null);

    const parsedMl = editSellerLitres.trim() ? parseLitresToMl(editSellerLitres) : 0;
    if (parsedMl === null || parsedMl > 100_000) {
      setEditError('Enter a valid seller-reported milk quantity (0 to 100 L/day).');
      return;
    }

    setSavingEdit(true);
    try {
      const statusChanged = editStatus !== buffalo.status;
      await apiFetch(`/admin/buffaloes/${buffalo.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          breed: editBreed.trim(),
          sellerReportedMl: parsedMl,
          deliveryDate: editDeliveryDate || null,
          dob: editDob || null,
          status: editStatus,
          ...(statusChanged ? { statusChangedOn: editStatusDate || todayIst } : {}),
        }),
      });
      setEditOpen(false);
      showToast(true, `Updated ${editName.trim()}.`);
      await load();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Could not update buffalo');
    } finally {
      setSavingEdit(false);
    }
  };

  const openStateModal = (target: 'sold' | 'deceased') => {
    setMenuOpen(false);
    setStateTarget(target);
    setStateDate(todayIst);
    setStateReason('');
    setStateError(null);
  };

  const handleStateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!buffalo || !stateTarget) return;
    setStateError(null);
    setSavingState(true);
    try {
      await apiFetch(`/admin/buffaloes/${buffalo.id}/state`, {
        method: 'POST',
        body: JSON.stringify({
          state: stateTarget,
          date: stateDate || null,
          reason: stateReason.trim() || null,
        }),
      });
      const label = stateTarget === 'sold' ? 'sold' : 'deceased';
      setStateTarget(null);
      showToast(true, `${buffalo.name} marked as ${label}. All history is preserved.`);
      await load();
    } catch (err) {
      setStateError(err instanceof ApiError ? err.message : 'Could not update buffalo state');
    } finally {
      setSavingState(false);
    }
  };

  const openAddProduction = (prefillDate?: string, prefillSession?: MilkSession) => {
    setEditingProdId(null);
    const defaultDate =
      prefillDate ?? (month === getIstMonth() ? todayIst : `${month}-01`);
    setProdDate(defaultDate > todayIst ? todayIst : defaultDate);
    setProdSession(prefillSession ?? 'morning');
    setProdLitres('4');
    setProdError(null);
    setProdOpen(true);
  };

  const openEditProduction = (
    date: string,
    session: MilkSession,
    cell: BuffaloProductionSessionCellDTO,
  ) => {
    setEditingProdId(cell.id);
    setProdDate(date);
    setProdSession(session);
    setProdLitres(mlToInputValue(cell.quantityMl));
    setProdError(null);
    setProdOpen(true);
  };

  const handleProdSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!buffalo) return;
    setProdError(null);

    const quantityMl = parseLitresToMl(prodLitres);
    if (quantityMl === null || quantityMl < 50 || quantityMl > 100_000) {
      setProdError('Enter a valid quantity between 0.05 L and 100 L.');
      return;
    }

    setSavingProd(true);
    try {
      if (editingProdId) {
        await apiFetch(`/admin/buffalo-production/${editingProdId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            date: prodDate,
            session: prodSession,
            quantityMl,
          }),
        });
        showToast(true, 'Production entry updated.');
      } else {
        await apiFetch(`/buffaloes/${buffalo.id}/production`, {
          method: 'POST',
          body: JSON.stringify({
            date: prodDate,
            session: prodSession,
            quantityMl,
          }),
        });
        showToast(true, 'Production entry saved.');
      }
      setProdOpen(false);
      await load();
    } catch (err) {
      setProdError(err instanceof ApiError ? err.message : 'Could not save production entry');
    } finally {
      setSavingProd(false);
    }
  };

  const handleDeleteProdConfirm = async () => {
    if (!deleteProdTarget) return;
    setDeletingProd(true);
    try {
      await apiFetch(`/admin/buffalo-production/${deleteProdTarget.id}`, {
        method: 'DELETE',
      });
      setDeleteProdTarget(null);
      showToast(true, 'Production entry deleted.');
      await load();
    } catch (err) {
      showToast(false, err instanceof ApiError ? err.message : 'Could not delete entry');
    } finally {
      setDeletingProd(false);
    }
  };

  const openAddCalf = () => {
    setCalfName('');
    setCalfDob(todayIst);
    setCalfSex('female');
    setCalfError(null);
    setCalfOpen(true);
  };

  const handleCalfSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!buffalo) return;
    setCalfError(null);
    setSavingCalf(true);
    try {
      await apiFetch(`/admin/buffaloes/${buffalo.id}/calves`, {
        method: 'POST',
        body: JSON.stringify({
          name: calfName.trim(),
          dob: calfDob,
          sex: calfSex,
        }),
      });
      setCalfOpen(false);
      showToast(true, `Added calf ${calfName.trim()}.`);
      await load();
    } catch (err) {
      setCalfError(err instanceof ApiError ? err.message : 'Could not add calf');
    } finally {
      setSavingCalf(false);
    }
  };

  const openGrowModal = (calf: CalfDTO) => {
    setGrowTarget(calf);
    setGrowDate(todayIst);
    setGrowError(null);
  };

  const handleGrowSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!growTarget) return;
    setGrowError(null);
    setSavingGrow(true);
    try {
      await apiFetch(`/admin/calves/${growTarget.id}/mark-grown`, {
        method: 'POST',
        body: JSON.stringify({ grownOn: growDate || todayIst }),
      });
      const name = growTarget.name;
      setGrowTarget(null);
      showToast(true, `${name} moved to grown-calf history.`);
      await load();
    } catch (err) {
      setGrowError(err instanceof ApiError ? err.message : 'Could not mark calf as grown');
    } finally {
      setSavingGrow(false);
    }
  };

  const openPromoteModal = (calf: CalfDTO) => {
    setPromoteTarget(calf);
    setPromoteBreed(buffalo?.breed ?? '');
    setPromoteStatus('dry');
    setPromoteError(null);
  };

  const handlePromoteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!promoteTarget) return;
    setPromoteError(null);
    setSavingPromote(true);
    try {
      await apiFetch(`/admin/calves/${promoteTarget.id}/promote`, {
        method: 'POST',
        body: JSON.stringify({
          breed: promoteBreed.trim() || undefined,
          status: promoteStatus,
        }),
      });
      const name = promoteTarget.name;
      setPromoteTarget(null);
      showToast(true, `${name} added to the main Buffaloes list.`);
      await load();
    } catch (err) {
      setPromoteError(err instanceof ApiError ? err.message : 'Could not promote calf');
    } finally {
      setSavingPromote(false);
    }
  };

  const renderSessionCell = (
    date: string,
    session: MilkSession,
    cell: BuffaloProductionSessionCellDTO | null,
  ) => {
    if (!cell) {
      return (
        <div className="flex items-center gap-2">
          <span className="font-body text-body-md text-on-surface-variant">—</span>
          {!isArchived && (
            <button
              type="button"
              onClick={() => openAddProduction(date, session)}
              className="font-label text-label-sm text-primary hover:underline"
            >
              Add
            </button>
          )}
        </div>
      );
    }

    const actor = cell.editedBy ?? cell.addedBy;
    const actorVerb = cell.editedBy ? 'Edited' : 'Added';
    const actorTime = cell.editedBy ? cell.updatedAt : cell.createdAt;

    return (
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-1.5">
          <span className="font-headline text-title-md text-on-surface tabular-nums">
            {formatLitres(cell.quantityMl)}
          </span>
          <button
            type="button"
            aria-label={`Edit ${session} production on ${date}`}
            onClick={() => openEditProduction(date, session, cell)}
            className="w-7 h-7 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-primary"
          >
            <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
              edit
            </span>
          </button>
          <button
            type="button"
            aria-label={`Delete ${session} production on ${date}`}
            onClick={() =>
              setDeleteProdTarget({
                id: cell.id,
                date,
                session,
                quantityMl: cell.quantityMl,
              })
            }
            className="w-7 h-7 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:bg-error-container hover:text-error"
          >
            <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
              delete
            </span>
          </button>
        </div>
        <span className="font-body text-label-sm text-on-surface-variant">
          {actorVerb} by {actor?.name ?? 'User'} · {formatIstDateTime(actorTime)}
        </span>
      </div>
    );
  };

  return (
    <AdminLayout
      title={buffalo ? `${buffalo.name} · ${buffalo.breed}` : 'Buffalo Detail'}
      month={month}
      onMonthChange={setMonth}
    >
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-md lg:py-gutter-lg flex flex-col gap-gutter-lg">
        {/* Contextual Back Link */}
        <div className="flex items-center justify-between gap-gutter-sm">
          <Link
            to="/admin/buffalo"
            className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-md hover:border-primary transition-colors"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Buffalo</span>
          </Link>
        </div>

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

        {loading && !buffalo ? (
          <div className="flex flex-col gap-gutter-lg animate-pulse" aria-label="Loading buffalo details">
            <div className="h-28 rounded-lg bg-surface-container-lowest border border-outline-variant" />
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-32 rounded-lg bg-surface-container-lowest border border-outline-variant" />
              ))}
            </div>
            <div className="h-64 rounded-lg bg-surface-container-lowest border border-outline-variant" />
          </div>
        ) : buffalo ? (
          <>
            {/* Buffalo Identity Card (matches docs/design/admin_buffalo_detail/code.html) */}
            <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
              <div className="flex items-start sm:items-center gap-gutter-md min-w-0">
                <span className="w-14 h-14 rounded-md bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                    agriculture
                  </span>
                </span>
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-gutter-xs sm:gap-gutter-sm">
                    <h2 className="font-headline text-title-lg text-on-surface">
                      {buffalo.name} · {buffalo.breed}
                    </h2>
                    <BuffaloStatusChip status={buffalo.status} />
                    {isArchived && <BuffaloStateChip state={buffalo.state} />}
                  </div>
                  <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                    {buffalo.dob ? `Born ${formatBusinessDate(buffalo.dob)}` : 'Date of birth not set'}
                    {buffalo.motherId && buffalo.motherName && (
                      <>
                        {' · Mother: '}
                        <Link
                          to={`/admin/buffalo/${buffalo.motherId}`}
                          className="text-primary font-label hover:underline"
                        >
                          {buffalo.motherName}
                        </Link>
                      </>
                    )}
                  </p>
                  {isArchived && (
                    <p className="font-body text-body-md text-on-error-container tabular-nums">
                      Marked as {buffalo.state === 'sold' ? 'Sold' : 'Deceased'}
                      {buffalo.stateDate ? ` on ${formatBusinessDate(buffalo.stateDate)}` : ''}
                      {buffalo.stateReason ? ` · Reason: ${buffalo.stateReason}` : ''}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-gutter-xs shrink-0 relative">
                <button
                  type="button"
                  onClick={openEditModal}
                  className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg hover:bg-surface-container shrink-0"
                >
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    edit
                  </span>
                  <span>Edit / Status</span>
                </button>

                {!isArchived && (
                  <div className="relative">
                    <button
                      type="button"
                      aria-label="More buffalo actions"
                      aria-haspopup="menu"
                      aria-expanded={menuOpen}
                      onClick={() => setMenuOpen((prev) => !prev)}
                      className="inline-flex items-center justify-center w-12 h-12 rounded-md bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:bg-surface-container"
                    >
                      <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                        more_vert
                      </span>
                    </button>

                    {menuOpen && (
                      <div
                        role="menu"
                        className="absolute right-0 mt-2 w-56 rounded-md bg-surface-container-lowest border border-outline-variant shadow-lg py-1 z-30"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => openStateModal('sold')}
                          className="w-full px-gutter-md py-3 text-left flex items-center gap-gutter-sm font-label text-label-md text-on-surface hover:bg-surface-container"
                        >
                          <span className="material-symbols-outlined text-title-md text-on-surface-variant" aria-hidden="true">
                            sell
                          </span>
                          <span>Mark as sold</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => openStateModal('deceased')}
                          className="w-full px-gutter-md py-3 text-left flex items-center gap-gutter-sm font-label text-label-md text-error hover:bg-error-container"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            event_busy
                          </span>
                          <span>Mark as deceased</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* 4 Summary Cards */}
            <section
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch"
              aria-label="Buffalo yield summary"
            >
              <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-on-surface-variant">
                  Today&apos;s milk ({formatBusinessDate(data!.todayIst)})
                </span>
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {formatLitres(buffalo.todayTotalMl)}
                </span>
                <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {formatLitres(buffalo.todayMorningMl ?? 0)} Morning ·{' '}
                  {formatLitres(buffalo.todayEveningMl ?? 0)} Evening
                </span>
              </article>

              <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-on-surface-variant">
                  Days since delivery
                </span>
                <span className="font-headline text-headline-lg text-on-surface tabular-nums">
                  {buffalo.daysSinceDelivery !== null
                    ? `${buffalo.daysSinceDelivery} ${buffalo.daysSinceDelivery === 1 ? 'day' : 'days'}`
                    : '—'}
                </span>
                <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {buffalo.deliveryDate
                    ? `Last calved: ${formatBusinessDate(buffalo.deliveryDate)}`
                    : 'No delivery date set'}
                </span>
              </article>

              <article className="h-full bg-surface-container rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-on-surface-variant">
                  Month total ({formatMonthLabel(month)})
                </span>
                <span className="font-headline text-headline-lg text-on-success-container tabular-nums">
                  {formatLitres(monthSummary?.totalMl ?? 0)}
                </span>
                <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                  {monthSummary && monthSummary.averageDailyMl !== null
                    ? `Avg ${formatLitres(monthSummary.averageDailyMl)} / day (${monthSummary.daysWithEntries} ${monthSummary.daysWithEntries === 1 ? 'day' : 'days'})`
                    : 'No entries this month'}
                </span>
              </article>

              {/* Seller-reported vs Actual Average Comparison */}
              <article className="h-full bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-on-surface-variant">
                  Seller vs actual avg
                </span>

                {comparison && !comparison.applicable ? (
                  <>
                    <span className="font-headline text-title-lg text-on-surface-variant">
                      Not applicable
                    </span>
                    <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                      {comparison.actualAverageDailyMl !== null
                        ? `Actual: ${formatLitres(comparison.actualAverageDailyMl)} / day · ${comparison.basisLabel}`
                        : 'No seller claim · No entries yet'}
                    </span>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-baseline gap-gutter-xs">
                      <span className="font-headline text-headline-md text-on-surface tabular-nums">
                        {comparison && comparison.actualAverageDailyMl !== null
                          ? `${formatLitres(comparison.actualAverageDailyMl)}`
                          : '—'}
                      </span>
                      <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                        vs {formatLitres(comparison?.sellerReportedMl ?? 0)} claimed
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                        {comparison?.basisLabel ?? 'No entries yet'}
                      </span>
                      {comparison && comparison.differenceMl !== null && (
                        <span
                          className={
                            comparison.differenceMl >= 0
                              ? 'px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums'
                              : 'px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-sm tabular-nums'
                          }
                        >
                          {comparison.differenceMl >= 0 ? '+' : '−'}
                          {formatLitres(Math.abs(comparison.differenceMl))}
                        </span>
                      )}
                    </div>
                  </>
                )}
              </article>
            </section>

            {/* Main Grid: Daily Production Table (2 cols) + Calves & Status History (1 col) */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-gutter-lg items-start">
              {/* Daily Production Table */}
              <section className="xl:col-span-2 bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
                <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm">
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    <h2 className="font-headline text-title-lg text-on-surface">
                      Daily Production
                    </h2>
                    <div className="inline-flex items-center gap-0.5 min-h-[36px] px-1 rounded-full bg-surface-container border border-outline-variant">
                      <button
                        type="button"
                        aria-label="Previous month"
                        onClick={() => setMonth(shiftMonth(month, -1))}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest"
                      >
                        <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                          chevron_left
                        </span>
                      </button>
                      <span className="font-label text-label-sm text-on-surface px-1.5 tabular-nums whitespace-nowrap">
                        {formatMonthLabel(month)}
                      </span>
                      <button
                        type="button"
                        aria-label="Next month"
                        onClick={() => setMonth(shiftMonth(month, 1))}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-lowest"
                      >
                        <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                          chevron_right
                        </span>
                      </button>
                    </div>
                  </div>

                  {!isArchived && (
                    <button
                      type="button"
                      onClick={() => openAddProduction()}
                      className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-md py-2 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm hover:opacity-95 shrink-0"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        add
                      </span>
                      <span>Add Production</span>
                    </button>
                  )}
                </header>

                {dailyRows.length === 0 ? (
                  <div className="p-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
                    <span className="material-symbols-outlined text-headline-md text-on-surface-variant" aria-hidden="true">
                      water_drop
                    </span>
                    <p className="font-body text-body-md text-on-surface-variant">
                      No production entries for {formatMonthLabel(month)}.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-surface-container text-on-surface">
                        <tr>
                          <th className="px-gutter-md py-3 font-label text-label-md whitespace-nowrap">
                            Date
                          </th>
                          <th className="px-gutter-md py-3 font-label text-label-md">Morning</th>
                          <th className="px-gutter-md py-3 font-label text-label-md">Evening</th>
                          <th className="px-gutter-md py-3 font-label text-label-md whitespace-nowrap text-right">
                            Total
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant">
                        {dailyRows.map((row) => (
                          <tr key={row.date} className="align-top">
                            <td className="px-gutter-md py-3 font-headline text-title-md text-on-surface tabular-nums whitespace-nowrap">
                              {formatBusinessDate(row.date)}
                            </td>
                            <td className="px-gutter-md py-3">
                              {renderSessionCell(row.date, 'morning', row.morning)}
                            </td>
                            <td className="px-gutter-md py-3">
                              {renderSessionCell(row.date, 'evening', row.evening)}
                            </td>
                            <td className="px-gutter-md py-3 font-headline text-title-lg text-on-success-container tabular-nums whitespace-nowrap text-right">
                              {formatLitres(row.totalMl)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Right Column: Current Calf, Grown-Calf History, Status History */}
              <div className="flex flex-col gap-gutter-lg">
                {/* Current Calf Card */}
                <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm p-gutter-lg flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <h2 className="font-headline text-title-lg text-on-surface">Current Calf</h2>
                  </div>

                  {data?.currentCalf ? (
                    <div className="p-gutter-md rounded-md bg-surface-container flex flex-col gap-gutter-sm">
                      <div className="flex items-start justify-between gap-gutter-sm">
                        <div className="min-w-0">
                          <span className="font-headline text-title-md text-on-surface block truncate">
                            {data.currentCalf.name}
                          </span>
                          <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                            Born {formatBusinessDate(data.currentCalf.dob)}
                            {computeCalfAgeLabel(data.currentCalf.dob, todayIst)
                              ? ` · ${computeCalfAgeLabel(data.currentCalf.dob, todayIst)}`
                              : ''}
                          </span>
                        </div>
                        <span
                          className={
                            data.currentCalf.sex === 'female'
                              ? 'px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm shrink-0'
                              : 'px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm shrink-0'
                          }
                        >
                          {data.currentCalf.sex === 'female' ? 'Female' : 'Male'}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => openGrowModal(data.currentCalf!)}
                        className="w-full min-h-[44px] px-gutter-md py-2 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-md hover:bg-surface-container-low"
                      >
                        Mark as grown
                      </button>
                    </div>
                  ) : (
                    <div className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant text-center flex flex-col items-center gap-gutter-sm">
                      <p className="font-body text-body-md text-on-surface-variant">
                        No current calf recorded.
                      </p>
                      {!isArchived && (
                        <button
                          type="button"
                          onClick={openAddCalf}
                          className="inline-flex items-center justify-center gap-gutter-xs min-h-[44px] px-gutter-md py-2 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm hover:opacity-95"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            add
                          </span>
                          <span>Add calf</span>
                        </button>
                      )}
                    </div>
                  )}
                </section>

                {/* Grown-Calf History Card */}
                <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm p-gutter-lg flex flex-col gap-gutter-md">
                  <h2 className="font-headline text-title-lg text-on-surface">
                    Grown-Calf History
                  </h2>

                  {(data?.grownCalves.length ?? 0) === 0 ? (
                    <p className="font-body text-body-md text-on-surface-variant">
                      No grown calves yet.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-gutter-sm">
                      {data!.grownCalves.map((c) => (
                        <div
                          key={c.id}
                          className="p-gutter-md rounded-md bg-surface-container-low border border-outline-variant flex flex-col gap-gutter-xs"
                        >
                          <div className="flex items-start justify-between gap-gutter-sm">
                            <div className="min-w-0">
                              <span className="font-headline text-title-md text-on-surface block truncate">
                                {c.name}
                              </span>
                              <span className="font-body text-label-sm text-on-surface-variant tabular-nums">
                                Born {formatBusinessDate(c.dob)}
                                {c.grownOn ? ` · Grown ${formatBusinessDate(c.grownOn)}` : ''}
                              </span>
                            </div>
                            <span
                              className={
                                c.sex === 'female'
                                  ? 'px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm shrink-0'
                                  : 'px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm shrink-0'
                              }
                            >
                              {c.sex === 'female' ? 'Female' : 'Male'}
                            </span>
                          </div>

                          {c.promotedBuffaloId ? (
                            <Link
                              to={`/admin/buffalo/${c.promotedBuffaloId}`}
                              className="inline-flex items-center gap-1 font-label text-label-sm text-primary hover:underline pt-1"
                            >
                              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                                check_circle
                              </span>
                              <span>
                                Added to main list
                                {c.promotedBuffaloName ? ` (${c.promotedBuffaloName})` : ''}
                              </span>
                            </Link>
                          ) : c.sex === 'female' ? (
                            <button
                              type="button"
                              onClick={() => openPromoteModal(c)}
                              className="mt-1 inline-flex items-center justify-center gap-1 min-h-[40px] px-gutter-md py-1.5 rounded-md bg-primary text-on-primary font-label text-label-sm shadow-sm hover:opacity-95"
                            >
                              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                                arrow_upward
                              </span>
                              <span>Add to main list</span>
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Status History Card */}
                <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm p-gutter-lg flex flex-col gap-gutter-md">
                  <h2 className="font-headline text-title-lg text-on-surface">Status History</h2>
                  {(data?.statusHistory.length ?? 0) === 0 ? (
                    <p className="font-body text-body-md text-on-surface-variant">
                      No status changes recorded.
                    </p>
                  ) : (
                    <ul className="divide-y divide-outline-variant">
                      {data!.statusHistory.map((h) => (
                        <li
                          key={h.id}
                          className="py-2.5 flex items-center justify-between gap-gutter-sm"
                        >
                          <div className="flex flex-col">
                            <span className="font-label text-label-md text-on-surface tabular-nums">
                              {formatBusinessDate(h.changedOn)}
                            </span>
                            <span className="font-body text-label-sm text-on-surface-variant">
                              by {h.changedBy?.name ?? 'Admin'}
                            </span>
                          </div>
                          <BuffaloStatusChip status={h.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          </>
        ) : null}
      </main>

      {/* Edit Buffalo / Status Modal */}
      {editOpen && buffalo && (
        <div
          className="fixed inset-0 z-50 bg-on-background/40 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-buffalo-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingEdit) setEditOpen(false);
          }}
        >
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 id="edit-buffalo-title" className="font-headline text-headline-sm text-on-surface">
                Edit Buffalo / Status
              </h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setEditOpen(false)}
                className="inline-flex items-center justify-center w-10 h-10 rounded-full text-on-surface-variant hover:bg-surface-container"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {editError && (
              <div
                role="alert"
                className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md"
              >
                {editError}
              </div>
            )}

            <form onSubmit={(e) => void handleEditSubmit(e)} className="flex flex-col gap-gutter-md">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-name" className="font-label text-label-md text-on-surface">
                    Name *
                  </label>
                  <input
                    id="edit-name"
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-breed" className="font-label text-label-md text-on-surface">
                    Breed *
                  </label>
                  <input
                    id="edit-breed"
                    type="text"
                    required
                    value={editBreed}
                    onChange={(e) => setEditBreed(e.target.value)}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-seller" className="font-label text-label-md text-on-surface">
                    Seller-reported milk (L/day)
                  </label>
                  <input
                    id="edit-seller"
                    type="number"
                    min="0"
                    max="100"
                    step="0.25"
                    value={editSellerLitres}
                    onChange={(e) => setEditSellerLitres(e.target.value)}
                    placeholder="0 (not applicable)"
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-status" className="font-label text-label-md text-on-surface">
                    Status
                  </label>
                  <select
                    id="edit-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as BuffaloStatus)}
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

              {editStatus !== buffalo.status && (
                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-status-date" className="font-label text-label-md text-on-surface">
                    Status changed on
                  </label>
                  <input
                    id="edit-status-date"
                    type="date"
                    max={todayIst}
                    value={editStatusDate}
                    onChange={(e) => setEditStatusDate(e.target.value)}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-delivery" className="font-label text-label-md text-on-surface">
                    Delivery date
                  </label>
                  <input
                    id="edit-delivery"
                    type="date"
                    max={todayIst}
                    value={editDeliveryDate}
                    onChange={(e) => setEditDeliveryDate(e.target.value)}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-dob" className="font-label text-label-md text-on-surface">
                    Date of birth
                  </label>
                  <input
                    id="edit-dob"
                    type="date"
                    max={todayIst}
                    value={editDob}
                    onChange={(e) => setEditDob(e.target.value)}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditOpen(false)}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mark Sold / Deceased Confirmation Modal */}
      {stateTarget && buffalo && (
        <div
          className="fixed inset-0 z-50 bg-on-background/40 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="state-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingState) setStateTarget(null);
          }}
        >
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl w-full max-w-md p-gutter-lg flex flex-col gap-gutter-md">
            <h2 id="state-modal-title" className="font-headline text-headline-sm text-on-surface">
              Mark {buffalo.name} as {stateTarget === 'sold' ? 'Sold' : 'Deceased'}?
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              This moves {buffalo.name} to the Sold or Deceased history view, excludes it from the active count, and hides it from the buffalo worker&apos;s list. All milk production, status, and calf records stay saved.
            </p>

            {stateError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md">
                {stateError}
              </div>
            )}

            <form onSubmit={(e) => void handleStateSubmit(e)} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-1">
                <label htmlFor="state-date" className="font-label text-label-md text-on-surface">
                  Date (optional)
                </label>
                <input
                  id="state-date"
                  type="date"
                  max={todayIst}
                  value={stateDate}
                  onChange={(e) => setStateDate(e.target.value)}
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="state-reason" className="font-label text-label-md text-on-surface">
                  Reason (optional)
                </label>
                <textarea
                  id="state-reason"
                  rows={3}
                  maxLength={300}
                  value={stateReason}
                  onChange={(e) => setStateReason(e.target.value)}
                  placeholder="Optional note"
                  className="w-full px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  disabled={savingState}
                  onClick={() => setStateTarget(null)}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingState}
                  className={
                    stateTarget === 'deceased'
                      ? 'min-h-[48px] px-gutter-lg py-3 rounded-md bg-error text-on-error font-label text-label-lg shadow-sm disabled:opacity-50'
                      : 'min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50'
                  }
                >
                  {savingState
                    ? 'Saving...'
                    : stateTarget === 'sold'
                      ? 'Confirm Sold'
                      : 'Confirm Deceased'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Production Modal */}
      {prodOpen && buffalo && (
        <div
          className="fixed inset-0 z-50 bg-on-background/40 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="prod-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingProd) setProdOpen(false);
          }}
        >
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl w-full max-w-md p-gutter-lg flex flex-col gap-gutter-md">
            <h2 id="prod-modal-title" className="font-headline text-headline-sm text-on-surface">
              {editingProdId ? 'Edit Production Entry' : 'Add Production Entry'}
            </h2>

            {prodError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md">
                {prodError}
              </div>
            )}

            <form onSubmit={(e) => void handleProdSubmit(e)} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-1">
                <label htmlFor="prod-date" className="font-label text-label-md text-on-surface">
                  Date (today or past) *
                </label>
                <input
                  id="prod-date"
                  type="date"
                  required
                  max={todayIst}
                  value={prodDate}
                  onChange={(e) => setProdDate(e.target.value)}
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface">Session *</span>
                <div className="grid grid-cols-2 gap-gutter-xs">
                  {MILK_SESSIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setProdSession(s)}
                      className={
                        prodSession === s
                          ? 'min-h-[48px] rounded-md bg-primary text-on-primary font-label text-label-md'
                          : 'min-h-[48px] rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-md'
                      }
                    >
                      {s === 'morning' ? 'Morning' : 'Evening'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="prod-litres" className="font-label text-label-md text-on-surface">
                  Quantity (Litres) *
                </label>
                <div className="grid grid-cols-4 gap-gutter-xs">
                  {QUICK_LITRES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setProdLitres(String(q))}
                      className={
                        Number(prodLitres) === q
                          ? 'min-h-[40px] rounded-md bg-primary text-on-primary font-label text-label-sm tabular-nums'
                          : 'min-h-[40px] rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-sm tabular-nums'
                      }
                    >
                      {formatLitres(Math.round(q * 1000))}
                    </button>
                  ))}
                </div>
                <input
                  id="prod-litres"
                  type="number"
                  required
                  min="0.05"
                  max="100"
                  step="0.05"
                  value={prodLitres}
                  onChange={(e) => setProdLitres(e.target.value)}
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  disabled={savingProd}
                  onClick={() => setProdOpen(false)}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProd}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50"
                >
                  {savingProd ? 'Saving...' : editingProdId ? 'Update Entry' : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Production Confirmation Modal */}
      {deleteProdTarget && (
        <div
          className="fixed inset-0 z-50 bg-on-background/40 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-prod-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingProd) setDeleteProdTarget(null);
          }}
        >
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl w-full max-w-md p-gutter-lg flex flex-col gap-gutter-md">
            <h2 id="del-prod-title" className="font-headline text-headline-sm text-on-surface">
              Delete production entry?
            </h2>
            <p className="font-body text-body-md text-on-surface-variant tabular-nums">
              Remove {formatLitres(deleteProdTarget.quantityMl)} ({deleteProdTarget.session}) on{' '}
              {formatBusinessDate(deleteProdTarget.date)}? Daily totals and averages will recalculate automatically.
            </p>
            <div className="flex items-center justify-end gap-gutter-sm pt-2">
              <button
                type="button"
                disabled={deletingProd}
                onClick={() => setDeleteProdTarget(null)}
                className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingProd}
                onClick={() => void handleDeleteProdConfirm()}
                className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-error text-on-error font-label text-label-lg shadow-sm disabled:opacity-50"
              >
                {deletingProd ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Calf Modal */}
      {calfOpen && buffalo && (
        <div
          className="fixed inset-0 z-50 bg-on-background/40 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-calf-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingCalf) setCalfOpen(false);
          }}
        >
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl w-full max-w-md p-gutter-lg flex flex-col gap-gutter-md">
            <h2 id="add-calf-title" className="font-headline text-headline-sm text-on-surface">
              Add Current Calf
            </h2>

            {calfError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md">
                {calfError}
              </div>
            )}

            <form onSubmit={(e) => void handleCalfSubmit(e)} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-1">
                <label htmlFor="calf-name" className="font-label text-label-md text-on-surface">
                  Calf name *
                </label>
                <input
                  id="calf-name"
                  type="text"
                  required
                  maxLength={100}
                  value={calfName}
                  onChange={(e) => setCalfName(e.target.value)}
                  placeholder="e.g. Lakshmi Jr"
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="calf-dob" className="font-label text-label-md text-on-surface">
                  Date of birth *
                </label>
                <input
                  id="calf-dob"
                  type="date"
                  required
                  max={todayIst}
                  value={calfDob}
                  onChange={(e) => setCalfDob(e.target.value)}
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface">Sex *</span>
                <div className="grid grid-cols-2 gap-gutter-xs">
                  {CALF_SEXES.map((sx) => (
                    <button
                      key={sx}
                      type="button"
                      onClick={() => setCalfSex(sx)}
                      className={
                        calfSex === sx
                          ? 'min-h-[48px] rounded-md bg-primary text-on-primary font-label text-label-md'
                          : 'min-h-[48px] rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-md'
                      }
                    >
                      {sx === 'female' ? 'Female' : 'Male'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  disabled={savingCalf}
                  onClick={() => setCalfOpen(false)}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCalf}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50"
                >
                  {savingCalf ? 'Saving...' : 'Add calf'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mark Calf Grown Modal */}
      {growTarget && (
        <div
          className="fixed inset-0 z-50 bg-on-background/40 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grow-calf-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingGrow) setGrowTarget(null);
          }}
        >
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl w-full max-w-md p-gutter-lg flex flex-col gap-gutter-md">
            <h2 id="grow-calf-title" className="font-headline text-headline-sm text-on-surface">
              Mark {growTarget.name} as grown?
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              This moves {growTarget.name} to grown-calf history so you can record a new current calf.
              {growTarget.sex === 'female'
                ? ' Grown female calves can then be added to the main Buffaloes list.'
                : ''}
            </p>

            {growError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md">
                {growError}
              </div>
            )}

            <form onSubmit={(e) => void handleGrowSubmit(e)} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-1">
                <label htmlFor="grow-date" className="font-label text-label-md text-on-surface">
                  Date marked grown
                </label>
                <input
                  id="grow-date"
                  type="date"
                  max={todayIst}
                  value={growDate}
                  onChange={(e) => setGrowDate(e.target.value)}
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  disabled={savingGrow}
                  onClick={() => setGrowTarget(null)}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGrow}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50"
                >
                  {savingGrow ? 'Saving...' : 'Mark as grown'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Promote Female Calf Modal */}
      {promoteTarget && buffalo && (
        <div
          className="fixed inset-0 z-50 bg-on-background/40 flex items-center justify-center p-gutter-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="promote-calf-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingPromote) setPromoteTarget(null);
          }}
        >
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant shadow-xl w-full max-w-md p-gutter-lg flex flex-col gap-gutter-md">
            <h2 id="promote-calf-title" className="font-headline text-headline-sm text-on-surface">
              Add {promoteTarget.name} to main list
            </h2>
            <p className="font-body text-body-md text-on-surface-variant tabular-nums">
              Carries over name <strong>{promoteTarget.name}</strong>, date of birth{' '}
              <strong>{formatBusinessDate(promoteTarget.dob)}</strong>, and mother{' '}
              <strong>{buffalo.name}</strong>. Seller-reported milk will be Not applicable (0 L).
            </p>

            {promoteError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md">
                {promoteError}
              </div>
            )}

            <form onSubmit={(e) => void handlePromoteSubmit(e)} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-1">
                <label htmlFor="promote-breed" className="font-label text-label-md text-on-surface">
                  Breed
                </label>
                <input
                  id="promote-breed"
                  type="text"
                  maxLength={100}
                  value={promoteBreed}
                  onChange={(e) => setPromoteBreed(e.target.value)}
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="promote-status" className="font-label text-label-md text-on-surface">
                  Initial status
                </label>
                <select
                  id="promote-status"
                  value={promoteStatus}
                  onChange={(e) => setPromoteStatus(e.target.value as BuffaloStatus)}
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {BUFFALO_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {BUFFALO_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-gutter-sm pt-2">
                <button
                  type="button"
                  disabled={savingPromote}
                  onClick={() => setPromoteTarget(null)}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPromote}
                  className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-50"
                >
                  {savingPromote ? 'Adding...' : 'Add to main list'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
