import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  buildWhatsAppPaymentReminderMessage,
  buildWhatsAppUrl,
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type AdminOverviewResponse,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import DayBookCard from '../../components/DayBookCard';
import { SkeletonCard, triggerSmoothLayout } from '../../components/MotionPrimitives';
import ProfitTrendCard from '../../components/ProfitTrendCard';
import ReminderQueueModal from '../../components/ReminderQueueModal';
import {
  Card,
  EmptyState,
  MonthSelector,
  ScrollScreen,
  StatusChip,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { downloadAndSharePdf } from '../../lib/pdf';
import { colors, spacing, textStyle } from '../../theme/tokens';
import type { AdminStackParamList } from '../../navigation/AdminNavigator';

export default function AdminOverviewScreen() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { lang, t } = useLanguage();
  const navigation = useNavigation<NativeStackNavigationProp<AdminStackParamList>>();
  const [month, setMonth] = useState(getIstMonth());
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [milkExpanded, setMilkExpanded] = useState(false);
  const [reminderQueueOpen, setReminderQueueOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharingBillId, setSharingBillId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<AdminOverviewResponse>(
        `/admin/overview?month=${encodeURIComponent(month)}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load overview.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [month]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const monthLabel = formatMonthLabel(month);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader title={t('adminOverviewTitle')} userName={user?.name} showBell />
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
        <View style={{ alignSelf: 'flex-start' }}>
          <MonthSelector month={month} onChange={setMonth} />
        </View>

        {/* 4-Button Quick-Action Grid */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Pressable
            onPress={() => (navigation as unknown as { navigate: (name: string) => void }).navigate('People')}
            style={{
              flexBasis: '48%',
              flexGrow: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              padding: 12,
              borderRadius: 12,
              backgroundColor: colors['success-container'],
            }}
          >
            <MaterialIcons name="water-drop" size={20} color={colors['on-success-container']} />
            <Text style={textStyle('label-md', lang, colors['on-success-container'])}>+ Shop Milk</Text>
          </Pressable>
          <Pressable
            onPress={() => (navigation as unknown as { navigate: (name: string) => void }).navigate('People')}
            style={{
              flexBasis: '48%',
              flexGrow: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              padding: 12,
              borderRadius: 12,
              backgroundColor: colors['secondary-container'],
            }}
          >
            <MaterialIcons name="shopping-bag" size={20} color={colors['on-secondary-container']} />
            <Text style={textStyle('label-md', lang, colors['on-secondary-container'])}>+ Products</Text>
          </Pressable>
          <Pressable
            onPress={() => (navigation as unknown as { navigate: (name: string) => void }).navigate('Expenses')}
            style={{
              flexBasis: '48%',
              flexGrow: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              padding: 12,
              borderRadius: 12,
              backgroundColor: colors['warning-container'],
            }}
          >
            <MaterialIcons name="account-balance-wallet" size={20} color={colors['on-warning-container']} />
            <Text style={textStyle('label-md', lang, colors['on-warning-container'])}>+ Expense</Text>
          </Pressable>
          <Pressable
            onPress={() => setReminderQueueOpen(true)}
            style={{
              flexBasis: '48%',
              flexGrow: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              padding: 12,
              borderRadius: 12,
              backgroundColor: colors['error-container'],
            }}
          >
            <MaterialIcons name="chat" size={20} color={colors['on-error-container']} />
            <Text style={textStyle('label-md', lang, colors['on-error-container'])}>
              Reminders ({data?.needsAttention.highBalanceCustomers.length ?? 0})
            </Text>
          </Pressable>
        </View>

        {error ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors.error)}>{error}</Text>
          </Card>
        ) : null}

        {/* Today's Milk Entries (Expandable by size & session) */}
        {loading && !data ? (
          <View style={{ gap: spacing['gutter-sm'] }}>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={2} />
          </View>
        ) : (
        <Pressable onPress={() => { triggerSmoothLayout(); setMilkExpanded((prev) => !prev); }}>
          <Card>
            <View style={styles.rowBetween}>
              <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
                {t('todaysMilkEntries')} ({data ? formatBusinessDate(data.todayIst) : '—'})
              </Text>
              <MaterialIcons
                name={milkExpanded ? 'expand-less' : 'expand-more'}
                size={22}
                color={colors['on-surface-variant']}
              />
            </View>
            <Text style={textStyle('headline-lg', lang, colors['on-surface'])}>
              {loading ? '—' : formatLitres(data?.todayMilk.totalMl ?? 0)}
            </Text>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {formatLitres(data?.todayMilk.morningMl ?? 0)} {t('morning')} ·{' '}
              {formatLitres(data?.todayMilk.eveningMl ?? 0)} {t('evening')} (
              {data?.todayMilk.entryCount ?? 0} {t('entriesCountLabel')})
            </Text>

            {milkExpanded && data ? (
              <View style={styles.breakdown}>
                <View style={styles.sessionBlock}>
                  <View style={styles.rowBetween}>
                    <View style={styles.sessionTitleRow}>
                      <MaterialIcons name="wb-sunny" size={16} color={colors.accent} />
                      <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                        {t('morning')}
                      </Text>
                    </View>
                    <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                      {formatLitres(data.todayMilk.morningMl)} ({data.todayMilk.morningEntryCount ?? 0})
                    </Text>
                  </View>
                  <View style={styles.sizeGrid}>
                    <SizePill label="¼ L" count={data.todayMilk.morningBySize?.ml250 ?? 0} lang={lang} />
                    <SizePill label="½ L" count={data.todayMilk.morningBySize?.ml500 ?? 0} lang={lang} />
                    <SizePill label="¾ L" count={data.todayMilk.morningBySize?.ml750 ?? 0} lang={lang} />
                    <SizePill label="1 L" count={data.todayMilk.morningBySize?.ml1000 ?? 0} lang={lang} />
                    <SizePill label={t('otherSizeLabel')} count={data.todayMilk.morningBySize?.other ?? 0} lang={lang} />
                  </View>
                </View>

                <View style={[styles.sessionBlock, styles.sessionDivider]}>
                  <View style={styles.rowBetween}>
                    <View style={styles.sessionTitleRow}>
                      <MaterialIcons name="dark-mode" size={16} color={colors.secondary} />
                      <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                        {t('evening')}
                      </Text>
                    </View>
                    <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                      {formatLitres(data.todayMilk.eveningMl)} ({data.todayMilk.eveningEntryCount ?? 0})
                    </Text>
                  </View>
                  <View style={styles.sizeGrid}>
                    <SizePill label="¼ L" count={data.todayMilk.eveningBySize?.ml250 ?? 0} lang={lang} />
                    <SizePill label="½ L" count={data.todayMilk.eveningBySize?.ml500 ?? 0} lang={lang} />
                    <SizePill label="¾ L" count={data.todayMilk.eveningBySize?.ml750 ?? 0} lang={lang} />
                    <SizePill label="1 L" count={data.todayMilk.eveningBySize?.ml1000 ?? 0} lang={lang} />
                    <SizePill label={t('otherSizeLabel')} count={data.todayMilk.eveningBySize?.other ?? 0} lang={lang} />
                  </View>
                </View>
              </View>
            ) : null}
          </Card>
        </Pressable>
        )}

        {/* Payments & Revenue */}
        <View style={styles.twoCol}>
          <Card style={styles.flexCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('receivedThisMonth')} ({monthLabel})
            </Text>
            <Text style={textStyle('title-lg', lang, colors['on-success-container'])}>
              {loading ? '—' : formatInr(data?.payments.receivedThisMonthPaise ?? 0)}
            </Text>
          </Card>
          <Card style={styles.flexCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('stillToReceive')}
            </Text>
            <Text style={textStyle('title-lg', lang, colors['on-accent-container'])}>
              {loading ? '—' : formatInr(data?.payments.stillToReceivePaise ?? 0)}
            </Text>
          </Card>
        </View>

        {/* Bills Summary */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {t('tabBills')} ({monthLabel})
            </Text>
            <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
              {t('totalLabel')} {data?.bills.totalCount ?? 0}
            </Text>
          </View>
          <View style={styles.billsGrid}>
            <StatusChip status="Paid" label={`${t('statusPaid')}: ${data?.bills.paidCount ?? 0}`} />
            <StatusChip
              status="Partially paid"
              label={`${t('statusPartiallyPaid')}: ${data?.bills.partiallyPaidCount ?? 0}`}
            />
            <StatusChip status="Unpaid" label={`${t('statusUnpaid')}: ${data?.bills.unpaidCount ?? 0}`} />
          </View>
        </Card>

        {/* Shop Sales & Expenses summary */}
        <View style={styles.twoCol}>
          <Card style={styles.flexCard}>
            <View style={styles.rowBetween}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('shopSalesOverviewLabel')} ({monthLabel})
              </Text>
              <MaterialIcons name="storefront" size={18} color={colors.primary} />
            </View>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {loading ? '—' : formatInr(data?.shopSales?.monthAmountPaise ?? 0)}
            </Text>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {formatLitres(data?.shopSales?.monthMl ?? 0)} · {t('farmerSupplyTodayBtn')}:{' '}
              {formatInr(data?.shopSales?.todayAmountPaise ?? 0)}
            </Text>
          </Card>

          <Card style={styles.flexCard}>
            <View style={styles.rowBetween}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('tabExpenses')} ({monthLabel})
              </Text>
              <MaterialIcons name="account-balance-wallet" size={18} color={colors.error} />
            </View>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {loading ? '—' : formatInr(data?.expenses?.monthAmountPaise ?? 0)}
            </Text>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('farmerSupplyTodayBtn')}: {formatInr(data?.expenses?.todayAmountPaise ?? 0)}
            </Text>
          </Card>
        </View>

        {/* Quick Counts */}
        <Card variant="cream">
          <View style={styles.countsGrid}>
            <View style={styles.countCell}>
              <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
                {data?.counts.customers ?? 0}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('customersLabel')}
              </Text>
            </View>
            <View style={styles.countCell}>
              <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
                {data?.counts.workers ?? 0}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('workersLabel')}
              </Text>
            </View>
            <View style={styles.countCell}>
              <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
                {data?.counts.activeBuffaloes ?? 0}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('buffaloesLabel')}
              </Text>
            </View>
          </View>
        </Card>

        {/* Monthly Profit & Cash Flow */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {t('profitSummaryTitle')}
            </Text>
            <Text
              style={textStyle(
                'label-md',
                lang,
                (data?.profitSummary?.netProfitPaise ?? 0) >= 0 ? colors.primary : colors.error,
              )}
            >
              {t('profitNetLabel')}: {loading ? '—' : formatInr(data?.profitSummary?.netProfitPaise ?? 0)}
            </Text>
          </View>
          <View style={styles.twoCol}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('profitIncomeLabel')}
              </Text>
              <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                {loading ? '—' : formatInr(data?.profitSummary?.totalIncomePaise ?? 0)}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('profitCustomerPayments')}: {formatInr(data?.profitSummary?.customerPaymentsPaise ?? 0)}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('profitShopSales')}: {formatInr(data?.profitSummary?.shopSalesPaise ?? 0)}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('profitProductSales')}: {formatInr(data?.profitSummary?.productSalesPaise ?? 0)}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('profitOutflowLabel')}
              </Text>
              <Text style={textStyle('title-md', lang, colors.error)}>
                {loading ? '—' : formatInr(data?.profitSummary?.totalOutflowPaise ?? 0)}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('profitFarmerPayments')}: {formatInr(data?.profitSummary?.farmerPaymentsPaise ?? 0)}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('profitWorkerPayments')}: {formatInr(data?.profitSummary?.workerPaymentsPaise ?? 0)}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('tabExpenses')}: {formatInr(data?.profitSummary?.businessExpensesPaise ?? 0)}
              </Text>
            </View>
          </View>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('profitCashInHand')}: {formatInr(data?.profitSummary?.netCashPaise ?? 0)} ·{' '}
            {t('profitNetUpi')}: {formatInr(data?.profitSummary?.netUpiPaise ?? 0)} ·{' '}
            {t('expenseHouse')}: {formatInr(data?.profitSummary?.houseExpensesPaise ?? 0)}
          </Text>
        </Card>

        {/* Daily Milk Balance */}
        <Card variant="cream">
          <View style={styles.rowBetween}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {t('milkBalanceTitle')}
            </Text>
            <Text
              style={textStyle(
                'label-md',
                lang,
                (data?.dailyMilkBalance?.differenceMl ?? 0) >= 0 ? colors.primary : colors.error,
              )}
            >
              {(data?.dailyMilkBalance?.differenceMl ?? 0) >= 0
                ? t('milkLeftoverLabel')
                : t('milkShortageLabel')}
              : {formatLitres(Math.abs(data?.dailyMilkBalance?.differenceMl ?? 0))}
            </Text>
          </View>
          <View style={styles.twoCol}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('milkInLabel')}: {formatLitres(data?.dailyMilkBalance?.totalInMl ?? 0)}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('milkBuffaloProd')}: {formatLitres(data?.dailyMilkBalance?.buffaloProductionMl ?? 0)} ·{' '}
                {t('milkFarmerSupply')}: {formatLitres(data?.dailyMilkBalance?.farmerSupplyMl ?? 0)}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('milkOutLabel')}: {formatLitres(data?.dailyMilkBalance?.totalOutMl ?? 0)}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('milkCustomerDel')}: {formatLitres(data?.dailyMilkBalance?.customerDeliveryMl ?? 0)} ·{' '}
                {t('milkShopSales')}: {formatLitres(data?.dailyMilkBalance?.shopSalesMl ?? 0)}
              </Text>
            </View>
          </View>
        </Card>

        {/* Needs Attention (high-balance customers; grazing deferred -> 0) */}
        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={[styles.sectionHeader, styles.rowBetween]}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {t('needsAttentionTitle')}
            </Text>
            {(data?.needsAttention.highBalanceCustomers.length ?? 0) > 0 ? (
              <Pressable
                onPress={() => setReminderQueueOpen(true)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 999,
                  backgroundColor: colors.primary,
                }}
              >
                <MaterialIcons name="chat" size={14} color={colors['on-primary']} />
                <Text style={textStyle('label-sm', lang, colors['on-primary'])}>Queue</Text>
              </Pressable>
            ) : null}
          </View>
          {(data?.needsAttention.highBalanceCustomers.length ?? 0) === 0 ? (
            <EmptyState
              icon="check-circle-outline"
              title={t('allCaughtUp')}
              body={t('noOverdueBalances')}
            />
          ) : (
            data!.needsAttention.highBalanceCustomers.map((c, idx) => (
              <Pressable
                key={c.customerId}
                onPress={() =>
                  navigation.navigate('AdminCustomerDetail', {
                    customerId: c.customerId,
                    initialName: c.name,
                  })
                }
                style={[styles.alertRow, idx > 0 && styles.borderTop]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {c.name}
                  </Text>
                  <Text style={textStyle('body-md', lang, colors.error)}>
                    {formatInr(c.balancePaise)} {t('due')}
                  </Text>
                </View>
                {c.latestBill ? (
                  <Pressable
                    disabled={sharingBillId === c.latestBill.billId}
                    onPress={async () => {
                      const bill = c.latestBill!;
                      setSharingBillId(bill.billId);
                      try {
                        await downloadAndSharePdf(
                          `/bills/${bill.billId}/pdf`,
                          `${c.name}-${formatMonthLabel(bill.month, true)}.pdf`,
                        );
                      } catch (err) {
                        showToast(
                          err instanceof Error ? err.message : 'Could not share bill PDF.',
                          'error',
                        );
                      } finally {
                        setSharingBillId(null);
                      }
                    }}
                    style={{
                      padding: 6,
                      borderRadius: 999,
                      backgroundColor: colors['surface-container-high'],
                      opacity: sharingBillId === c.latestBill.billId ? 0.5 : 1,
                    }}
                    accessibilityLabel="Share Bill PDF"
                  >
                    <MaterialIcons
                      name="picture-as-pdf"
                      size={16}
                      color={colors['on-surface-variant']}
                    />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => {
                    const url = buildWhatsAppUrl(
                      c.phone,
                      buildWhatsAppPaymentReminderMessage({
                        lang: 'en',
                        customerName: c.name,
                        customerCode: c.customerCode,
                        duePaise: c.balancePaise,
                        bill: c.latestBill
                          ? {
                              month: c.latestBill.month,
                              totalMl: c.latestBill.totalMl,
                              pricePaisePerLitre: c.latestBill.priceSnapshotPaise,
                              milkChargesPaise: c.latestBill.milkChargesPaise,
                              previousDuePaise: c.latestBill.previousDuePaise,
                              advanceAppliedPaise: c.latestBill.advanceAppliedPaise,
                              finalAmountPaise: c.latestBill.finalAmountPaise,
                              paidForMonthPaise: c.latestBill.paidForMonthPaise,
                              remainingForMonthPaise: c.latestBill.remainingForMonthPaise,
                            }
                          : null,
                      }),
                    );
                    if (url) void Linking.openURL(url);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: colors['success-container'],
                  }}
                  accessibilityLabel={t('whatsappReminderBtn')}
                >
                  <MaterialIcons name="chat" size={14} color={colors['on-success-container']} />
                  <Text style={textStyle('label-sm', lang, colors['on-success-container'])}>
                    {t('whatsappReminderBtn')}
                  </Text>
                </Pressable>
                <MaterialIcons name="chevron-right" size={22} color={colors['on-surface-variant']} />
              </Pressable>
            ))
          )}
        </Card>

        <DayBookCard />
        <ProfitTrendCard month={month} />
      </ScrollScreen>
      <ReminderQueueModal
        visible={reminderQueueOpen}
        customers={data?.needsAttention.highBalanceCustomers ?? []}
        onClose={() => setReminderQueueOpen(false)}
      />
    </View>
  );
}

function SizePill({ label, count, lang }: { label: string; count: number; lang: 'en' | 'te' }) {
  return (
    <View style={styles.sizePill}>
      <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>{label}</Text>
      <Text style={textStyle('label-md', lang, colors['on-surface'])}>{count}</Text>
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
  twoCol: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
  flexCard: {
    flex: 1,
    gap: 2,
  },
  breakdown: {
    marginTop: spacing['gutter-xs'],
    paddingTop: spacing['gutter-sm'],
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
    gap: spacing['gutter-sm'],
  },
  sessionBlock: {
    gap: 6,
  },
  sessionDivider: {
    paddingTop: spacing['gutter-sm'],
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
  },
  sessionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sizeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sizePill: {
    backgroundColor: colors['surface-container'],
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  billsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing['gutter-sm'],
  },
  countsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  countCell: {
    alignItems: 'center',
  },
  sectionHeader: {
    padding: spacing['gutter-md'],
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  alertRow: {
    padding: spacing['gutter-md'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  borderTop: {
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
  },
});
