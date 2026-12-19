import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type CustomerMilkEntriesResponse,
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

interface DayRow {
  date: string;
  morningMl: number;
  eveningMl: number;
  totalMl: number;
  amountPaise: number | null;
}

export default function CustomerDailyMilkScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [data, setData] = useState<CustomerMilkEntriesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const res = await apiFetch<CustomerMilkEntriesResponse>(
        `/customers/${user.id}/milk-entries?month=${encodeURIComponent(month)}`,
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

  const dayRows = useMemo<DayRow[]>(() => {
    const map = new Map<string, DayRow>();
    for (const e of data?.entries ?? []) {
      const row = map.get(e.date) ?? {
        date: e.date,
        morningMl: 0,
        eveningMl: 0,
        totalMl: 0,
        amountPaise: e.amountPaise !== null ? 0 : null,
      };
      if (e.session === 'morning') row.morningMl += e.quantityMl;
      else row.eveningMl += e.quantityMl;
      row.totalMl += e.quantityMl;
      if (row.amountPaise !== null && e.amountPaise !== null) {
        row.amountPaise += e.amountPaise;
      }
      map.set(e.date, row);
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [data]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title={t('dailyMilkTitle')}
        showBell={false}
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
          <View style={styles.summaryRow}>
            <View>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {formatMonthLabel(month)} · {t('totalLabel')}
              </Text>
              <Text style={textStyle('headline-sm', lang, colors['on-success-container'])}>
                {loading
                  ? '—'
                  : `${formatLitres(data?.totalMl ?? 0)}${
                      data?.estimatedChargesPaise != null
                        ? ` · ${formatInr(data.estimatedChargesPaise)}`
                        : ''
                    }`}
              </Text>
            </View>
            {data?.pricePaisePerLitre != null ? (
              <View style={styles.ratePill}>
                <Text style={textStyle('label-sm', lang, colors['on-surface'])}>
                  {formatInr(data.pricePaisePerLitre)} {t('ratePerLitre')}
                </Text>
              </View>
            ) : null}
          </View>
        </Card>

        {error ? <Banner tone="error" text={error} icon="error-outline" /> : null}

        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('commonLoading')}
            </Text>
          </Card>
        ) : dayRows.length === 0 ? (
          <Card>
            <EmptyState icon="water-drop" title={t('noEntriesMonth')} />
          </Card>
        ) : (
          dayRows.map((row) => (
            <Card key={row.date} style={{ gap: spacing['gutter-xs'] }}>
              <View style={styles.dayTop}>
                <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                  {formatBusinessDate(row.date)}
                </Text>
                <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                  {formatLitres(row.totalMl)}
                  {row.amountPaise !== null ? ` · ${formatInr(row.amountPaise)}` : ''}
                </Text>
              </View>
              <View style={styles.sessions}>
                <View style={styles.sessionTag}>
                  <MaterialIcons name="wb-sunny" size={16} color={colors.accent} />
                  <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                    {formatLitres(row.morningMl)}
                  </Text>
                </View>
                <View style={styles.sessionTag}>
                  <MaterialIcons name="dark-mode" size={16} color={colors['on-surface-variant']} />
                  <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                    {formatLitres(row.eveningMl)}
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
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  ratePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
  },
  dayTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
  sessions: {
    flexDirection: 'row',
    gap: spacing['gutter-md'],
  },
  sessionTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});
