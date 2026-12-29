import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  DELIVERY_SCHEDULES,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  formatInr,
  formatIndianPhone,
  formatIstDateTime,
  getIstMonth,
  getUtf8ByteLength,
  normalizeIndianPhone,
  rupeesToPaise,
  type AdminPeopleListResponse,
  type DeliverySchedule,
  type ManageableRole,
  type PeopleStatusFilter,
  type PersonSummary,
  getInitials,
  type ResetPasswordResponse,
} from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';
import AdminProductsSection from '../components/AdminProductsSection';
import AdminShopSalesSection from '../components/AdminShopSalesSection';
import BulkCustomersOverviewCard from '../components/BulkCustomersOverviewCard';
import FarmerSupplyOverviewCard from '../components/FarmerSupplyOverviewCard';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiFetch } from '../lib/api';

const FARM_ROLE_TABS: { role: ManageableRole; label: string; labelKey: 'peopleRoleCustomers' | 'peopleRoleDelivery' | 'peopleRoleGrazing' | 'peopleRoleBuffalo'; singular: string }[] = [
  { role: 'customer', label: 'Customers', labelKey: 'peopleRoleCustomers', singular: 'Customer' },
  { role: 'delivery', label: 'Delivery', labelKey: 'peopleRoleDelivery', singular: 'Delivery Person' },
  { role: 'grazing', label: 'Grazing', labelKey: 'peopleRoleGrazing', singular: 'Grazing Worker' },
  { role: 'buffalo', label: 'Buffalo Workers', labelKey: 'peopleRoleBuffalo', singular: 'Buffalo Worker' },
];

const ROLE_TABS: { role: ManageableRole; label: string; labelKey: 'peopleRoleCustomers' | 'peopleRoleDelivery' | 'peopleRoleGrazing' | 'peopleRoleFarmers' | 'peopleRoleBuffalo'; singular: string }[] = [
  ...FARM_ROLE_TABS,
  { role: 'farmer', label: 'Farmers', labelKey: 'peopleRoleFarmers', singular: 'Farmer' },
];

type PeopleSection = 'farm' | 'shop';
type ShopSubTab = 'sales' | 'products' | 'bulk' | 'farmers';

const PAGE_LIMIT = 10;

function getRoleMeta(role: ManageableRole) {
  return ROLE_TABS.find((t) => t.role === role) ?? ROLE_TABS[0]!;
}

