import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatInr,
  formatMonthLabel,
  type ProfitTrendResponse,
} from '@raithupaladairy/shared';
import { useLanguage } from '../i18n/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';
import { colors, spacing, textStyle } from '../theme/tokens';
import { Card } from './UIPrimitives';

export default function ProfitTrendCard({ month }: { month: string }) {
  const { lang } = useLanguage();
  const [data, setData] = useState<ProfitTrendResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<ProfitTrendResponse>(
        `/admin/profit-trend?month=${encodeURIComponent(month)}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load trend');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  const maxVal = Math.max(
    1,
    ...(data?.points ?? []).flatMap((p) => [p.incomePaise, p.outflowPaise]),
  );

  return (
    <Card style={{ gap: spacing['gutter-sm'] }}>
      <View style={styles.headerRow}>
        <MaterialIcons name="bar-chart" size={20} color={colors.primary} />
        <Text style={[textStyle('title-md', lang, colors['on-surface']), { flex: 1 }]}>
          6-Month Profit Trend
        </Text>
      </View>

      {error ? (
        <Text style={textStyle('body-md', lang, colors.error)}>{error}</Text>
      ) : loading && !data ? (
        <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
          Loading trend...
        </Text>
      ) : data ? (
        <>
          <View style={styles.chartRow}>
            {data.points.map((p) => {
              const incH = p.incomePaise > 0 ? Math.max(4, Math.round((p.incomePaise / maxVal) * 90)) : 0;
              const outH = p.outflowPaise > 0 ? Math.max(4, Math.round((p.outflowPaise / maxVal) * 90)) : 0;
              return (
                <View key={p.month} style={styles.barCol}>
                  <View style={styles.barPair}>
                    <View style={[styles.bar, { height: incH, backgroundColor: colors.primary }]} />
                    <View style={[styles.bar, { height: outH, backgroundColor: colors.error }]} />
                  </View>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    {formatMonthLabel(p.month).split(' ')[0]?.slice(0, 3)}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: colors.primary }]} />
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Income</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: colors.error }]} />
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Outflow</Text>
            </View>
          </View>

          {data.points.map((p, idx) => (
            <View key={p.month} style={[styles.row, idx > 0 && styles.borderTop]}>
              <Text style={[textStyle('label-sm', lang, colors['on-surface']), { flex: 1.3 }]}>
                {formatMonthLabel(p.month)}
              </Text>
              <Text style={[textStyle('label-sm', lang, colors.primary), styles.num]}>
                {formatInr(p.incomePaise)}
              </Text>
              <Text style={[textStyle('label-sm', lang, colors.error), styles.num]}>
                {formatInr(p.outflowPaise)}
              </Text>
              <Text
                style={[
                  textStyle(
                    'label-sm',
                    lang,
                    p.profitPaise >= 0 ? colors['on-success-container'] : colors.error,
                  ),
                  styles.num,
                ]}
              >
                {p.profitPaise < 0 ? '-' : ''}
                {formatInr(Math.abs(p.profitPaise))}
              </Text>
            </View>
          ))}
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 118,
    paddingTop: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  barPair: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 92 },
  bar: { width: 10, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  legendRow: { flexDirection: 'row', gap: 14, paddingBottom: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 2 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  borderTop: { borderTopWidth: 1, borderTopColor: colors['outline-variant'] },
  num: { flex: 1, textAlign: 'right' },
});
