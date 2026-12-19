import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type FarmerPaymentsResponse,
  type FarmerSupplyResponse,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import {
  Banner,
  Card,
  EmptyState,
  MonthSelector,
  PrimaryButton,
  ScrollScreen,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';
import type { FarmerTabParamList } from '../../navigation/FarmerTabs';

export default function FarmerOverviewScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const navigation = useNavigation<BottomTabNavigationProp<FarmerTabParamList>>();
  const [month, setMonth] = useState(getIstMonth());
  const [supplyData, setSupplyData] = useState<FarmerSupplyResponse | null>(null);
  const [paymentsData, setPaymentsData] = useState<FarmerPaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [sup, pay] = await Promise.all([
        apiFetch<FarmerSupplyResponse>(
          `/farmers/${user.id}/supply?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<FarmerPaymentsResponse>(`/farmers/${user.id}/payments`),
      ]);
      setSupplyData(sup);
      setPaymentsData(pay);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('offlineHint'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, month, t]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const monthSummary = paymentsData?.monthSummaries.find((m) => m.month === month);
  const earned = supplyData?.earnedPaise ?? 0;
  const paid = monthSummary?.paidPaise ?? 0;
  const remaining = earned - paid;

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

        <Card variant="cream">
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('namaskaram')} · {formatMonthLabel(month)}
          </Text>
          <Text style={textStyle('headline-sm', lang, colors['on-success-container'])}>
            {user?.name ?? ''}
          </Text>
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('suppliedThisMonth')}: {loading ? '—' : formatLitres(supplyData?.totalMl ?? 0)}
          </Text>
        </Card>

        {error ? <Banner tone="error" text={error} /> : null}

        <View style={styles.grid}>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('earned')}
            </Text>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {loading ? '—' : formatInr(earned)}
            </Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('paidLabel')}
            </Text>
            <Text style={textStyle('title-lg', lang, colors['on-success-container'])}>
              {loading ? '—' : formatInr(paid)}
            </Text>
          </Card>
        </View>

        <Card>
          <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
            {t('remainingLabel')} ({formatMonthLabel(month)})
          </Text>
          <Text
            style={textStyle(
              'headline-lg',
              lang,
              remaining > 0 ? colors.error : colors['on-success-container'],
            )}
          >
            {loading ? '—' : formatInr(remaining)}
          </Text>
          {paymentsData ? (
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              All-time remaining: {formatInr(paymentsData.totals.remainingPaise)}
            </Text>
          ) : null}
          <PrimaryButton
            label={t('tabSupply')}
            variant="outline"
            onPress={() => navigation.navigate('Supply')}
          />
        </Card>

        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={styles.listHeader}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {t('tabSupply')}
            </Text>
            <Text
              style={textStyle('label-md', lang, colors.primary)}
              onPress={() => navigation.navigate('Supply')}
            >
              {t('seeAll')}
            </Text>
          </View>
          {(supplyData?.entries.length ?? 0) === 0 ? (
            <EmptyState icon="agriculture" title={t('noSupplyRecords')} />
          ) : (
            supplyData!.entries.slice(0, 4).map((entry, idx) => (
              <View key={entry.id} style={[styles.row, idx > 0 && styles.borderTop]}>
                <View style={styles.iconBox}>
                  <MaterialIcons
                    name={entry.session === 'morning' ? 'wb-sunny' : 'dark-mode'}
                    size={20}
                    color={colors['on-accent-container']}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {formatBusinessDate(entry.date)} ·{' '}
                    {entry.session === 'morning' ? t('morning') : t('evening')}
                  </Text>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    {formatLitres(entry.quantityMl)} · {formatInr(entry.pricePaisePerLitre)}/L
                  </Text>
                </View>
                <Text style={textStyle('title-md', lang, colors['on-success-container'])}>
                  {formatInr(entry.amountPaise)}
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
  grid: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
  },
  statCard: {
    flex: 1,
    gap: 2,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing['gutter-md'],
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
    padding: spacing['gutter-md'],
  },
  borderTop: {
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.md,
    backgroundColor: colors['accent-container'],
    alignItems: 'center',
    justifyContent: 'center',
  },
});
