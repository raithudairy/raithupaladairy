import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type FarmerSupplyResponse,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import {
  Banner,
  Card,
  EmptyState,
  MonthSelector,
  ScrollScreen,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';

export default function FarmerSupplyScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [data, setData] = useState<FarmerSupplyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const res = await apiFetch<FarmerSupplyResponse>(
        `/farmers/${user.id}/supply?month=${encodeURIComponent(month)}`,
      );
      setData(res);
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

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title={t('tabSupply')}
        showBell
        rightSlot={<MonthSelector month={month} onChange={setMonth} />}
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
        <Card variant="cream">
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {formatMonthLabel(month)} · {t('totalLabel')}
          </Text>
          <Text style={textStyle('headline-sm', lang, colors['on-success-container'])}>
            {loading
              ? '—'
              : `${formatLitres(data?.totalMl ?? 0)} · ${formatInr(data?.earnedPaise ?? 0)}`}
          </Text>
        </Card>

        {error ? <Banner tone="error" text={error} /> : null}

        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('commonLoading')}
            </Text>
          </Card>
        ) : (data?.entries.length ?? 0) === 0 ? (
          <Card>
            <EmptyState icon="agriculture" title={t('noSupplyRecords')} />
          </Card>
        ) : (
          data!.entries.map((entry) => (
            <Card key={entry.id}>
              <View style={styles.rowBetween}>
                <View style={styles.left}>
                  <MaterialIcons
                    name={entry.session === 'morning' ? 'wb-sunny' : 'dark-mode'}
                    size={18}
                    color={entry.session === 'morning' ? colors.accent : colors['on-surface-variant']}
                  />
                  <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                    {formatBusinessDate(entry.date)} ·{' '}
                    {entry.session === 'morning' ? t('morning') : t('evening')}
                  </Text>
                </View>
                <Text style={textStyle('title-md', lang, colors['on-success-container'])}>
                  {formatInr(entry.amountPaise)}
                </Text>
              </View>
              <View style={styles.metrics}>
                <View style={styles.pill}>
                  <Text style={textStyle('label-sm', lang, colors['on-surface'])}>
                    {formatLitres(entry.quantityMl)}
                  </Text>
                </View>
                <View style={styles.pill}>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    {formatInr(entry.pricePaisePerLitre)}/L
                  </Text>
                </View>
                <View style={styles.pill}>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    {t('thermometer')}: {entry.thermometer}
                  </Text>
                </View>
                <View style={styles.pill}>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    {t('lactometer')}: {entry.lactometer}
                  </Text>
                </View>
              </View>
            </Card>
          ))
        )}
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
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  metrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
  },
});
