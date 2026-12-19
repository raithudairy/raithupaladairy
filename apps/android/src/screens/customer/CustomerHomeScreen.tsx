import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import {
  formatBusinessDate,
  formatInr,
  formatIstDateTime,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  type BillDTO,
  type CustomerMilkEntriesResponse,
  type CustomerPaymentsResponse,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import {
  Card,
  EmptyState,
  PrimaryButton,
  ScrollScreen,
  StatusChip,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { apiFetch } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';
import type { CustomerTabParamList } from '../../navigation/CustomerTabs';

export default function CustomerHomeScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const navigation = useNavigation<BottomTabNavigationProp<CustomerTabParamList>>();
  const month = getIstMonth();

  const [milkData, setMilkData] = useState<CustomerMilkEntriesResponse | null>(null);
  const [bill, setBill] = useState<BillDTO | null>(null);
  const [payData, setPayData] = useState<CustomerPaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const [m, b, p] = await Promise.all([
        apiFetch<CustomerMilkEntriesResponse>(
          `/customers/${user.id}/milk-entries?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<{ bill: BillDTO | null }>(
          `/customers/${user.id}/bills?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<CustomerPaymentsResponse>(
          `/customers/${user.id}/payments?month=${encodeURIComponent(month)}`,
        ),
      ]);
      setMilkData(m);
      setBill(b.bill);
      setPayData(p);
    } catch {
      // Soft empty state on transient error; user can pull to refresh
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    void load();
  };

  const todayIst = getIstDate();
  const todayEntries = (milkData?.entries ?? []).filter((e) => e.date === todayIst);
  const todayMorning = todayEntries.find((e) => e.session === 'morning')?.quantityMl ?? 0;
  const todayEvening = todayEntries.find((e) => e.session === 'evening')?.quantityMl ?? 0;
  const todayTotal = todayMorning + todayEvening;
  const monthLabel = formatMonthLabel(month);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title={t('brand')}
        userName={user?.name}
        showBrandIcon
        showLanguageToggle
        showBell
      />
      <ScrollScreen
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
          />
        }
      >
        {/* Greeting Banner */}
        <Card variant="cream">
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('namaskaram')} · {formatBusinessDate(todayIst)}
          </Text>
          <Text style={textStyle('headline-sm', lang, colors['on-success-container'])}>
            {user?.name ?? ''}
          </Text>
          {milkData?.pricePaisePerLitre != null ? (
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {formatInr(milkData.pricePaisePerLitre)} {t('ratePerLitre')} · {monthLabel}
            </Text>
          ) : null}
        </Card>

        {/* Today's Milk Card */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
              {t('todaysMilk')}
            </Text>
            {todayTotal > 0 ? (
              <StatusChip status="Paid" label={t('delivered')} />
            ) : (
              <StatusChip status="Deactivated" label={t('noMilkToday')} />
            )}
          </View>
          <Text style={textStyle('headline-lg', lang, colors['on-surface'])}>
            {loading ? '—' : formatLitres(todayTotal)}
          </Text>
          <View style={styles.sessionGrid}>
            <View style={styles.sessionItem}>
              <MaterialIcons name="wb-sunny" size={20} color={colors.accent} />
              <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                {formatLitres(todayMorning)} {t('morning')}
              </Text>
            </View>
            <View style={styles.sessionItem}>
              <MaterialIcons name="dark-mode" size={20} color={colors['on-surface-variant']} />
              <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                {formatLitres(todayEvening)} {t('evening')}
              </Text>
            </View>
          </View>
        </Card>

        {/* Current Bill Card */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
              {monthLabel} · {t('currentBill')}
            </Text>
            {bill ? (
              <StatusChip status={bill.paymentStatus === 'paid' ? 'Paid' : bill.paymentStatus === 'partially_paid' ? 'Partially paid' : 'Unpaid'} />
            ) : null}
          </View>
          <View style={styles.billAmountRow}>
            <Text style={textStyle('headline-lg', lang, colors['on-surface'])}>
              {loading
                ? '—'
                : bill
                  ? bill.remainingForMonthPaise > 0
                    ? `${formatInr(bill.remainingForMonthPaise)} ${t('due')}`
                    : t('paidInFull')
                  : t('notGenerated')}
            </Text>
            {bill ? (
              <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                of {formatInr(bill.finalAmountPaise)}
              </Text>
            ) : null}
          </View>
          <PrimaryButton
            label={t('viewBillsBtn')}
            onPress={() => navigation.navigate('Bills')}
          />
        </Card>

        {/* Account Balance Card */}
        <Card>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            {t('accountBalance')}
          </Text>
          <Text
            style={textStyle(
              'headline-md',
              lang,
              payData && payData.ledger.duePaise > 0
                ? colors.error
                : colors['on-success-container'],
            )}
          >
            {payData
              ? payData.ledger.advancePaise > 0
                ? `${formatInr(payData.ledger.advancePaise)} ${t('advance')}`
                : `${formatInr(payData.ledger.duePaise)} ${t('due')}`
              : '₹0'}
          </Text>
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('advanceNote')}
          </Text>
        </Card>

        {/* Recent Deliveries */}
        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={styles.listHeader}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {t('recentDeliveries')}
            </Text>
            <Text
              style={textStyle('label-md', lang, colors.primary)}
              onPress={() => navigation.navigate('Milk')}
            >
              {t('seeAll')}
            </Text>
          </View>
          {(milkData?.entries.length ?? 0) === 0 ? (
            <EmptyState icon="water-drop" title={t('noEntriesMonth')} />
          ) : (
            milkData!.entries.slice(0, 5).map((entry, idx) => (
              <View
                key={entry.id}
                style={[styles.entryRow, idx > 0 && styles.entryBorder]}
              >
                <View
                  style={[
                    styles.entryIcon,
                    {
                      backgroundColor:
                        entry.session === 'morning'
                          ? colors['accent-container']
                          : colors['surface-container'],
                    },
                  ]}
                >
                  <MaterialIcons
                    name={entry.session === 'morning' ? 'wb-sunny' : 'dark-mode'}
                    size={20}
                    color={
                      entry.session === 'morning'
                        ? colors['on-accent-container']
                        : colors['on-surface']
                    }
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {formatBusinessDate(entry.date)} ·{' '}
                    {entry.session === 'morning' ? t('morning') : t('evening')}
                  </Text>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    {formatIstDateTime(entry.createdAt)}
                  </Text>
                </View>
                <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                  {formatLitres(entry.quantityMl)}
                </Text>
              </View>
            ))
          )}
        </Card>
      </ScrollScreen>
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
  sessionGrid: {
    flexDirection: 'row',
    gap: spacing['gutter-md'],
    paddingTop: spacing['gutter-sm'],
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
  },
  sessionItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  billAmountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing['gutter-md'],
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing['gutter-md'],
    gap: spacing['gutter-sm'],
  },
  entryBorder: {
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
  },
  entryIcon: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
