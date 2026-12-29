import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  type BulkCustomersOverviewResponse,
} from '@raithupaladairy/shared';
import { Banner, Card } from '../UIPrimitives';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';

export default function BulkCustomersOverviewCard({
  month,
  refreshKey = 0,
}: {
  month: string;
  refreshKey?: number;
}) {
  const { lang, t } = useLanguage();
  const [data, setData] = useState<BulkCustomersOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<BulkCustomersOverviewResponse>(
        `/admin/people/bulk-customers/overview?month=${encodeURIComponent(month)}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load bulk customer overview.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load, refreshKey]);

  return (
    <View style={styles.container}>
      <View style={styles.rowBetween}>
        <Text style={textStyle('title-md', lang, colors['on-surface'])}>
          {t('bulkOverviewTitle')}
        </Text>
        <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
          {data?.activeBulkCount ?? 0} {t('bulkOverviewActiveBuyers')}
        </Text>
      </View>

      {error ? <Banner tone="error" text={error} /> : null}

      <Card>
        <View style={styles.rowBetween}>
          <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
            {t('bulkOverviewToday')} ({data ? formatBusinessDate(data.todayIst) : '—'})
          </Text>
          <View style={styles.badge}>
            <Text style={textStyle('label-sm', lang, colors['on-success-container'])}>
              {formatInr(data?.today.totalAmountPaise ?? 0)}
            </Text>
          </View>
        </View>
        <Text style={textStyle('headline-md', lang, colors['on-surface'])}>
          {loading ? '—' : formatLitres(data?.today.totalMl ?? 0)}
        </Text>
        {(data?.today.entryCount ?? 0) === 0 ? (
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('bulkOverviewNoEntriesDay')}
          </Text>
        ) : (
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('morning')}: {formatLitres(data?.today.morningMl ?? 0)} · {t('evening')}:{' '}
            {formatLitres(data?.today.eveningMl ?? 0)} · {data?.today.entryCount ?? 0}{' '}
            {t('farmerSupplyEntriesCount')}
          </Text>
        )}
      </Card>

      <Card variant="cream">
        <View style={styles.rowBetween}>
          <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
            {t('bulkOverviewMonth')} ({formatMonthLabel(month)})
          </Text>
          <View style={[styles.badge, { backgroundColor: colors['secondary-container'] }]}>
            <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>
              {formatInr(data?.monthSummary.totalAmountPaise ?? 0)}
            </Text>
          </View>
        </View>
        <Text style={textStyle('headline-md', lang, colors.primary)}>
          {loading ? '—' : formatLitres(data?.monthSummary.totalMl ?? 0)}
        </Text>
        <View style={styles.splitRow}>
          <View style={[styles.pill, { backgroundColor: colors['success-container'] }]}>
            <Text style={textStyle('label-sm', lang, colors['on-success-container'])}>
              {t('bulkOverviewReceived')}
            </Text>
            <Text style={textStyle('label-md', lang, colors['on-success-container'])}>
              {formatInr(data?.monthSummary.receivedPaise ?? 0)}
            </Text>
          </View>
          <View style={[styles.pill, { backgroundColor: colors['warning-container'] }]}>
            <Text style={textStyle('label-sm', lang, colors['on-warning-container'])}>
              {t('bulkOverviewDue')}
            </Text>
            <Text style={textStyle('label-md', lang, colors['on-warning-container'])}>
              {formatInr(data?.monthSummary.duePaise ?? 0)}
            </Text>
          </View>
        </View>
        <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
          {t('morning')}: {formatLitres(data?.monthSummary.morningMl ?? 0)} · {t('evening')}:{' '}
          {formatLitres(data?.monthSummary.eveningMl ?? 0)}
        </Text>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing['gutter-sm'], marginTop: spacing['gutter-xs'] },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    backgroundColor: colors['success-container'],
  },
  splitRow: { flexDirection: 'row', gap: spacing['gutter-sm'] },
  pill: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
