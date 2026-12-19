import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type BillDTO,
  type CustomerMilkEntriesResponse,
  type CustomerPaymentsResponse,
  type DeliveryCustomerOverviewDTO,
  type DeliveryCustomersOverviewResponse,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import {
  Banner,
  Card,
  EmptyState,
  MonthSelector,
  ScrollScreen,
  StatusChip,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import {
  borderRadius,
  colors,
  spacing,
  textStyle,
  touchTargetMin,
  type StatusKey,
} from '../../theme/tokens';

function mapStatus(status: BillDTO['paymentStatus'] | null): StatusKey {
  if (status === 'paid') return 'Paid';
  if (status === 'partially_paid') return 'Partially paid';
  if (status === 'unpaid') return 'Unpaid';
  return 'Deactivated';
}

export default function DeliveryBillsScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [search, setSearch] = useState('');
  const [overview, setOverview] = useState<DeliveryCustomersOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Read-only detail modal
  const [detailCustomer, setDetailCustomer] = useState<DeliveryCustomerOverviewDTO | null>(null);
  const [detailMonth, setDetailMonth] = useState(getIstMonth());
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailBill, setDetailBill] = useState<BillDTO | null>(null);
  const [detailMilk, setDetailMilk] = useState<CustomerMilkEntriesResponse | null>(null);
  const [detailPayments, setDetailPayments] = useState<CustomerPaymentsResponse | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ month, page: '1', limit: '50' });
      if (search.trim()) qs.set('q', search.trim());
      const res = await apiFetch<DeliveryCustomersOverviewResponse>(
        `/delivery/customers-overview?${qs.toString()}`,
      );
      setOverview(res);
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [month, search]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const loadDetail = useCallback(async (customerId: string, targetMonth: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const [b, m, p] = await Promise.all([
        apiFetch<{ bill: BillDTO | null }>(
          `/customers/${customerId}/bills?month=${encodeURIComponent(targetMonth)}`,
        ),
        apiFetch<CustomerMilkEntriesResponse>(
          `/customers/${customerId}/milk-entries?month=${encodeURIComponent(targetMonth)}`,
        ),
        apiFetch<CustomerPaymentsResponse>(
          `/customers/${customerId}/payments?month=${encodeURIComponent(targetMonth)}`,
        ),
      ]);
      setDetailBill(b.bill);
      setDetailMilk(m);
      setDetailPayments(p);
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : t('offlineHint'));
    } finally {
      setDetailLoading(false);
    }
  }, [t]);

  const openDetail = (customer: DeliveryCustomerOverviewDTO) => {
    setDetailCustomer(customer);
    setDetailMonth(month);
    void loadDetail(customer.id, month);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader title={t('tabBills')} userName={user?.name} showBell />
      <ScrollScreen
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            colors={[colors.primary]}
          />
        }
      >
        <View style={styles.topRow}>
          <MonthSelector month={month} onChange={setMonth} />
          <StatusChip status="Deactivated" label={t('viewOnly')} />
        </View>

        <Banner tone="info" text={t('readOnlyBillsNote')} icon="visibility" />

        <View style={styles.searchWrap}>
          <MaterialIcons name="search" size={20} color={colors.outline} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t('searchCustomers')}
            placeholderTextColor={colors.outline}
            style={[styles.searchInput, textStyle('body-lg', lang, colors['on-surface'])]}
          />
        </View>

        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('commonLoading')}
            </Text>
          </Card>
        ) : (overview?.customers.length ?? 0) === 0 ? (
          <Card>
            <EmptyState icon="receipt-long" title={t('noCustomersFound')} />
          </Card>
        ) : (
          overview!.customers.map((c) => (
            <Pressable key={c.id} onPress={() => openDetail(c)}>
              <Card>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                      {c.name}
                    </Text>
                    <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                      {formatIndianPhone(c.phone)}
                    </Text>
                  </View>
                  <StatusChip
                    status={mapStatus(c.paymentStatus)}
                    label={c.paymentStatus ? undefined : t('noBillYet')}
                  />
                </View>

                <View style={styles.metricsRow}>
                  <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                    Bill: {c.billFinalAmountPaise !== null ? formatInr(c.billFinalAmountPaise) : '—'}
                  </Text>
                  <Text style={textStyle('body-md', lang, colors['on-success-container'])}>
                    Paid: {formatInr(c.paidForMonthPaise)}
                  </Text>
                  <Text
                    style={textStyle(
                      'label-md',
                      lang,
                      c.duePaise > 0 ? colors.error : colors['on-success-container'],
                    )}
                  >
                    {c.advancePaise > 0
                      ? `${formatInr(c.advancePaise)} adv`
                      : `${formatInr(c.duePaise)} due`}
                  </Text>
                </View>
              </Card>
            </Pressable>
          ))
        )}
      </ScrollScreen>

      {/* Read-only Bill Detail Modal */}
      <Modal
        visible={Boolean(detailCustomer)}
        animationType="slide"
        onRequestClose={() => setDetailCustomer(null)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                {detailCustomer?.name}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('viewOnly')} · {formatMonthLabel(detailMonth)}
              </Text>
            </View>
            <Pressable
              onPress={() => setDetailCustomer(null)}
              style={styles.closeBtn}
            >
              <MaterialIcons name="close" size={24} color={colors['on-surface']} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody}>
            <View style={{ alignSelf: 'flex-start' }}>
              <MonthSelector
                month={detailMonth}
                onChange={(next) => {
                  setDetailMonth(next);
                  if (detailCustomer) void loadDetail(detailCustomer.id, next);
                }}
              />
            </View>

            {detailLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
            ) : detailError ? (
              <Banner tone="error" text={detailError} />
            ) : (
              <>
                <Card variant="cream">
                  {detailBill ? (
                    <>
                      <View style={styles.rowBetween}>
                        <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                          {formatInr(detailBill.finalAmountPaise)}
                        </Text>
                        <StatusChip status={mapStatus(detailBill.paymentStatus)} />
                      </View>
                      <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                        {formatLitres(detailBill.totalMl)} · Paid {formatInr(detailBill.paidForMonthPaise)} · Due {formatInr(detailBill.remainingForMonthPaise)}
                      </Text>
                    </>
                  ) : (
                    <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                      {t('noBillsYet')}
                    </Text>
                  )}
                </Card>

                <Card>
                  <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                    {t('dailyMilkTitle')} ({detailMilk?.entries.length ?? 0})
                  </Text>
                  {(detailMilk?.entries.length ?? 0) === 0 ? (
                    <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                      {t('noEntriesMonth')}
                    </Text>
                  ) : (
                    detailMilk!.entries.map((e) => (
                      <View key={e.id} style={styles.rowBetween}>
                        <Text style={textStyle('body-md', lang, colors['on-surface'])}>
                          {formatBusinessDate(e.date)} · {e.session === 'morning' ? t('morning') : t('evening')}
                        </Text>
                        <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                          {formatLitres(e.quantityMl)}
                        </Text>
                      </View>
                    ))
                  )}
                </Card>

                <Card>
                  <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                    {t('tabPayments')} ({detailPayments?.payments.length ?? 0})
                  </Text>
                  {(detailPayments?.payments.length ?? 0) === 0 ? (
                    <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                      {t('noPaymentsYet')}
                    </Text>
                  ) : (
                    detailPayments!.payments.map((p) => (
                      <View key={p.id} style={styles.rowBetween}>
                        <Text style={textStyle('body-md', lang, colors['on-surface'])}>
                          {formatBusinessDate(p.paidOn)} · {p.method.toUpperCase()}
                        </Text>
                        <Text style={textStyle('label-lg', lang, colors['on-success-container'])}>
                          {formatInr(p.amountPaise)}
                        </Text>
                      </View>
                    ))
                  )}
                </Card>
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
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
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing['gutter-sm'],
    paddingTop: spacing['gutter-xs'],
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
  },
  modalSafe: { flex: 1, backgroundColor: colors.background },
  modalHeader: {
    minHeight: 60,
    paddingHorizontal: spacing['gutter-md'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-lowest'],
  },
  closeBtn: {
    width: touchTargetMin,
    height: touchTargetMin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    padding: spacing['gutter-md'],
    gap: spacing['gutter-md'],
    paddingBottom: spacing['section'],
  },
});
