import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import {
  formatBusinessDate,
  formatInr,
  formatMonthLabel,
  getIstMonth,
  type BuffaloWorkerSummaryResponse,
  type PaymentMethod,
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
import { colors, spacing, textStyle } from '../../theme/tokens';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank Transfer',
  other: 'Other',
};

export default function BuffaloSalaryScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [summary, setSummary] = useState<BuffaloWorkerSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const res = await apiFetch<BuffaloWorkerSummaryResponse>(
        `/buffalo-workers/${user.id}/summary?month=${encodeURIComponent(month)}`,
      );
      setSummary(res);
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
      <AppHeader title={t('tabSalary')} userName={user?.name} showBell />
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
          <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
            {t('monthlySalary')} · {formatMonthLabel(month)}
          </Text>
          <Text style={textStyle('headline-lg', lang, colors['on-success-container'])}>
            {loading ? '—' : formatInr(summary?.monthlySalaryPaise ?? 0)}
          </Text>
          <View style={styles.summaryRow}>
            <View>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('paidLabel')}
              </Text>
              <Text style={textStyle('title-md', lang, colors['on-success-container'])}>
                {formatInr(summary?.paidPaise ?? 0)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('remainingLabel')}
              </Text>
              <Text
                style={textStyle(
                  'title-md',
                  lang,
                  (summary?.remainingPaise ?? 0) > 0
                    ? colors.error
                    : colors['on-success-container'],
                )}
              >
                {formatInr(summary?.remainingPaise ?? 0)}
              </Text>
            </View>
          </View>
        </Card>

        {error ? <Banner tone="error" text={error} /> : null}

        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('commonLoading')}
            </Text>
          </Card>
        ) : (summary?.payments.length ?? 0) === 0 ? (
          <Card>
            <EmptyState icon="payments" title={t('noWorkerPayments')} />
          </Card>
        ) : (
          summary!.payments.map((p) => (
            <Card key={p.id}>
              <View style={styles.rowBetween}>
                <View style={{ gap: 2 }}>
                  <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                    {formatBusinessDate(p.paidOn)} · {METHOD_LABELS[p.method]}
                  </Text>
                  {p.reference ? (
                    <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                      Ref: {p.reference}
                    </Text>
                  ) : null}
                </View>
                <Text style={textStyle('title-md', lang, colors['on-success-container'])}>
                  {formatInr(p.amountPaise)}
                </Text>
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
    justifyContent: 'space-between',
    marginTop: 6,
    paddingTop: spacing['gutter-xs'],
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
});
