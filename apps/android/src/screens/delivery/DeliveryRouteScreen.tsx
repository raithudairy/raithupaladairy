import { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import NetInfo from '@react-native-community/netinfo';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  DELIVERY_ROUTE_FILTERS,
  MILK_QUICK_QUANTITIES_ML,
  formatBusinessDate,
  formatIndianPhone,
  formatLitres,
  getIstDate,
  getIstMonth,
  type DeliveryCustomerOverviewDTO,
  type DeliveryCustomersOverviewResponse,
  type DeliveryRouteFilter,
  type MilkSession,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import {
  Banner,
  Card,
  EmptyState,
  PrimaryButton,
  ScrollScreen,
  StatusChip,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import {
  dismissOfflineEntry,
  enqueueOfflineDelivery,
  makeClientRequestId,
  markExpiredItems,
  readOfflineQueue,
  syncOfflineQueue,
  type OfflineDeliveryItem,
} from '../../lib/offlineQueue';
import { borderRadius, colors, spacing, textStyle, touchTargetMin } from '../../theme/tokens';

function getDefaultRouteFilter(): 'morning' | 'evening' {
  const istHour = new Date(Date.now() + 330 * 60_000).getUTCHours();
  return istHour < 12 ? 'morning' : 'evening';
}

export default function DeliveryRouteScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const insets = useSafeAreaInsets();
  const month = getIstMonth();

  const [search, setSearch] = useState('');
  const [overview, setOverview] = useState<DeliveryCustomersOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [queue, setQueue] = useState<OfflineDeliveryItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);

  const [toast, setToast] = useState<{ tone: 'success' | 'warning' | 'error'; text: string } | null>(
    null,
  );

  // Add milk modal state
  const [selected, setSelected] = useState<DeliveryCustomerOverviewDTO | null>(null);
  const [session, setSession] = useState<MilkSession>(() => getDefaultRouteFilter());
  const [routeFilter, setRouteFilter] = useState<DeliveryRouteFilter>(() =>
    getDefaultRouteFilter(),
  );
  const [pendingOnly, setPendingOnly] = useState(false);
  const [quantityMl, setQuantityMl] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadOverview = useCallback(
    async (page = 1, append = false) => {
      if (append) setLoadingMore(true);
      try {
        const qs = new URLSearchParams({
          month,
          page: String(page),
          limit: '50',
          session: routeFilter,
        });
        if (search.trim()) qs.set('q', search.trim());
        const res = await apiFetch<DeliveryCustomersOverviewResponse>(
          `/delivery/customers-overview?${qs.toString()}`,
        );
        setOverview((prev) => {
          if (!append || !prev) return res;
          const seen = new Set(prev.customers.map((c) => c.id));
          const merged = [...prev.customers];
          for (const c of res.customers) {
            if (!seen.has(c.id)) {
              seen.add(c.id);
              merged.push(c);
            }
          }
          return { ...res, customers: merged };
        });
      } catch {
        // Keep last known customers when offline
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [month, routeFilter, search],
  );

  const loadQueue = useCallback(async () => {
    const items = markExpiredItems(await readOfflineQueue(), getIstDate());
    setQueue(items);
  }, []);

  const runSync = useCallback(async () => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const result = await syncOfflineQueue(getIstDate(), (payload) =>
        apiFetch('/delivery/milk-entries', {
          method: 'POST',
          retryOnWakeUp: false,
          body: JSON.stringify(payload),
        }),
      );
      setQueue(result.items);
      if (result.syncedCount > 0) {
        setToast({
          tone: 'success',
          text: `Synced ${result.syncedCount} queued entr${result.syncedCount === 1 ? 'y' : 'ies'}.`,
        });
        void loadOverview();
      } else if (result.duplicateCount > 0) {
        setToast({
          tone: 'warning',
          text: `${result.duplicateCount} queued entr${result.duplicateCount === 1 ? 'y was' : 'ies were'} already recorded on the server.`,
        });
        void loadOverview();
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [loadOverview]);

  useEffect(() => {
    void loadQueue();
    void loadOverview();
  }, [loadOverview, loadQueue]);

  // Listen to NetInfo connectivity changes and auto-retry offline queue when reconnected
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online) {
        void runSync();
      }
    });
    return () => unsubscribe();
  }, [runSync]);

  const handleOpenAdd = (customer: DeliveryCustomerOverviewDTO) => {
    setSelected(customer);
    if (routeFilter === 'morning' || routeFilter === 'evening') {
      setSession(routeFilter);
    } else if (customer.todayMorningMl && !customer.todayEveningMl) {
      setSession('evening');
    } else {
      setSession('morning');
    }
    setQuantityMl(0);
  };

  const handleSaveMilk = async () => {
    if (!selected) return;
    if (quantityMl <= 0) {
      setToast({ tone: 'error', text: t('buildQtyGtZero') });
      return;
    }
    const todayIst = getIstDate();
    const clientRequestId = makeClientRequestId();
    const payload = {
      customerId: selected.id,
      session,
      quantityMl,
      clientRequestId,
      queuedDateIst: todayIst,
    };

    setSaving(true);
    setToast(null);
    try {
      if (!isOnline) {
        const next = await enqueueOfflineDelivery({
          ...payload,
          customerName: selected.name,
        });
        setQueue(next);
        setSelected(null);
        setToast({ tone: 'warning', text: t('offlineSavedMsg') });
        return;
      }

      await apiFetch('/delivery/milk-entries', {
        method: 'POST',
        retryOnWakeUp: false,
        body: JSON.stringify(payload),
      });
      setToast({
        tone: 'success',
        text: `${t('savedLabel')}: ${formatLitres(quantityMl)} (${session === 'morning' ? t('morning') : t('evening')}) · ${selected.name}`,
      });
      setSelected(null);
      await loadOverview();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.statusCode === 409) {
          setToast({ tone: 'error', text: err.message || t('duplicateMilkMsg') });
          setSelected(null);
        } else {
          setToast({ tone: 'error', text: err.message });
        }
      } else {
        // Network dropped mid-request -> enqueue safely with same clientRequestId for idempotency
        const next = await enqueueOfflineDelivery({
          ...payload,
          customerName: selected.name,
        });
        setQueue(next);
        setSelected(null);
        setToast({ tone: 'warning', text: t('offlineSavedMsg') });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDismiss = async (clientRequestId: string) => {
    const next = await dismissOfflineEntry(clientRequestId);
    setQueue(next);
  };

  const pendingCount = queue.filter((i) => i.status === 'pending_sync' || i.status === 'failed').length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title={`${t('tabRoute')}`}
        userName={user?.name}
        showLanguageToggle
        showBell
      />
      <ScrollScreen
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void loadOverview();
              void runSync();
            }}
            colors={[colors.primary]}
          />
        }
      >
        {!isOnline ? (
          <Banner tone="warning" text={t('offlineHint')} icon="wifi-off" />
        ) : null}

        {toast ? (
          <Banner
            tone={toast.tone}
            text={toast.text}
            icon={
              toast.tone === 'success'
                ? 'check-circle'
                : toast.tone === 'warning'
                  ? 'cloud-upload'
                  : 'error-outline'
            }
          />
        ) : null}

        {/* Offline Queue Card (Pending sync / Failed / Expired with Dismiss) */}
        {queue.length > 0 ? (
          <Card style={styles.queueCard}>
            <View style={styles.rowBetween}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <MaterialIcons name="cloud-upload" size={20} color={colors['on-warning-container']} />
                <Text style={textStyle('title-md', lang, colors['on-warning-container'])}>
                  {t('offlineQueueTitle')} ({queue.length})
                </Text>
              </View>
              {pendingCount > 0 ? (
                <Pressable
                  onPress={() => void runSync()}
                  disabled={syncing || !isOnline}
                  style={styles.syncPill}
                >
                  <Text style={textStyle('label-sm', lang, colors['on-warning-container'])}>
                    {syncing ? t('commonLoading') : t('syncNow')}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {queue.map((item) => (
              <View key={item.clientRequestId} style={styles.queueItem}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {item.customerName} · {formatLitres(item.quantityMl)}
                  </Text>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    {formatBusinessDate(item.queuedDateIst)} ·{' '}
                    {item.session === 'morning' ? t('morning') : t('evening')}
                  </Text>
                  {item.errorMessage ? (
                    <Text style={textStyle('label-sm', lang, colors.error)}>
                      {item.errorMessage}
                    </Text>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <StatusChip
                    status={item.status === 'expired' || item.status === 'failed' ? 'Unpaid' : 'Partially paid'}
                    label={
                      item.status === 'expired'
                        ? t('expiredEntry')
                        : item.status === 'failed'
                          ? t('failedSync')
                          : t('pendingSync')
                    }
                  />
                  {item.status === 'expired' || item.status === 'failed' ? (
                    <Pressable onPress={() => void handleDismiss(item.clientRequestId)}>
                      <Text style={textStyle('label-sm', lang, colors.error)}>
                        {t('dismiss')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ))}
          </Card>
        ) : null}

        {/* Today's summary strip */}
        <Card variant="cream">
          <View style={styles.rowBetween}>
            <View>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {formatBusinessDate(overview?.todayIst ?? getIstDate())}
              </Text>
              <Text style={textStyle('headline-sm', lang, colors['on-success-container'])}>
                {formatLitres(overview?.todayTotalMl ?? 0)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <View style={styles.countBadge}>
                <Text style={textStyle('label-md', lang, colors.primary)}>
                  {overview?.sessionDeliveredCount ?? overview?.todayDeliveredCount ?? 0}{' '}
                  {t('todayDelivered')}
                </Text>
              </View>
              {overview?.sessionPendingCount !== undefined ? (
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {overview.sessionPendingCount} {t('pendingLabel')}
                </Text>
              ) : null}
            </View>
          </View>
        </Card>

        {/* Morning / Evening / Both / All route filter */}
        <View style={styles.filterRow}>
          {DELIVERY_ROUTE_FILTERS.map((rf) => {
            const active = routeFilter === rf;
            const count = overview?.sessionCounts?.[rf];
            const label =
              rf === 'morning'
                ? t('morning')
                : rf === 'evening'
                  ? t('evening')
                  : rf === 'both'
                    ? t('scheduleBoth')
                    : t('allFilter');
            return (
              <Pressable
                key={rf}
                onPress={() => {
                  setRouteFilter(rf);
                  if (rf === 'morning' || rf === 'evening') setSession(rf);
                }}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text
                  style={textStyle(
                    'label-sm',
                    lang,
                    active ? colors['on-primary'] : colors['on-surface'],
                  )}
                >
                  {label}
                  {typeof count === 'number' ? ` (${count})` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Customer search */}
        <View style={styles.searchWrap}>
          <MaterialIcons name="search" size={20} color={colors.outline} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t('searchCustomers')}
            placeholderTextColor={colors.outline}
            style={[styles.searchInput, textStyle('body-lg', lang, colors['on-surface'])]}
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch('')}>
              <MaterialIcons name="close" size={20} color={colors['on-surface-variant']} />
            </Pressable>
          ) : null}
        </View>

        {/* Customers list */}
        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('commonLoading')}
            </Text>
          </Card>
        ) : (overview?.customers.length ?? 0) === 0 ? (
          <Card>
            <EmptyState
              icon="people-outline"
              title={
                routeFilter !== 'all' && !search.trim()
                  ? t('noCustomersInSession')
                  : t('noCustomersFound')
              }
            />
            {routeFilter !== 'all' ? (
              <View style={{ marginTop: spacing['gutter-sm'], alignItems: 'center' }}>
                <PrimaryButton
                  label={t('viewAllCustomersBtn')}
                  variant="outline"
                  onPress={() => setRouteFilter('all')}
                />
              </View>
            ) : null}
          </Card>
        ) : (
          <>
            {(() => {
              const allCusts = overview!.customers;
              const isDone = (c: DeliveryCustomerOverviewDTO) =>
                session === 'morning'
                  ? c.todayMorningMl !== null && c.todayMorningMl > 0
                  : c.todayEveningMl !== null && c.todayEveningMl > 0;
              const doneCount = allCusts.filter(isDone).length;
              const pendCount = allCusts.length - doneCount;
              const pct = allCusts.length > 0 ? Math.round((doneCount / allCusts.length) * 100) : 0;
              return (
                <Card style={{ gap: 8 }}>
                  <View style={styles.rowBetween}>
                    <Text style={textStyle('label-md', lang, colors['on-success-container'])}>
                      ✓ {doneCount} done · {pendCount} pending ({pct}%)
                    </Text>
                    <Pressable
                      onPress={() => setPendingOnly((v) => !v)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: pendingOnly ? colors['on-warning-container'] : colors['outline-variant'],
                        backgroundColor: pendingOnly ? colors['warning-container'] : colors['surface-container-low'],
                      }}
                    >
                      <Text
                        style={textStyle(
                          'label-sm',
                          lang,
                          pendingOnly ? colors['on-warning-container'] : colors['on-surface-variant'],
                        )}
                      >
                        {pendingOnly ? 'Pending Only ✓' : 'Pending Only'}
                      </Text>
                    </Pressable>
                  </View>
                  <View style={{ height: 8, borderRadius: 999, backgroundColor: colors['surface-container'], overflow: 'hidden' }}>
                    <View style={{ height: '100%', width: `${pct}%`, backgroundColor: colors.primary, borderRadius: 999 }} />
                  </View>
                </Card>
              );
            })()}
            {(pendingOnly
              ? overview!.customers.filter((c) =>
                  session === 'morning'
                    ? !(c.todayMorningMl !== null && c.todayMorningMl > 0)
                    : !(c.todayEveningMl !== null && c.todayEveningMl > 0),
                )
              : overview!.customers
            ).map((customer, index, list) => {
            const hasM = customer.todayMorningMl !== null && customer.todayMorningMl > 0;
            const hasE = customer.todayEveningMl !== null && customer.todayEveningMl > 0;
            const isActiveDone = session === 'morning' ? hasM : hasE;
            const groupKey = customer.deliverySchedule ?? 'unassigned';
            const prevGroupKey =
              index > 0
                ? (list[index - 1]!.deliverySchedule ?? 'unassigned')
                : null;
            const schedLabel =
              groupKey === 'morning'
                ? t('morning')
                : groupKey === 'evening'
                  ? t('evening')
                  : groupKey === 'both'
                    ? t('scheduleBoth')
                    : t('scheduleUnassigned');
            const distinctGroups = new Set(
              overview!.customers.map((c) => c.deliverySchedule ?? 'unassigned'),
            ).size;
            const showGroupHeader =
              (distinctGroups > 1 || routeFilter === 'all') && groupKey !== prevGroupKey;
            return (
              <View key={customer.id} style={{ gap: spacing['gutter-xs'] }}>
                {showGroupHeader ? (
                  <Text
                    style={[
                      textStyle('label-sm', lang, colors['on-surface-variant']),
                      { marginTop: index > 0 ? spacing['gutter-xs'] : 0, paddingHorizontal: 4 },
                    ]}
                  >
                    {schedLabel.toUpperCase()}
                  </Text>
                ) : null}
                <Card style={{ borderLeftWidth: 4, borderLeftColor: isActiveDone ? colors.primary : colors.warning }}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        {customer.customerCode ? (
                          <View
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: borderRadius.sm,
                              backgroundColor: colors['secondary-container'],
                            }}
                          >
                            <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>
                              {customer.customerCode}
                            </Text>
                          </View>
                        ) : null}
                        <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                          {customer.name}
                        </Text>
                      </View>
                      <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                        {formatIndianPhone(customer.phone)} · {schedLabel}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Pressable
                        onPress={() => void Linking.openURL(`tel:${customer.phone.replace(/\s+/g, '')}`)}
                        accessibilityLabel={`Call ${customer.name}`}
                        style={{
                          width: 42,
                          height: 42,
                          borderRadius: 21,
                          backgroundColor: colors['success-container'],
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <MaterialIcons name="call" size={20} color={colors['on-success-container']} />
                      </Pressable>
                      <PrimaryButton
                        label={t('recordMilk')}
                        icon="add"
                        onPress={() => handleOpenAdd(customer)}
                        style={{ minHeight: 44, paddingHorizontal: 14 }}
                      />
                    </View>
                  </View>

                  <View style={styles.sessionChips}>
                    <View
                      style={[
                        styles.sessionPill,
                        {
                          backgroundColor: hasM
                            ? colors['success-container']
                            : colors['surface-container'],
                        },
                      ]}
                    >
                      <MaterialIcons
                        name="wb-sunny"
                        size={16}
                        color={hasM ? colors['on-success-container'] : colors['on-surface-variant']}
                      />
                      <Text
                        style={textStyle(
                          'label-sm',
                          lang,
                          hasM ? colors['on-success-container'] : colors['on-surface-variant'],
                        )}
                      >
                        {t('morning')}: {hasM ? formatLitres(customer.todayMorningMl!) : '—'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.sessionPill,
                        {
                          backgroundColor: hasE
                            ? colors['success-container']
                            : colors['surface-container'],
                        },
                      ]}
                    >
                      <MaterialIcons
                        name="dark-mode"
                        size={16}
                        color={hasE ? colors['on-success-container'] : colors['on-surface-variant']}
                      />
                      <Text
                        style={textStyle(
                          'label-sm',
                          lang,
                          hasE ? colors['on-success-container'] : colors['on-surface-variant'],
                        )}
                      >
                        {t('evening')}: {hasE ? formatLitres(customer.todayEveningMl!) : '—'}
                      </Text>
                    </View>
                  </View>
                </Card>
              </View>
            );
            })}
            {overview && overview.customers.length < overview.total ? (
              <PrimaryButton
                label={`${t('loadMoreBtn')} (${overview.customers.length} / ${overview.total})`}
                variant="outline"
                loading={loadingMore}
                onPress={() => void loadOverview(overview.page + 1, true)}
              />
            ) : null}
          </>
        )}
      </ScrollScreen>

      {/* Add Today's Milk Modal */}
      <Modal
        visible={Boolean(selected)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <View style={styles.backdrop}>
            <View
              style={[
                styles.sheet,
                { paddingBottom: Math.max(insets.bottom, 24) + spacing['gutter-md'] },
              ]}
            >
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                  {t('recordMilk')}
                </Text>
                <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                  {selected?.name} · {formatBusinessDate(getIstDate())}
                </Text>
              </View>
              <Pressable onPress={() => setSelected(null)} style={styles.closeBtn}>
                <MaterialIcons name="close" size={22} color={colors['on-surface']} />
              </Pressable>
            </View>

            <View style={styles.sessionToggle}>
              {(['morning', 'evening'] as MilkSession[]).map((s) => (
                <Pressable
                  key={s}
                  onPress={() => setSession(s)}
                  style={[styles.toggleOption, session === s && styles.toggleActive]}
                >
                  <MaterialIcons
                    name={s === 'morning' ? 'wb-sunny' : 'dark-mode'}
                    size={18}
                    color={session === s ? colors['on-primary'] : colors['on-surface']}
                  />
                  <Text
                    style={textStyle(
                      'label-md',
                      lang,
                      session === s ? colors['on-primary'] : colors['on-surface'],
                    )}
                  >
                    {s === 'morning' ? t('morning') : t('evening')}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.qtyBox}>
              <View style={styles.qtyHeader}>
                <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
                  {formatLitres(quantityMl)}
                </Text>
                <Pressable
                  onPress={() => setQuantityMl(0)}
                  style={styles.resetBtn}
                  accessibilityLabel={t('resetBtn')}
                >
                  <Text style={textStyle('label-sm', lang, colors['on-surface'])}>
                    {t('resetBtn')}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.qtyGrid}>
                {MILK_QUICK_QUANTITIES_ML.map((ml) => (
                  <Pressable
                    key={ml}
                    onPress={() => setQuantityMl((prev) => prev + ml)}
                    style={styles.qtyBtn}
                  >
                    <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                      + {formatLitres(ml)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.modalActions}>
              <PrimaryButton
                label={t('commonCancel')}
                variant="outline"
                onPress={() => setSelected(null)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={`${t('commonSave')} ${formatLitres(quantityMl)}`}
                onPress={() => void handleSaveMilk()}
                disabled={quantityMl <= 0}
                loading={saving}
                style={{ flex: 1 }}
              />
            </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  queueCard: {
    backgroundColor: colors['warning-container'],
    borderColor: colors.warning,
  },
  syncPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors['on-warning-container'],
  },
  queueItem: {
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.md,
    padding: spacing['gutter-sm'] + 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  countBadge: {
    backgroundColor: colors['surface-container-lowest'],
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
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
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing['gutter-xs'],
  },
  filterChip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  searchInput: {
    flex: 1,
    minHeight: touchTargetMin - 2,
  },
  sessionChips: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
  sessionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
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
    paddingHorizontal: spacing['gutter-lg'],
    paddingTop: spacing['gutter-lg'],
    gap: spacing['gutter-md'],
    maxHeight: '86%',
  },
  closeBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionToggle: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
    backgroundColor: colors['surface-container'],
    padding: 4,
    borderRadius: borderRadius.md,
  },
  toggleOption: {
    flex: 1,
    minHeight: 44,
    borderRadius: borderRadius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  toggleActive: {
    backgroundColor: colors.primary,
  },
  qtyBox: {
    gap: spacing['gutter-sm'],
  },
  qtyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing['gutter-md'],
    paddingVertical: spacing['gutter-sm'],
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
  },
  resetBtn: {
    minHeight: 36,
    paddingHorizontal: spacing['gutter-md'],
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing['gutter-sm'],
  },
  qtyBtn: {
    minWidth: '30%',
    flexGrow: 1,
    minHeight: touchTargetMin,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
    paddingTop: spacing['gutter-xs'],
  },
});