export default function AdminPeoplePage() {
  const { user: currentAdmin } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const roleParam = searchParams.get('role');
  const sectionParam = searchParams.get('section');
  const shopTabParam = searchParams.get('tab');

  const activeSection: PeopleSection =
    sectionParam === 'shop' || roleParam === 'farmer' ? 'shop' : 'farm';
  const activeShopTab: ShopSubTab =
    shopTabParam === 'farmers' || roleParam === 'farmer'
      ? 'farmers'
      : shopTabParam === 'bulk'
        ? 'bulk'
        : shopTabParam === 'products'
          ? 'products'
          : 'sales';
  const isBulkCustomersView = activeSection === 'shop' && activeShopTab === 'bulk';
  const activeRole: ManageableRole =
    activeSection === 'shop'
      ? activeShopTab === 'bulk'
        ? 'customer'
        : 'farmer'
      : FARM_ROLE_TABS.some((tab) => tab.role === roleParam)
        ? (roleParam as ManageableRole)
        : 'customer';
  const showPeopleList =
    activeSection === 'farm' || activeShopTab === 'bulk' || activeShopTab === 'farmers';
  const [month, setMonth] = useState(getIstMonth());
  const [statusFilter, setStatusFilter] = useState<PeopleStatusFilter>('active');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AdminPeopleListResponse>({
    items: [],
    total: 0,
    page: 1,
    limit: PAGE_LIMIT,
    counts: { customer: 0, delivery: 0, grazing: 0, farmer: 0, buffalo: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Action menu state
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Drawers & modals
  const [addOpen, setAddOpen] = useState(false);
  const [detailPerson, setDetailPerson] = useState<PersonSummary | null>(null);
  const [editPerson, setEditPerson] = useState<PersonSummary | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<PersonSummary | null>(null);
  const [reactivateTarget, setReactivateTarget] = useState<PersonSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PersonSummary | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<PersonSummary | null>(null);
  const [resetResult, setResetResult] = useState<{
    person: PersonSummary;
    temporaryPassword: string;
  } | null>(null);

  // Add form state
  const [addName, setAddName] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [addPassword, setAddPassword] = useState('');
  const [addPay, setAddPay] = useState('450');
  const [addSchedule, setAddSchedule] = useState<DeliverySchedule | null>(null);
  const [addCustomerCode, setAddCustomerCode] = useState('');
  const [addBulkPriceRupees, setAddBulkPriceRupees] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [addSaving, setAddSaving] = useState(false);

  // Edit form state
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  // Deactivate form state
  const [deactReason, setDeactReason] = useState('');
  const [deactError, setDeactError] = useState<string | null>(null);
  const [deactSaving, setDeactSaving] = useState(false);

  // Reset password form state
  const [resetMode, setResetMode] = useState<'generate' | 'custom'>('generate');
  const [resetCustomPw, setResetCustomPw] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSaving, setResetSaving] = useState(false);
  const [copiedPw, setCopiedPw] = useState(false);

  // Debounce search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Close row menu when clicking outside
  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [openMenuId]);

  const fetchPeople = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams({
        role: activeRole,
        status: statusFilter,
        q: searchQuery,
        page: String(page),
        limit: String(PAGE_LIMIT),
      });
      if (activeRole === 'customer') {
        params.set('customerType', isBulkCustomersView ? 'bulk' : 'regular');
      }
      const res = await apiFetch<AdminPeopleListResponse>(`/admin/people?${params.toString()}`);
      setData(res);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Failed to load people');
    } finally {
      setLoading(false);
    }
  }, [activeRole, isBulkCustomersView, statusFilter, searchQuery, page]);

  useEffect(() => {
    void fetchPeople();
  }, [fetchPeople]);

  const openAddDrawer = () => {
    setAddName('');
    setAddPhone('');
    setAddPassword('');
    setAddPay(activeRole === 'buffalo' ? '15000' : '450');
    setAddSchedule(null);
    setAddCustomerCode('');
    setAddBulkPriceRupees('');
    setAddError(null);
    setAddOpen(true);
  };

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAddError(null);

    const normalized = normalizeIndianPhone(addPhone);
    if (addName.trim().length < 2) {
      setAddError('Name must be at least 2 characters');
      return;
    }
    if (!normalized) {
      setAddError('Enter a valid 10-digit Indian mobile number');
      return;
    }
    if (addPassword.length < PASSWORD_MIN_LENGTH) {
      setAddError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
      return;
    }
    if (getUtf8ByteLength(addPassword) > PASSWORD_MAX_BYTES) {
      setAddError(`Password must be at most ${PASSWORD_MAX_BYTES} bytes`);
      return;
    }

    const body: Record<string, unknown> = {
      role: activeRole,
      name: addName.trim(),
      phone: normalized,
      password: addPassword,
    };

    if (activeRole === 'customer') {
      body.customerCode = addCustomerCode.trim() ? addCustomerCode.trim().toUpperCase() : null;
      if (isBulkCustomersView) {
        const priceNum = Number(addBulkPriceRupees);
        if (!Number.isFinite(priceNum) || priceNum < 1 || priceNum > 500) {
          setAddError('Enter a valid custom price per litre (₹1 to ₹500).');
          return;
        }
        body.customerType = 'bulk';
        body.customPricePaisePerLitre = rupeesToPaise(priceNum);
        body.deliverySchedule = null;
      } else {
        body.customerType = 'regular';
        body.deliverySchedule = addSchedule;
      }
    } else if (activeRole === 'grazing') {
      const num = Number(addPay);
      if (!Number.isFinite(num) || num < 0) {
        setAddError('Enter a valid daily wage in rupees');
        return;
      }
      body.dailyWagePaise = rupeesToPaise(num);
    } else if (activeRole === 'buffalo') {
      const num = Number(addPay);
      if (!Number.isFinite(num) || num < 0) {
        setAddError('Enter a valid monthly salary in rupees');
        return;
      }
      body.monthlySalaryPaise = rupeesToPaise(num);
    }

    setAddSaving(true);
    try {
      await apiFetch<{ person: PersonSummary }>('/admin/people', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setAddOpen(false);
      showToast(`${getRoleMeta(activeRole).singular} added successfully`);
      await fetchPeople();
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : 'Failed to save person');
    } finally {
      setAddSaving(false);
    }
  };

  const openEditModal = (person: PersonSummary) => {
    setOpenMenuId(null);
    setEditPerson(person);
    setEditName(person.name);
    setEditPhone(person.phone.replace(/^\+91/, ''));
    setEditError(null);
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editPerson) return;
    setEditError(null);

    const normalized = normalizeIndianPhone(editPhone);
    if (editName.trim().length < 2) {
      setEditError('Name must be at least 2 characters');
      return;
    }
    if (!normalized) {
      setEditError('Enter a valid 10-digit Indian mobile number');
      return;
    }

    setEditSaving(true);
    try {
      const res = await apiFetch<{ person: PersonSummary }>(`/admin/people/${editPerson.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editName.trim(), phone: normalized }),
      });
      setEditPerson(null);
      if (detailPerson?.id === res.person.id) setDetailPerson(res.person);
      showToast('Details updated');
      await fetchPeople();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Failed to update details');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeactivateConfirm = async () => {
    if (!deactivateTarget) return;
    setDeactError(null);
    setDeactSaving(true);
    try {
      const res = await apiFetch<{ person: PersonSummary }>(
        `/admin/people/${deactivateTarget.id}/deactivate`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: deactReason.trim() || undefined }),
        },
      );
      setDeactivateTarget(null);
      setDeactReason('');
      if (detailPerson?.id === res.person.id) setDetailPerson(res.person);
      showToast(`${res.person.name} deactivated`);
      await fetchPeople();
    } catch (err) {
      setDeactError(err instanceof ApiError ? err.message : 'Could not deactivate account');
    } finally {
      setDeactSaving(false);
    }
  };

  const handleReactivateConfirm = async () => {
    if (!reactivateTarget) return;
    try {
      const res = await apiFetch<{ person: PersonSummary }>(
        `/admin/people/${reactivateTarget.id}/reactivate`,
        { method: 'POST' },
      );
      setReactivateTarget(null);
      if (detailPerson?.id === res.person.id) setDetailPerson(res.person);
      showToast(`${res.person.name} reactivated`);
      await fetchPeople();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not reactivate account');
      setReactivateTarget(null);
    }
  };

  const handleDeleteCustomerConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    setDeleteSaving(true);
    try {
      await apiFetch(`/admin/people/${deleteTarget.id}`, { method: 'DELETE' });
      const deletedName = deleteTarget.name;
      if (detailPerson?.id === deleteTarget.id) setDetailPerson(null);
      setDeleteTarget(null);
      showToast(`${deletedName} and all their records deleted permanently`);
      await fetchPeople();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Could not delete customer');
    } finally {
      setDeleteSaving(false);
    }
  };

  const openResetModal = (person: PersonSummary) => {
    setOpenMenuId(null);
    setResetTarget(person);
    setResetMode('generate');
    setResetCustomPw('');
    setResetError(null);
    setCopiedPw(false);
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);

    if (resetMode === 'custom' && resetCustomPw.length < PASSWORD_MIN_LENGTH) {
      setResetError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
      return;
    }
    if (resetMode === 'custom' && getUtf8ByteLength(resetCustomPw) > PASSWORD_MAX_BYTES) {
      setResetError(`Password must be at most ${PASSWORD_MAX_BYTES} bytes`);
      return;
    }

    setResetSaving(true);
    try {
      const res = await apiFetch<ResetPasswordResponse>(
        `/admin/people/${resetTarget.id}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify(
            resetMode === 'generate' ? { generate: true } : { password: resetCustomPw },
          ),
        },
      );
      setResetTarget(null);
      if (res.temporaryPassword) {
        setResetResult({ person: res.user, temporaryPassword: res.temporaryPassword });
      }
      if (detailPerson?.id === res.user.id) setDetailPerson(res.user);
      showToast('Password reset. All active sessions signed out.');
      await fetchPeople();
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : 'Could not reset password');
    } finally {
      setResetSaving(false);
    }
  };

  const copyTemporaryPassword = async () => {
    if (!resetResult?.temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(resetResult.temporaryPassword);
      setCopiedPw(true);
    } catch {
      setCopiedPw(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(data.total / data.limit));
  const startIdx = data.total === 0 ? 0 : (data.page - 1) * data.limit + 1;
  const endIdx = Math.min(data.total, data.page * data.limit);
  const roleMeta = getRoleMeta(activeRole);

  const renderPersonSubtitle = (person: PersonSummary) => {
    const phoneDisplay = formatIndianPhone(person.phone);
    if (!person.isActive && person.deactivationReason) {
      return `${phoneDisplay} · ${person.deactivationReason}`;
    }
    if (person.role === 'grazing' && person.dailyWagePaise != null) {
      return `${phoneDisplay} · Wage: ${formatInr(person.dailyWagePaise)}/day`;
    }
    if (person.role === 'buffalo' && person.monthlySalaryPaise != null) {
      return `${phoneDisplay} · Salary: ${formatInr(person.monthlySalaryPaise)}/month`;
    }
    if (person.role === 'customer') {
      if (person.customerType === 'bulk') {
        const rateLabel =
          person.customPricePaisePerLitre != null
            ? `${formatInr(person.customPricePaisePerLitre)} / L`
            : '—';
        return `${phoneDisplay} · ${t('shopPickupOnlyLabel')} · ${rateLabel}`;
      }
      const schedLabel =
        person.deliverySchedule === 'morning'
          ? t('morning')
          : person.deliverySchedule === 'evening'
            ? t('evening')
            : person.deliverySchedule === 'both'
              ? t('scheduleBoth')
              : t('scheduleUnassigned');
      return `${phoneDisplay} · ${schedLabel}`;
    }
    return phoneDisplay;
  };

  return (
    <AdminLayout title={t('tabPeople')} month={month} onMonthChange={setMonth}>
      <main className="max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-md lg:py-gutter-lg flex flex-col gap-gutter-md lg:gap-gutter-lg">
        {/* Top-level Section Tabs: Farm vs Shop */}
        <div
          className="grid grid-cols-2 gap-gutter-sm max-w-md"
          role="tablist"
          aria-label="Farm and Shop sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'farm'}
            onClick={() => {
              const next = new URLSearchParams();
              next.set('section', 'farm');
              next.set('role', activeSection === 'farm' ? activeRole : 'customer');
              setSearchParams(next, { replace: true });
              setPage(1);
            }}
            className={
              activeSection === 'farm'
                ? 'min-h-[48px] px-gutter-md rounded-lg bg-primary text-on-primary font-label text-label-lg flex items-center justify-center gap-2 shadow-sm'
                : 'min-h-[48px] px-gutter-md rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-lg flex items-center justify-center gap-2 hover:border-primary'
            }
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              agriculture
            </span>
            <span>{t('peopleSectionFarm')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'shop'}
            onClick={() => {
              const next = new URLSearchParams();
              next.set('section', 'shop');
              next.set('tab', activeSection === 'shop' ? activeShopTab : 'sales');
              if (activeSection === 'shop' && activeShopTab === 'farmers') {
                next.set('role', 'farmer');
              }
              setSearchParams(next, { replace: true });
              setPage(1);
            }}
            className={
              activeSection === 'shop'
                ? 'min-h-[48px] px-gutter-md rounded-lg bg-primary text-on-primary font-label text-label-lg flex items-center justify-center gap-2 shadow-sm'
                : 'min-h-[48px] px-gutter-md rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label text-label-lg flex items-center justify-center gap-2 hover:border-primary'
            }
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              storefront
            </span>
            <span>{t('peopleSectionShop')}</span>
          </button>
        </div>

        {/* Sub-tabs for Farm (Customers, Delivery, Grazing, Buffalo Workers) */}
        {activeSection === 'farm' && (
          <div
            className="flex items-center lg:flex-wrap gap-gutter-xs lg:gap-gutter-sm overflow-x-auto pb-1 lg:pb-gutter-sm lg:border-b lg:border-outline-variant"
            role="tablist"
            aria-label="Farm people categories"
          >
            {FARM_ROLE_TABS.map((tab) => {
              const isSelected = tab.role === activeRole;
              const count = data.counts[tab.role] ?? 0;
              return (
                <button
                  key={tab.role}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    const next = new URLSearchParams();
                    next.set('section', 'farm');
                    next.set('role', tab.role);
                    setSearchParams(next, { replace: true });
                    setPage(1);
                  }}
                  className={
                    isSelected
                      ? 'min-h-[44px] px-gutter-md py-2 rounded-full bg-primary text-on-primary font-label text-label-md whitespace-nowrap shrink-0'
                      : 'min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface font-label text-label-md hover:border-primary border border-outline-variant whitespace-nowrap shrink-0'
                  }
                >
                  <span>
                    {t(tab.labelKey)} ({count})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Sub-tabs for Shop (Milk Sales, Farmers) */}
        {activeSection === 'shop' && (
          <div
            className="flex items-center lg:flex-wrap gap-gutter-xs lg:gap-gutter-sm overflow-x-auto pb-1 lg:pb-gutter-sm lg:border-b lg:border-outline-variant"
            role="tablist"
            aria-label="Shop categories"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeShopTab === 'sales'}
              onClick={() => {
                const next = new URLSearchParams();
                next.set('section', 'shop');
                next.set('tab', 'sales');
                setSearchParams(next, { replace: true });
              }}
              className={
                activeShopTab === 'sales'
                  ? 'min-h-[44px] px-gutter-md py-2 rounded-full bg-primary text-on-primary font-label text-label-md whitespace-nowrap shrink-0'
                  : 'min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface font-label text-label-md hover:border-primary border border-outline-variant whitespace-nowrap shrink-0'
              }
            >
              {t('shopTabSales')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeShopTab === 'products'}
              onClick={() => {
                const next = new URLSearchParams();
                next.set('section', 'shop');
                next.set('tab', 'products');
                setSearchParams(next, { replace: true });
              }}
              className={
                activeShopTab === 'products'
                  ? 'min-h-[44px] px-gutter-md py-2 rounded-full bg-primary text-on-primary font-label text-label-md whitespace-nowrap shrink-0'
                  : 'min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface font-label text-label-md hover:border-primary border border-outline-variant whitespace-nowrap shrink-0'
              }
            >
              {t('shopTabProducts')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeShopTab === 'bulk'}
              onClick={() => {
                const next = new URLSearchParams();
                next.set('section', 'shop');
                next.set('tab', 'bulk');
                setSearchParams(next, { replace: true });
                setPage(1);
              }}
              className={
                activeShopTab === 'bulk'
                  ? 'min-h-[44px] px-gutter-md py-2 rounded-full bg-primary text-on-primary font-label text-label-md whitespace-nowrap shrink-0'
                  : 'min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface font-label text-label-md hover:border-primary border border-outline-variant whitespace-nowrap shrink-0'
              }
            >
              {t('shopTabBulkCustomers')} ({data.bulkCustomerCount ?? 0})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeShopTab === 'farmers'}
              onClick={() => {
                const next = new URLSearchParams();
                next.set('section', 'shop');
                next.set('tab', 'farmers');
                next.set('role', 'farmer');
                setSearchParams(next, { replace: true });
                setPage(1);
              }}
              className={
                activeShopTab === 'farmers'
                  ? 'min-h-[44px] px-gutter-md py-2 rounded-full bg-primary text-on-primary font-label text-label-md whitespace-nowrap shrink-0'
                  : 'min-h-[44px] px-gutter-md py-2 rounded-full bg-surface-container text-on-surface font-label text-label-md hover:border-primary border border-outline-variant whitespace-nowrap shrink-0'
              }
            >
              {t('peopleRoleFarmers')} ({data.counts.farmer ?? 0})
            </button>
          </div>
        )}

        {/* Shop Milk Sales View */}
        {activeSection === 'shop' && activeShopTab === 'sales' && (
          <AdminShopSalesSection month={month} onToast={showToast} />
        )}

        {/* Shop Products View */}
        {activeSection === 'shop' && activeShopTab === 'products' && (
          <AdminProductsSection month={month} />
        )}

        {showPeopleList && (
        <>
        {/* Search, Filter, + Add */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-gutter-sm lg:gap-gutter-md">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm flex-1">
            <div className="relative flex-1 max-w-md">
              <span
                className="material-symbols-outlined text-title-lg text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                autoComplete="off"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t('searchNameOrPhone')}
                aria-label={t('searchNameOrPhone')}
                className="w-full min-h-[48px] pl-11 pr-gutter-md py-2 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface placeholder:text-outline focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </div>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as PeopleStatusFilter);
                setPage(1);
              }}
              className="min-h-[48px] px-gutter-md py-2 rounded-md bg-surface-container-lowest border border-outline-variant font-label text-label-md text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <option value="active">{t('statusLabel')}: {t('activeBadge')}</option>
              <option value="deactivated">{t('deactivatedBadge')}</option>
              <option value="all">{t('allFilter')}</option>
            </select>
          </div>

          <button
            type="button"
            onClick={openAddDrawer}
            className="inline-flex items-center justify-center gap-gutter-xs min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm hover:opacity-95"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              add
            </span>
            <span>Add</span>
          </button>
        </div>

        {/* Error state */}
        {loadError && (
          <div
            role="alert"
            className="rounded-md bg-error-container text-on-error-container p-gutter-md flex items-center justify-between gap-gutter-sm"
          >
            <span className="font-body text-body-md">{loadError}</span>
            <button
              type="button"
              onClick={() => void fetchPeople()}
              className="font-label text-label-md underline"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading skeleton */}
        {loading && (
          <div className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm divide-y divide-outline-variant">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="p-gutter-md lg:px-gutter-lg flex items-center gap-gutter-md">
                <div className="w-11 h-11 rounded-full bg-surface-container animate-pulse shrink-0" />
                <div className="flex-1 flex flex-col gap-2">
                  <div className="h-4 w-40 rounded bg-surface-container animate-pulse" />
                  <div className="h-3 w-56 rounded bg-surface-container animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Empty state */}
        {!loading && !loadError && data.items.length === 0 && (
          <div className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
            <span
              className="material-symbols-outlined text-headline-lg text-outline"
              aria-hidden="true"
            >
              groups
            </span>
            <p className="font-headline text-title-lg text-on-surface">
              No {roleMeta.label.toLowerCase()} found
            </p>
            <p className="font-body text-body-md text-on-surface-variant">
              {searchQuery
                ? 'Try clearing your search or changing the status filter.'
                : `No ${statusFilter === 'all' ? '' : `${statusFilter} `}${roleMeta.label.toLowerCase()} yet.`}
            </p>
          </div>
        )}

        {/* Desktop List (matches admin_people) */}
        {!loading && data.items.length > 0 && (
          <>
            <section
              className="hidden sm:block bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm divide-y divide-outline-variant"
              aria-label="People list"
            >
              {data.items.map((person) => {
                const isSelf = currentAdmin?.id === person.id;
                const menuOpen = openMenuId === person.id;
                return (
                  <div
                    key={person.id}
                    className={`p-gutter-md lg:px-gutter-lg flex items-center justify-between gap-gutter-md ${
                      person.isActive ? '' : 'bg-surface-container-low'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (person.role === 'customer') {
                          navigate(`/admin/people/customers/${person.id}`);
                        } else if (person.role === 'farmer') {
                          navigate(`/admin/people/farmers/${person.id}`);
                        } else if (person.role === 'delivery') {
                          navigate(`/admin/people/delivery/${person.id}`);
                        } else if (person.role === 'buffalo') {
                          navigate(`/admin/people/buffalo/${person.id}`);
                        } else {
                          setDetailPerson(person);
                        }
                      }}
                      className="flex items-center gap-gutter-md text-left min-w-0 flex-1"
                    >
                      <span
                        className={`w-11 h-11 rounded-full font-headline text-title-md flex items-center justify-center shrink-0 ${
                          person.isActive
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-muted text-on-muted'
                        }`}
                      >
                        {getInitials(person.name)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-gutter-sm">
                          {person.role === 'customer' && person.customerCode && (
                            <span className="px-2 py-0.5 rounded-md bg-secondary-container text-on-secondary-container font-label text-label-sm tabular-nums">
                              {person.customerCode}
                            </span>
                          )}
                          <span
                            className={`font-headline text-title-md truncate ${
                              person.isActive ? 'text-on-surface' : 'text-on-surface-variant'
                            }`}
                          >
                            {person.name}
                          </span>
                          <span
                            className={
                              person.isActive
                                ? 'px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
                                : 'px-2.5 py-0.5 rounded-full bg-muted text-on-muted font-label text-label-sm'
                            }
                          >
                            {person.isActive ? 'Active' : 'Deactivated'}
                          </span>
                          {person.mustChangePassword && (
                            <span className="px-2.5 py-0.5 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm">
                              Password reset pending
                            </span>
                          )}
                        </div>
                        <p className="font-body text-body-md text-on-surface-variant tabular-nums truncate">
                          {renderPersonSubtitle(person)}
                        </p>
                      </div>
                    </button>

                    <div className="relative flex items-center gap-gutter-sm shrink-0">
                      <button
                        type="button"
                        aria-label={`Actions for ${person.name}`}
                        aria-expanded={menuOpen}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenMenuId(menuOpen ? null : person.id);
                        }}
                        className="inline-flex items-center justify-center w-11 h-11 rounded-full text-on-surface-variant hover:bg-surface-container"
                      >
                        <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                          more_vert
                        </span>
                      </button>

                      {menuOpen && (
                        <div
                          role="menu"
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-12 z-30 w-52 bg-surface-container-lowest rounded-md border border-outline-variant shadow-lg py-1 flex flex-col"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              setDetailPerson(person);
                            }}
                            className="flex items-center gap-gutter-sm px-gutter-md py-2.5 text-left font-body text-body-md text-on-surface hover:bg-surface-container"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              visibility
                            </span>
                            <span>View details</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => openEditModal(person)}
                            className="flex items-center gap-gutter-sm px-gutter-md py-2.5 text-left font-body text-body-md text-on-surface hover:bg-surface-container"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              edit
                            </span>
                            <span>Edit name &amp; phone</span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => openResetModal(person)}
                            className="flex items-center gap-gutter-sm px-gutter-md py-2.5 text-left font-body text-body-md text-on-surface hover:bg-surface-container"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              lock_reset
                            </span>
                            <span>Reset password</span>
                          </button>
                          {person.isActive ? (
                            <button
                              type="button"
                              role="menuitem"
                              disabled={isSelf}
                              onClick={() => {
                                setOpenMenuId(null);
                                setDeactReason('');
                                setDeactError(null);
                                setDeactivateTarget(person);
                              }}
                              className="flex items-center gap-gutter-sm px-gutter-md py-2.5 text-left font-body text-body-md text-error hover:bg-error-container/50 disabled:opacity-40"
                            >
                              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                person_off
                              </span>
                              <span>Deactivate</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                setReactivateTarget(person);
                              }}
                              className="flex items-center gap-gutter-sm px-gutter-md py-2.5 text-left font-body text-body-md text-primary hover:bg-success-container"
                            >
                              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                person_check
                              </span>
                              <span>Reactivate</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Mobile Card List (matches mobile_admin_people) */}
            <section className="flex sm:hidden flex-col gap-gutter-sm" aria-label="People list">
              {data.items.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => {
                      if (person.role === 'customer') {
                        navigate(`/admin/people/customers/${person.id}`);
                      } else if (person.role === 'farmer') {
                        navigate(`/admin/people/farmers/${person.id}`);
                      } else if (person.role === 'delivery') {
                        navigate(`/admin/people/delivery/${person.id}`);
                      } else if (person.role === 'buffalo') {
                        navigate(`/admin/people/buffalo/${person.id}`);
                      } else {
                        setDetailPerson(person);
                      }
                    }}
                    className={`w-full text-left rounded-lg p-gutter-md border border-outline-variant shadow-sm flex items-center justify-between gap-gutter-sm ${
                      person.isActive ? 'bg-surface-container-lowest' : 'bg-surface-container-low'
                    }`}
                  >
                  <div className="min-w-0">
                    <p className="font-headline text-title-md text-on-surface truncate flex items-center gap-1.5">
                      {person.role === 'customer' && person.customerCode && (
                        <span className="px-2 py-0.5 rounded-md bg-secondary-container text-on-secondary-container font-label text-label-sm tabular-nums shrink-0">
                          {person.customerCode}
                        </span>
                      )}
                      <span className="truncate">{person.name}</span>
                    </p>
                    <p className="font-body text-body-md text-on-surface-variant tabular-nums truncate">
                      {renderPersonSubtitle(person)}
                    </p>
                  </div>
                  <span
                    className={
                      person.isActive
                        ? 'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0'
                        : 'px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm shrink-0'
                    }
                  >
                    {person.isActive ? 'Active' : 'Deactivated'}
                  </span>
                </button>
              ))}
            </section>

            {/* Pagination */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-gutter-md">
              <span className="font-body text-body-md text-on-surface-variant tabular-nums">
                Showing {startIdx}–{endIdx} of {data.total}
              </span>
              <div className="flex items-center gap-gutter-xs">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[40px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-on-surface-variant disabled:opacity-50 font-label text-label-md hover:border-primary"
                >
                  Previous
                </button>
                <button
                  type="button"
                  aria-current="page"
                  className="min-h-[40px] px-3 rounded-md bg-primary text-on-primary font-label text-label-md tabular-nums"
                >
                  {page} / {totalPages}
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[40px] px-3 rounded-md bg-surface-container-lowest border border-outline-variant text-on-surface disabled:opacity-50 font-label text-label-md hover:border-primary"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}

        {/* Farmer supply overview (below farmers list on Shop → Farmers tab) */}
        {activeRole === 'farmer' && <FarmerSupplyOverviewCard month={month} />}

        {/* Bulk customers overview (below bulk list on Shop → Bulk Customers tab) */}
        {isBulkCustomersView && <BulkCustomersOverviewCard month={month} />}
        </>
        )}
      </main>

      {/* Add Person Side Drawer (matches admin_people addWorkerBackdrop) */}
      {addOpen && (
        <div
          className="fixed inset-0 z-40 bg-on-surface/40 flex justify-end"
          onClick={() => setAddOpen(false)}
        >
          <aside
            className="w-full max-w-md bg-surface-container-lowest min-h-screen p-gutter-lg shadow-xl flex flex-col justify-between gap-gutter-lg overflow-y-auto"
            aria-label={`Add ${roleMeta.singular}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-gutter-lg">
              <header className="flex items-center justify-between border-b border-outline-variant pb-gutter-md">
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-headline-sm text-on-surface">
                    Add {roleMeta.singular}
                  </h2>
                  <span className="self-start px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                    Department: {roleMeta.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  aria-label="Close panel"
                  className="w-11 h-11 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    close
                  </span>
                </button>
              </header>

              {addError && (
                <div
                  role="alert"
                  className="rounded-md bg-error-container text-on-error-container p-gutter-md font-body text-body-md"
                >
                  {addError}
                </div>
              )}

              <form
                id="addPersonForm"
                onSubmit={(e) => void handleAddSubmit(e)}
                className="flex flex-col gap-gutter-md"
              >
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">Name</span>
                  <input
                    type="text"
                    autoComplete="name"
                    value={addName}
                    onChange={(e) => setAddName(e.target.value)}
                    placeholder="e.g. Ramesh Babu"
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">Phone number</span>
                  <div className="relative flex items-center">
                    <span
                      className="absolute left-gutter-md font-label text-label-lg text-on-surface-variant"
                      aria-hidden="true"
                    >
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      value={addPhone}
                      onChange={(e) => setAddPhone(e.target.value)}
                      placeholder="98480 12345"
                      className="w-full min-h-[48px] pl-14 pr-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">Password</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={addPassword}
                    onChange={(e) => setAddPassword(e.target.value)}
                    placeholder="Create initial password (min 8 chars)"
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </label>

                {activeRole === 'customer' && (
                  <div className="flex flex-col gap-gutter-sm">
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-md text-on-surface">
                        {t('customerIdLabel')}
                      </span>
                      <input
                        type="text"
                        maxLength={20}
                        autoComplete="off"
                        value={addCustomerCode}
                        onChange={(e) => setAddCustomerCode(e.target.value.toUpperCase())}
                        placeholder={t('customerIdPlaceholder')}
                        className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface uppercase tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      />
                    </label>
                    {isBulkCustomersView ? (
                      <label className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-md text-on-surface">
                          {t('customPricePerLitreLabel')}
                        </span>
                        <input
                          type="number"
                          required
                          min="1"
                          max="500"
                          step="0.5"
                          inputMode="decimal"
                          autoComplete="off"
                          value={addBulkPriceRupees}
                          onChange={(e) => setAddBulkPriceRupees(e.target.value)}
                          placeholder={t('customPricePlaceholder')}
                          className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        />
                        <span className="font-body text-label-sm text-on-surface-variant">
                          {t('shopPickupOnlyLabel')}
                        </span>
                      </label>
                    ) : (
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-md text-on-surface">
                        {t('deliveryScheduleLabel')}
                      </span>
                    <div className="grid grid-cols-4 gap-gutter-xs">
                      <button
                        type="button"
                        onClick={() => setAddSchedule(null)}
                        className={
                          addSchedule === null
                            ? 'min-h-[40px] px-2 rounded-md bg-accent-container text-on-accent-container border border-accent font-label text-label-sm'
                            : 'min-h-[40px] px-2 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-sm'
                        }
                      >
                        {t('scheduleUnassigned')}
                      </button>
                      {DELIVERY_SCHEDULES.map((sched) => {
                        const active = addSchedule === sched;
                        const label =
                          sched === 'morning'
                            ? t('morning')
                            : sched === 'evening'
                              ? t('evening')
                              : t('scheduleBoth');
                        return (
                          <button
                            key={sched}
                            type="button"
                            onClick={() => setAddSchedule(sched)}
                            className={
                              active
                                ? 'min-h-[40px] px-2 rounded-md bg-primary text-on-primary font-label text-label-sm'
                                : 'min-h-[40px] px-2 rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-sm'
                            }
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    </div>
                    )}
                  </div>
                )}

                {activeRole === 'grazing' && (
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-on-surface">
                      Daily wage (₹)
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      autoComplete="off"
                      value={addPay}
                      onChange={(e) => setAddPay(e.target.value)}
                      className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </label>
                )}

                {activeRole === 'buffalo' && (
                  <label className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-on-surface">
                      Monthly salary (₹)
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      autoComplete="off"
                      value={addPay}
                      onChange={(e) => setAddPay(e.target.value)}
                      className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </label>
                )}
              </form>
            </div>

            <footer className="flex items-center justify-end gap-gutter-sm pt-gutter-md border-t border-outline-variant">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="addPersonForm"
                disabled={addSaving}
                className="min-h-[48px] px-gutter-lg py-3 rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-60"
              >
                {addSaving ? 'Saving...' : `Save ${roleMeta.singular.toLowerCase()}`}
              </button>
            </footer>
          </aside>
        </div>
      )}

      {/* Person Details & Audit Drawer */}
      {detailPerson && (
        <div
          className="fixed inset-0 z-40 bg-on-surface/40 flex justify-end"
          onClick={() => setDetailPerson(null)}
        >
          <aside
            className="w-full max-w-md bg-surface-container-lowest min-h-screen p-gutter-lg shadow-xl flex flex-col justify-between gap-gutter-lg overflow-y-auto"
            aria-label={`Details for ${detailPerson.name}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-gutter-lg">
              <header className="flex items-start justify-between border-b border-outline-variant pb-gutter-md gap-gutter-sm">
                <div className="flex items-center gap-gutter-md min-w-0">
                  <span
                    className={`w-12 h-12 rounded-full font-headline text-title-lg flex items-center justify-center shrink-0 ${
                      detailPerson.isActive
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-muted text-on-muted'
                    }`}
                  >
                    {getInitials(detailPerson.name)}
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-headline text-headline-sm text-on-surface truncate">
                      {detailPerson.name}
                    </h2>
                    <p className="font-body text-body-md text-on-surface-variant tabular-nums">
                      {formatIndianPhone(detailPerson.phone)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailPerson(null)}
                  aria-label="Close details"
                  className="w-11 h-11 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container shrink-0"
                >
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    close
                  </span>
                </button>
              </header>

              <div className="flex flex-wrap items-center gap-gutter-sm">
                <span className="px-3 py-1 rounded-full bg-surface-container text-on-surface font-label text-label-sm">
                  Role: {getRoleMeta(detailPerson.role as ManageableRole).singular}
                </span>
                <span
                  className={
                    detailPerson.isActive
                      ? 'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
                      : 'px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm'
                  }
                >
                  {detailPerson.isActive ? 'Active' : 'Deactivated'}
                </span>
                {detailPerson.role === 'grazing' && detailPerson.dailyWagePaise != null && (
                  <span className="px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm tabular-nums">
                    Daily wage: {formatInr(detailPerson.dailyWagePaise)}
                  </span>
                )}
                {detailPerson.role === 'buffalo' && detailPerson.monthlySalaryPaise != null && (
                  <span className="px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm tabular-nums">
                    Salary: {formatInr(detailPerson.monthlySalaryPaise)}/mo
                  </span>
                )}
              </div>

              {!detailPerson.isActive && detailPerson.deactivationReason && (
                <div className="rounded-md bg-muted/50 border border-outline-variant p-gutter-md">
                  <p className="font-label text-label-sm text-on-surface-variant">
                    Deactivation reason
                  </p>
                  <p className="font-body text-body-md text-on-surface mt-1">
                    {detailPerson.deactivationReason}
                  </p>
                </div>
              )}

              {/* Audit metadata */}
              <section className="rounded-lg bg-surface-container-low border border-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
                <h3 className="font-label text-label-md text-on-surface">Account activity</h3>
                <div className="font-body text-body-md text-on-surface-variant flex flex-col gap-1">
                  <p>
                    Created: <span className="tabular-nums">{formatIstDateTime(detailPerson.createdAt)}</span>
                    {detailPerson.createdBy ? ` by ${detailPerson.createdBy.name}` : ' (Self-registered)'}
                  </p>
                  <p>
                    Last updated:{' '}
                    <span className="tabular-nums">{formatIstDateTime(detailPerson.updatedAt)}</span>
                    {detailPerson.updatedBy ? ` by ${detailPerson.updatedBy.name}` : ''}
                  </p>
                  {detailPerson.deactivatedAt && (
                    <p className="text-error">
                      Deactivated:{' '}
                      <span className="tabular-nums">
                        {formatIstDateTime(detailPerson.deactivatedAt)}
                      </span>
                      {detailPerson.deactivatedBy ? ` by ${detailPerson.deactivatedBy.name}` : ''}
                    </p>
                  )}
                </div>
              </section>

              <p className="font-body text-body-md text-on-surface-variant bg-surface-container rounded-md p-gutter-md">
                {detailPerson.role === 'customer'
                  ? 'Deactivating keeps history safe and can be reversed. Permanently deleting a customer removes their account, milk entries, bills, payments, and ledger from the database.'
                  : 'Staff accounts cannot be permanently deleted—deactivate them instead to preserve records.'}
              </p>
            </div>

            <footer className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-outline-variant">
              <div className="grid grid-cols-2 gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => {
                    const p = detailPerson;
                    setDetailPerson(null);
                    openEditModal(p);
                  }}
                  className="min-h-[48px] px-gutter-md rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-md"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = detailPerson;
                    setDetailPerson(null);
                    openResetModal(p);
                  }}
                  className="min-h-[48px] px-gutter-md rounded-md bg-surface-container text-on-surface border border-outline-variant font-label text-label-md"
                >
                  Reset password
                </button>
              </div>
              {detailPerson.isActive ? (
                <button
                  type="button"
                  disabled={currentAdmin?.id === detailPerson.id}
                  onClick={() => {
                    setDeactReason('');
                    setDeactError(null);
                    setDeactivateTarget(detailPerson);
                  }}
                  className="w-full min-h-[48px] px-gutter-md rounded-md bg-error-container text-on-error-container font-label text-label-lg disabled:opacity-40"
                >
                  {t('deactivateAccountBtn')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setReactivateTarget(detailPerson)}
                  className="w-full min-h-[48px] px-gutter-md rounded-md bg-primary text-on-primary font-label text-label-lg"
                >
                  {t('reactivateAccountBtn')}
                </button>
              )}
              {detailPerson.role === 'customer' && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteTarget(detailPerson);
                  }}
                  className="w-full min-h-[48px] px-gutter-md rounded-md border border-error text-error font-label text-label-md hover:bg-error-container/40"
                >
                  {t('deleteCustomerPermanently')}
                </button>
              )}
            </footer>
          </aside>
        </div>
      )}

      {/* Edit Person Modal */}
      {editPerson && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setEditPerson(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="editPersonTitle"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-xl flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="editPersonTitle" className="font-headline text-headline-sm text-on-surface">
              Edit {editPerson.name}
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Role ({getRoleMeta(editPerson.role as ManageableRole).singular}) cannot be changed
              after creation.
            </p>
            {editError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md">
                {editError}
              </div>
            )}
            <form onSubmit={(e) => void handleEditSubmit(e)} className="flex flex-col gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">Name</span>
                <input
                  type="text"
                  autoComplete="name"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-on-surface">Phone number</span>
                <div className="relative flex items-center">
                  <span className="absolute left-gutter-md font-label text-label-lg text-on-surface-variant">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full min-h-[48px] pl-14 pr-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface tabular-nums focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </div>
              </label>
              <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
                <button
                  type="button"
                  onClick={() => setEditPerson(null)}
                  className="min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg shadow-sm disabled:opacity-60"
                >
                  {editSaving ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivate Confirmation Modal */}
      {deactivateTarget && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setDeactivateTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deactTitle"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-xl flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="deactTitle" className="font-headline text-headline-sm text-on-surface">
              Deactivate {deactivateTarget.name}?
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Login stops immediately and all active sessions will be signed out. Their history stays
              safe and you can reactivate them anytime.
            </p>
            {deactError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md">
                {deactError}
              </div>
            )}
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">Reason (optional)</span>
              <input
                type="text"
                autoComplete="off"
                value={deactReason}
                onChange={(e) => setDeactReason(e.target.value)}
                placeholder="e.g. Moved away"
                className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setDeactivateTarget(null)}
                className="min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deactSaving}
                onClick={() => void handleDeactivateConfirm()}
                className="min-h-[48px] px-gutter-lg rounded-md bg-error text-on-error font-label text-label-lg disabled:opacity-60"
              >
                {deactSaving ? 'Deactivating...' : 'Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reactivate Confirmation Modal */}
      {reactivateTarget && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setReactivateTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-xl flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-headline text-headline-sm text-on-surface">
              Reactivate {reactivateTarget.name}?
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              This restores their login and keeps all previous history intact.
            </p>
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setReactivateTarget(null)}
                className="min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleReactivateConfirm()}
                className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg"
              >
                Reactivate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Customer Delete Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deleteCustomerTitle"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-xl flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="deleteCustomerTitle" className="font-headline text-headline-sm text-error">
              {t('deleteCustomerTitle')}
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              {t('deleteCustomerBody')}
            </p>
            {deleteError && (
              <div
                role="alert"
                className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md"
              >
                {deleteError}
              </div>
            )}
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteSaving}
                onClick={() => void handleDeleteCustomerConfirm()}
                className="min-h-[48px] px-gutter-lg rounded-md bg-error text-on-error font-label text-label-lg disabled:opacity-60"
              >
                {deleteSaving ? 'Deleting...' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setResetTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-xl flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-headline text-headline-sm text-on-surface">
              Reset password for {resetTarget.name}
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              All active sessions will be signed out immediately. The user will be asked to change
              this password on their next login.
            </p>
            {resetError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-sm font-body text-body-md">
                {resetError}
              </div>
            )}
            <form onSubmit={(e) => void handleResetSubmit(e)} className="flex flex-col gap-gutter-md">
              <input
                type="text"
                name="username"
                autoComplete="username"
                value={resetTarget.phone}
                readOnly
                tabIndex={-1}
                aria-hidden="true"
                className="sr-only"
              />
              <div className="flex items-center gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setResetMode('generate')}
                  className={
                    resetMode === 'generate'
                      ? 'flex-1 min-h-[44px] rounded-full bg-primary text-on-primary font-label text-label-md'
                      : 'flex-1 min-h-[44px] rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-md'
                  }
                >
                  Auto-generate
                </button>
                <button
                  type="button"
                  onClick={() => setResetMode('custom')}
                  className={
                    resetMode === 'custom'
                      ? 'flex-1 min-h-[44px] rounded-full bg-primary text-on-primary font-label text-label-md'
                      : 'flex-1 min-h-[44px] rounded-full bg-surface-container text-on-surface border border-outline-variant font-label text-label-md'
                  }
                >
                  Enter manually
                </button>
              </div>
              {resetMode === 'custom' && (
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-md text-on-surface">New password</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={resetCustomPw}
                    onChange={(e) => setResetCustomPw(e.target.value)}
                    placeholder={`Minimum ${PASSWORD_MIN_LENGTH} characters`}
                    className="w-full min-h-[48px] px-gutter-md py-3 rounded-md bg-surface-container-lowest border border-outline-variant text-body-lg text-on-surface focus:border-primary focus:outline-none"
                  />
                </label>
              )}
              <div className="flex items-center justify-end gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="min-h-[48px] px-gutter-lg rounded-md bg-surface-container-lowest text-on-surface border border-outline-variant font-label text-label-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resetSaving}
                  className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg disabled:opacity-60"
                >
                  {resetSaving ? 'Resetting...' : 'Reset password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-time Temporary Password Display */}
      {resetResult && (
        <div
          className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
          onClick={() => setResetResult(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-xl flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="font-headline text-headline-sm text-on-surface">
              Temporary password for {resetResult.person.name}
            </h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Copy and share this password now. It is shown only once.
            </p>
            <div className="flex items-center justify-between gap-gutter-sm p-gutter-md rounded-md bg-surface-container border border-outline-variant">
              <code className="font-label text-title-md text-on-surface select-all break-all">
                {resetResult.temporaryPassword}
              </code>
              <button
                type="button"
                onClick={() => void copyTemporaryPassword()}
                className="min-h-[40px] px-3 rounded-md bg-primary text-on-primary font-label text-label-sm shrink-0"
              >
                {copiedPw ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setResetResult(null)}
                className="min-h-[48px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-lg"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
