import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  shiftIstDate,
  shiftMonth,
  type FarmerSupplyOverviewResponse,
  type FarmerSupplyPeriodSummary,
} from '@raithupaladairy/shared';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';
import { Banner, Card } from '../UIPrimitives';

interface Props {
  refreshKey?: number;
}

export default function FarmerSupplyOverviewCard({ refreshKey = 0 }: Props) {
  const { lang, t } = useLanguage();
  const currentMonthIst = getIstMonth();

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [month, setMonth] = useState(currentMonthIst);
  const [data, setData] = useState<FarmerSupplyOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ month });
      if (selectedDate) qs.set('date', selectedDate);
      const res = await apiFetch<FarmerSupplyOverviewResponse>(
        `/admin/farmers/supply-overview?${qs.toString()}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load supply overview.');
    } finally {
      setLoading(false);
    }
  }, [selectedDate, month]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const todayIst = data?.todayIst ?? getIstDate();
  const displayedDate = selectedDate ?? data?.date ?? todayIst;
  const isToday = displayedDate === todayIst;
  const isCurrentMonth = month === currentMonthIst;

  const renderPeriod = (period: FarmerSupplyPeriodSummary, emptyText: string) => {
    if (period.entryCount === 0) {
      return (
        <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
          {emptyText}
        </Text>
      );
    }

    return (
      <View style={styles.periodBody}>
        <View style={styles.kpiRow}>
          <View>
            <Text style={textStyle('headline-md', lang, colors['on-surface'])}>
              {formatLitres(period.totalMl)}
            </Text>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {period.farmerCount} {t('farmerSupplyFarmersCount')} · {period.entryCount}{' '}
              {t('farmerSupplyEntriesCount')}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('farmerSupplyPayable')}
            </Text>
            <Text style={textStyle('headline-md', lang, colors.primary)}>
              {formatInr(period.totalAmountPaise)}
            </Text>
          </View>
        </View>

        <View style={styles.sessionRow}>
          <View style={styles.sessionChip}>
            <View style={styles.sessionLabelRow}>
              <MaterialIcons name="wb-sunny" size={14} color={colors.accent} />
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('morning')}
              </Text>
            </View>
            <Text style={textStyle('label-sm', lang, colors['on-surface'])}>
              {formatLitres(period.morning.quantityMl)} · {formatInr(period.morning.amountPaise)}
            </Text>
          </View>

          <View style={styles.sessionChip}>
            <View style={styles.sessionLabelRow}>
              <MaterialIcons name="dark-mode" size={14} color={colors.secondary} />
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('evening')}
              </Text>
            </View>
            <Text style={textStyle('label-sm', lang, colors['on-surface'])}>
              {formatLitres(period.evening.quantityMl)} · {formatInr(period.evening.amountPaise)}
            </Text>
          </View>
        </View>

        <View style={styles.rateSection}>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('farmerSupplyRateBreakdown')}
          </Text>
          {period.byRate.map((bucket) => (
            <View key={bucket.pricePaisePerLitre} style={styles.rateRow}>
              <Text style={textStyle('body-md', lang, colors['on-surface'])}>
                {formatLitres(bucket.quantityMl)} × {formatInr(bucket.pricePaisePerLitre)}
              </Text>
              <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                = {formatInr(bucket.amountPaise)}
              </Text>
            </View>
          ))}
          <View style={styles.totalRow}>
            <Text style={textStyle('label-md', lang, colors['on-surface'])}>
              {t('farmerSupplyTotalLabel')} ({formatLitres(period.totalMl)})
            </Text>
            <Text style={textStyle('label-md', lang, colors.primary)}>
              {formatInr(period.totalAmountPaise)}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.wrap}>
      <Text style={textStyle('title-md', lang, colors['on-surface'])}>
        {t('farmerSupplyOverviewTitle')}
      </Text>

      {error ? (
        <View style={{ gap: spacing['gutter-xs'] }}>
          <Banner tone="error" text={error} />
          <Pressable onPress={() => void load()} style={styles.retryBtn}>
            <Text style={textStyle('label-sm', lang, colors.primary)}>{t('commonRetry')}</Text>
          </Pressable>
        </View>
      ) : loading && !data ? (
        <Card>
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('commonLoading')}
          </Text>
        </Card>
      ) : data ? (
        <>
          <Card style={loading ? { opacity: 0.6 } : undefined}>
            <View style={styles.headerRow}>
              <View style={{ flex: 1 }}>
                <View style={styles.dayLabelRow}>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    {t('farmerSupplySelectedDay')}
                  </Text>
                  {isToday ? (
                    <View style={styles.todayBadge}>
                      <Text style={textStyle('label-sm', lang, colors['on-success-container'])}>
                        {t('farmerSupplyTodayBtn')}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                  {formatBusinessDate(displayedDate)}
                </Text>
              </View>
              <View style={styles.navControls}>
                {!isToday ? (
                  <Pressable onPress={() => setSelectedDate(null)} style={styles.todayChip}>
                    <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>
                      {t('farmerSupplyGoToTodayBtn')}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => setSelectedDate(shiftIstDate(displayedDate, -1))}
                  style={styles.arrowBtn}
                  accessibilityLabel={t('farmerSupplyPreviousDay')}
                >
                  <MaterialIcons name="chevron-left" size={20} color={colors['on-surface']} />
                </Pressable>
                <Pressable
                  disabled={isToday}
                  onPress={() => {
                    const next = shiftIstDate(displayedDate, 1);
                    if (next <= todayIst) {
                      setSelectedDate(next === todayIst ? null : next);
                    }
                  }}
                  style={[styles.arrowBtn, isToday && { opacity: 0.4 }]}
                  accessibilityLabel={t('farmerSupplyNextDay')}
                >
                  <MaterialIcons name="chevron-right" size={20} color={colors['on-surface']} />
                </Pressable>
              </View>
            </View>
            {renderPeriod(data.day, t('farmerSupplyNoEntriesDay'))}
          </Card>

          <Card style={loading ? { opacity: 0.6 } : undefined}>
            <View style={styles.headerRow}>
              <View style={{ flex: 1 }}>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {t('farmerSupplyMonthTotal')}
                </Text>
                <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                  {formatMonthLabel(month, true)}
                </Text>
              </View>
              <View style={styles.navControls}>
                <Pressable
                  onPress={() => setMonth(shiftMonth(month, -1))}
                  style={styles.arrowBtn}
                >
                  <MaterialIcons name="chevron-left" size={20} color={colors['on-surface']} />
                </Pressable>
                <Pressable
                  disabled={isCurrentMonth}
                  onPress={() => {
                    const next = shiftMonth(month, 1);
                    if (next <= currentMonthIst) setMonth(next);
                  }}
                  style={[styles.arrowBtn, isCurrentMonth && { opacity: 0.4 }]}
                >
                  <MaterialIcons name="chevron-right" size={20} color={colors['on-surface']} />
                </Pressable>
              </View>
            </View>
            {renderPeriod(data.monthSummary, t('farmerSupplyNoEntriesMonth'))}
          </Card>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: spacing['gutter-sm'],
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-xs'],
    marginBottom: spacing['gutter-sm'],
  },
  navControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-xs'],
  },
  arrowBtn: {
    width: 34,
    height: 34,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-lowest'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayChip: {
    paddingHorizontal: spacing['gutter-sm'],
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors['secondary-container'],
  },
  dayLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-xs'],
  },
  todayBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
    backgroundColor: colors['success-container'],
  },
  periodBody: {
    gap: spacing['gutter-sm'],
  },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  sessionRow: {
    flexDirection: 'row',
    gap: spacing['gutter-xs'],
  },
  sessionChip: {
    flex: 1,
    backgroundColor: colors['surface-container'],
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing['gutter-sm'],
    paddingVertical: spacing['gutter-xs'],
    gap: 2,
  },
  sessionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rateSection: {
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
    paddingTop: spacing['gutter-xs'],
    gap: 4,
  },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
    paddingTop: 6,
    marginTop: 2,
  },
  retryBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing['gutter-md'],
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-lowest'],
  },
});
