import { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  DELIVERY_SCHEDULES,
  adminCreatePersonSchema,
  formatIndianPhone,
  formatInr,
  getIstMonth,
  type AdminPeopleListResponse,
  type DeliverySchedule,
  type ManageableRole,
  type PersonSummary,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import KeyboardModalContainer from '../../components/KeyboardModalContainer';
import AdminProductsSection from '../../components/admin/AdminProductsSection';
import AdminShopSalesSection from '../../components/admin/AdminShopSalesSection';
import BulkCustomersOverviewCard from '../../components/admin/BulkCustomersOverviewCard';
import FarmerSupplyOverviewCard from '../../components/admin/FarmerSupplyOverviewCard';
import {
  Banner,
  Card,
  EmptyState,
  PrimaryButton,
  ScrollScreen,
  StatusChip,
  TextField,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { formatRupeeInputToPaise } from '../../lib/calendar';
import { borderRadius, colors, spacing, textStyle, touchTargetMin } from '../../theme/tokens';
import type { AdminStackParamList } from '../../navigation/AdminNavigator';

const FARM_ROLE_TABS: Array<{ role: ManageableRole; labelKey: 'peopleRoleCustomers' | 'peopleRoleDelivery' | 'peopleRoleGrazing' | 'peopleRoleBuffalo' }> = [
  { role: 'customer', labelKey: 'peopleRoleCustomers' },
  { role: 'delivery', labelKey: 'peopleRoleDelivery' },
  { role: 'grazing', labelKey: 'peopleRoleGrazing' },
  { role: 'buffalo', labelKey: 'peopleRoleBuffalo' },
];

const ROLE_TABS: Array<{ role: ManageableRole; labelKey: 'peopleRoleCustomers' | 'peopleRoleDelivery' | 'peopleRoleGrazing' | 'peopleRoleFarmers' | 'peopleRoleBuffalo' }> = [
  ...FARM_ROLE_TABS,
  { role: 'farmer', labelKey: 'peopleRoleFarmers' },
];

type PeopleSection = 'farm' | 'shop';
type ShopSubTab = 'sales' | 'products' | 'bulk' | 'farmers';

type StatusFilter = 'active' | 'deactivated' | 'all';

export default function AdminPeopleScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<AdminStackParamList>>();

  const [section, setSection] = useState<PeopleSection>('farm');
  const [shopTab, setShopTab] = useState<ShopSubTab>('sales');
  const [role, setRole] = useState<ManageableRole>('customer');
  const [month] = useState(getIstMonth());
  const [status, setStatus] = useState<StatusFilter>('active');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<AdminPeopleListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overviewRefreshKey, setOverviewRefreshKey] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Add person modal
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newCompRupees, setNewCompRupees] = useState('');
  const [newSchedule, setNewSchedule] = useState<DeliverySchedule | null>(null);
  const [newCustomerCode, setNewCustomerCode] = useState('');
  const [newBulkPriceRupees, setNewBulkPriceRupees] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const isBulkView = section === 'shop' && shopTab === 'bulk';

  const load = useCallback(
    async (page = 1, append = false) => {
      setError(null);
      if (append) setLoadingMore(true);
      try {
        const qs = new URLSearchParams({
          role,
          status,
          page: String(page),
          limit: '50',
        });
        if (role === 'customer') {
          qs.set('customerType', isBulkView ? 'bulk' : 'regular');
        }
        if (search.trim()) qs.set('q', search.trim());
        const res = await apiFetch<AdminPeopleListResponse>(`/admin/people?${qs.toString()}`);
        setData((prev) => {
          if (!append || !prev) return res;
          const seen = new Set(prev.items.map((item) => item.id));
          const merged = [...prev.items];
          for (const item of res.items) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return { ...res, items: merged };
        });
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not load people list.');
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [role, isBulkView, status, search],
  );

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const handleOpenAdd = () => {
    setNewName('');
    setNewPhone('');
    setNewPassword('');
    setNewCompRupees('');
    setNewSchedule(null);
    setNewCustomerCode('');
    setNewBulkPriceRupees('');
    setAddError(null);
    setAddOpen(true);
  };

  const handleCreate = async () => {
    setAddError(null);
    const payload: Record<string, unknown> = {
      role,
      name: newName,
      phone: newPhone,
      password: newPassword,
    };

    if (role === 'customer') {
      payload.customerCode = newCustomerCode.trim() ? newCustomerCode.trim().toUpperCase() : null;
      if (isBulkView) {
        const paise = formatRupeeInputToPaise(newBulkPriceRupees);
        if (paise === null || paise < 100 || paise > 50000) {
          setAddError('Enter a valid custom price per litre (₹1 to ₹500).');
          return;
        }
        payload.customerType = 'bulk';
        payload.customPricePaisePerLitre = paise;
        payload.deliverySchedule = null;
      } else {
        payload.customerType = 'regular';
        payload.deliverySchedule = newSchedule;
      }
    } else if (role === 'grazing') {
      const paise = formatRupeeInputToPaise(newCompRupees);
      if (paise === null) {
        setAddError('Enter a valid daily wage in rupees.');
        return;
      }
      payload.dailyWagePaise = paise;
    } else if (role === 'buffalo') {
      const paise = formatRupeeInputToPaise(newCompRupees);
      if (paise === null) {
        setAddError('Enter a valid monthly salary in rupees.');
        return;
      }
      payload.monthlySalaryPaise = paise;
    }

    const parsed = adminCreatePersonSchema.safeParse(payload);
    if (!parsed.success) {
      setAddError(parsed.error.issues[0]?.message ?? 'Please check the entered details.');
      return;
    }

    setAddBusy(true);
    try {
      await apiFetch('/admin/people', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setAddOpen(false);
      showToast(`${activeTabLabel} added successfully.`);
      await load();
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : 'Could not add person.');
    } finally {
      setAddBusy(false);
    }
  };

  const handleTapPerson = (person: PersonSummary) => {
    switch (person.role) {
      case 'customer':
        navigation.navigate('AdminCustomerDetail', {
          customerId: person.id,
          initialName: person.name,
        });
        return;
      case 'farmer':
        navigation.navigate('AdminFarmerDetail', {
          farmerId: person.id,
          initialName: person.name,
        });
        return;
      case 'delivery':
        navigation.navigate('AdminDeliveryDetail', {
          workerId: person.id,
          initialName: person.name,
        });
        return;
      case 'buffalo':
        navigation.navigate('AdminBuffaloWorkerDetail', {
          workerId: person.id,
          initialName: person.name,
        });
        return;
      case 'grazing':
        navigation.navigate('AdminGrazingDeferredNotice', {
          name: person.name,
        });
        return;
    }
  };

  const activeTabLabel = isBulkView
    ? t('shopTabBulkCustomers')
    : t(ROLE_TABS.find((tab) => tab.role === role)?.labelKey ?? 'peopleRoleCustomers');
  const showPeopleList = section === 'farm' || shopTab === 'bulk' || shopTab === 'farmers';

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title={t('tabPeople')}
        userName={user?.name}
        showBell
        rightSlot={
          showPeopleList ? (
            <Pressable onPress={handleOpenAdd} style={styles.addHeaderBtn} accessibilityLabel={t('addPersonTitle')}>
              <MaterialIcons name="person-add" size={20} color={colors['on-primary']} />
            </Pressable>
          ) : undefined
        }
      />

      <ScrollScreen
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              setOverviewRefreshKey((k) => k + 1);
              void load();
            }}
            colors={[colors.primary]}
          />
        }
      >
        {/* Top-level Section Tabs: Farm vs Shop */}
        <View style={styles.sectionTabs}>
          <Pressable
            onPress={() => {
              setSection('farm');
              if (role === 'farmer') setRole('customer');
            }}
            style={[styles.sectionTab, section === 'farm' && styles.sectionTabActive]}
          >
            <MaterialIcons
              name="agriculture"
              size={18}
              color={section === 'farm' ? colors['on-primary'] : colors['on-surface']}
            />
            <Text
              style={textStyle(
                'label-lg',
                lang,
                section === 'farm' ? colors['on-primary'] : colors['on-surface'],
              )}
            >
              {t('peopleSectionFarm')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setSection('shop');
              if (shopTab === 'bulk') setRole('customer');
              else setRole('farmer');
            }}
            style={[styles.sectionTab, section === 'shop' && styles.sectionTabActive]}
          >
            <MaterialIcons
              name="storefront"
              size={18}
              color={section === 'shop' ? colors['on-primary'] : colors['on-surface']}
            />
            <Text
              style={textStyle(
                'label-lg',
                lang,
                section === 'shop' ? colors['on-primary'] : colors['on-surface'],
              )}
            >
              {t('peopleSectionShop')}
            </Text>
          </Pressable>
        </View>

        {section === 'farm' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.roleChips}>
            {FARM_ROLE_TABS.map((tab) => {
              const active = role === tab.role;
              const count = data?.counts?.[tab.role];
              return (
                <Pressable
                  key={tab.role}
                  onPress={() => setRole(tab.role)}
                  style={[styles.roleChip, active && styles.roleChipActive]}
                >
                  <Text
                    style={textStyle(
                      'label-md',
                      lang,
                      active ? colors['on-primary'] : colors['on-surface'],
                    )}
                  >
                    {t(tab.labelKey)}
                    {typeof count === 'number' ? ` (${count})` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.roleChips}>
            <Pressable
              onPress={() => setShopTab('sales')}
              style={[styles.roleChip, shopTab === 'sales' && styles.roleChipActive]}
            >
              <Text
                style={textStyle(
                  'label-md',
                  lang,
                  shopTab === 'sales' ? colors['on-primary'] : colors['on-surface'],
                )}
              >
                {t('shopTabSales')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setShopTab('products')}
              style={[styles.roleChip, shopTab === 'products' && styles.roleChipActive]}
            >
              <Text
                style={textStyle(
                  'label-md',
                  lang,
                  shopTab === 'products' ? colors['on-primary'] : colors['on-surface'],
                )}
              >
                {t('shopTabProducts')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setShopTab('bulk');
                setRole('customer');
              }}
              style={[styles.roleChip, shopTab === 'bulk' && styles.roleChipActive]}
            >
              <Text
                style={textStyle(
                  'label-md',
                  lang,
                  shopTab === 'bulk' ? colors['on-primary'] : colors['on-surface'],
                )}
              >
                {t('shopTabBulkCustomers')}
                {typeof data?.bulkCustomerCount === 'number' ? ` (${data.bulkCustomerCount})` : ''}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setShopTab('farmers');
                setRole('farmer');
              }}
              style={[styles.roleChip, shopTab === 'farmers' && styles.roleChipActive]}
            >
              <Text
                style={textStyle(
                  'label-md',
                  lang,
                  shopTab === 'farmers' ? colors['on-primary'] : colors['on-surface'],
                )}
              >
                {t('peopleRoleFarmers')}
                {typeof data?.counts?.farmer === 'number' ? ` (${data.counts.farmer})` : ''}
              </Text>
            </Pressable>
          </ScrollView>
        )}

        {section === 'shop' && shopTab === 'sales' ? (
          <AdminShopSalesSection month={month} refreshKey={overviewRefreshKey} />
        ) : section === 'shop' && shopTab === 'products' ? (
          <AdminProductsSection month={month} refreshKey={overviewRefreshKey} />
        ) : (
          <>
        {/* Status filter */}
        <View style={styles.statusRow}>
          {(['active', 'deactivated', 'all'] as StatusFilter[]).map((s) => {
            const active = status === s;
            return (
              <Pressable
                key={s}
                onPress={() => setStatus(s)}
                style={[styles.statusTab, active && styles.statusTabActive]}
              >
                <Text
                  style={textStyle(
                    'label-sm',
                    lang,
                    active ? colors.primary : colors['on-surface-variant'],
                  )}
                >
                  {s === 'active' ? t('activeBadge') : s === 'deactivated' ? t('deactivatedBadge') : t('allFilter')}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Search */}
        <View style={styles.searchWrap}>
          <MaterialIcons name="search" size={20} color={colors.outline} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t('searchNameOrPhone')}
            placeholderTextColor={colors.outline}
            style={[styles.searchInput, textStyle('body-lg', lang, colors['on-surface'])]}
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch('')}>
              <MaterialIcons name="close" size={20} color={colors['on-surface-variant']} />
            </Pressable>
          ) : null}
        </View>

        {error ? <Banner tone="error" text={error} /> : null}

        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('commonLoading')}
            </Text>
          </Card>
        ) : (data?.items.length ?? 0) === 0 ? (
          <Card>
            <EmptyState icon="groups" title={t('noPeopleFound')} />
          </Card>
        ) : (
          <>
            {data!.items.map((person) => (
            <Pressable key={person.id} onPress={() => handleTapPerson(person)}>
              <Card>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {person.role === 'customer' && person.customerCode ? (
                        <View
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 2,
                            borderRadius: borderRadius.sm,
                            backgroundColor: colors['secondary-container'],
                          }}
                        >
                          <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>
                            {person.customerCode}
                          </Text>
                        </View>
                      ) : null}
                      <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                        {person.name}
                      </Text>
                    </View>
                    <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                      {formatIndianPhone(person.phone)}
                      {person.role === 'grazing' && person.dailyWagePaise != null
                        ? ` · ${formatInr(person.dailyWagePaise)}/day`
                        : ''}
                      {person.role === 'buffalo' && person.monthlySalaryPaise != null
                        ? ` · ${formatInr(person.monthlySalaryPaise)}/mo`
                        : ''}
                      {person.role === 'customer'
                        ? person.customerType === 'bulk'
                          ? ` · ${t('shopPickupOnlyLabel')} · ${
                              person.customPricePaisePerLitre != null
                                ? `${formatInr(person.customPricePaisePerLitre)}/L`
                                : '—'
                            }`
                          : ` · ${
                              person.deliverySchedule === 'morning'
                                ? t('morning')
                                : person.deliverySchedule === 'evening'
                                  ? t('evening')
                                  : person.deliverySchedule === 'both'
                                    ? t('scheduleBoth')
                                    : t('scheduleUnassigned')
                            }`
                        : ''}
                    </Text>
                  </View>
                  <View style={styles.rightMeta}>
                    <StatusChip status={person.isActive ? 'Active' : 'Deactivated'} label={person.isActive ? t('activeBadge') : t('deactivatedBadge')} />
                    <MaterialIcons
                      name="chevron-right"
                      size={20}
                      color={colors['on-surface-variant']}
                    />
                  </View>
                </View>
              </Card>
            </Pressable>
            ))}
            {data && data.items.length < data.total ? (
              <PrimaryButton
                label={`${t('loadMoreBtn')} (${data.items.length} / ${data.total})`}
                variant="outline"
                loading={loadingMore}
                onPress={() => void load(data.page + 1, true)}
              />
            ) : null}
          </>
        )}
            {/* Farmer supply overview (below farmers list on Shop → Farmers tab) */}
            {role === 'farmer' ? (
              <FarmerSupplyOverviewCard refreshKey={overviewRefreshKey} />
            ) : null}

            {/* Bulk customers overview (below bulk list on Shop → Bulk Customers tab) */}
            {isBulkView ? (
              <BulkCustomersOverviewCard month={month} refreshKey={overviewRefreshKey} />
            ) : null}
          </>
        )}
      </ScrollScreen>

      {/* Add Person Modal */}
      <Modal
        visible={addOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAddOpen(false)}
      >
        <KeyboardModalContainer>
          <View style={styles.rowBetween}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {t('addPersonTitle')} · {activeTabLabel}
            </Text>
            <Pressable onPress={() => setAddOpen(false)} style={styles.closeBtn}>
              <MaterialIcons name="close" size={22} color={colors['on-surface']} />
            </Pressable>
          </View>

          {addError ? <Banner tone="error" text={addError} /> : null}

          <TextField label={t('nameLabel')} value={newName} onChangeText={setNewName} placeholder={t('namePlaceholder')} />
          <TextField
            label={t('phoneLabel')}
            value={newPhone}
            onChangeText={setNewPhone}
            placeholder="98480 12345"
            keyboardType="phone-pad"
            prefix="+91"
          />
          <TextField
            label={t('passwordLabel')}
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder={t('minCharsHint')}
            secureTextEntry
            autoCapitalize="none"
          />

          {role === 'customer' ? (
            <View style={{ gap: 10 }}>
              <TextField
                label={t('customerIdLabel')}
                value={newCustomerCode}
                onChangeText={(v) => setNewCustomerCode(v.toUpperCase())}
                placeholder={t('customerIdPlaceholder')}
                autoCapitalize="characters"
                maxLength={20}
              />
              {isBulkView ? (
                <>
                  <TextField
                    label={t('customPricePerLitreLabel')}
                    value={newBulkPriceRupees}
                    onChangeText={setNewBulkPriceRupees}
                    placeholder={t('customPricePlaceholder')}
                    keyboardType="decimal-pad"
                  />
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    {t('shopPickupOnlyLabel')}
                  </Text>
                </>
              ) : (
                <>
              <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                {t('deliveryScheduleLabel')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <Pressable
                  onPress={() => setNewSchedule(null)}
                  style={[
                    styles.statusTab,
                    newSchedule === null && styles.statusTabActive,
                  ]}
                >
                  <Text
                    style={textStyle(
                      'label-sm',
                      lang,
                      newSchedule === null ? colors.primary : colors['on-surface-variant'],
                    )}
                  >
                    {t('scheduleUnassigned')}
                  </Text>
                </Pressable>
                {DELIVERY_SCHEDULES.map((sched) => {
                  const active = newSchedule === sched;
                  const label =
                    sched === 'morning'
                      ? t('morning')
                      : sched === 'evening'
                        ? t('evening')
                        : t('scheduleBoth');
                  return (
                    <Pressable
                      key={sched}
                      onPress={() => setNewSchedule(sched)}
                      style={[
                        styles.statusTab,
                        active && { backgroundColor: colors.primary, borderColor: colors.primary },
                      ]}
                    >
                      <Text
                        style={textStyle(
                          'label-sm',
                          lang,
                          active ? colors['on-primary'] : colors['on-surface-variant'],
                        )}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
                </>
              )}
            </View>
          ) : null}

          {role === 'grazing' ? (
            <TextField
              label={t('dailyWageRupees')}
              value={newCompRupees}
              onChangeText={setNewCompRupees}
              placeholder="e.g. 500"
              keyboardType="decimal-pad"
            />
          ) : null}

          {role === 'buffalo' ? (
            <TextField
              label={t('monthlySalaryRupees')}
              value={newCompRupees}
              onChangeText={setNewCompRupees}
              placeholder="e.g. 12000"
              keyboardType="decimal-pad"
            />
          ) : null}

          <View style={styles.modalActions}>
            <PrimaryButton
              label={t('commonCancel')}
              variant="outline"
              onPress={() => setAddOpen(false)}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              label={t('createBtn')}
              onPress={() => void handleCreate()}
              loading={addBusy}
              style={{ flex: 1 }}
            />
          </View>
        </KeyboardModalContainer>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  addHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleChips: {
    gap: spacing['gutter-xs'],
    paddingVertical: 2,
  },
  roleChipsRow: {
    flexDirection: 'row',
    gap: spacing['gutter-xs'],
  },
  sectionTabs: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
  sectionTab: {
    flex: 1,
    minHeight: touchTargetMin,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sectionTabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  roleChip: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    justifyContent: 'center',
  },
  roleChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  statusRow: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
  statusTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
  },
  statusTabActive: {
    borderColor: colors.primary,
    backgroundColor: colors['success-container'],
  },
  searchWrap: {
    minHeight: touchTargetMin,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing['gutter-md'],
    gap: spacing['gutter-sm'],
  },
  searchInput: {
    flex: 1,
    minHeight: touchTargetMin - 2,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  rightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(47, 79, 47, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors['surface-container-lowest'],
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-md'],
  },
  closeBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
});
