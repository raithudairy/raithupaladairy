import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import {
  formatBusinessDate,
  formatInr,
  formatMonthLabel,
  getIstMonth,
  type PaymentMethod,
  type WorkerPaymentsResponse,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import DeliveryCollectionsCard from '../../components/DeliveryCollectionsCard';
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

export default function DeliveryPaymentsScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [data, setData] = useState<WorkerPaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const res = await apiFetch<WorkerPaymentsResponse>(
        `/workers/${user.id}/payments?month=${encodeURIComponent(month)}`,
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
      <AppHeader title={t('tabPayments')} userName={user?.name} showBell />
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
            {t('amountReceived')} · {formatMonthLabel(month)}
          </Text>
          <Text style={textStyle('headline-lg', lang, colors['on-success-container'])}>
            {loading ? '—' : formatInr(data?.totalPaidPaise ?? 0)}
          </Text>
        </Card>

        <DeliveryCollectionsCard mode="delivery" month={month} />

        {error ? <Banner tone="error" text={error} /> : null}

        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('commonLoading')}
            </Text>
          </Card>
        ) : (data?.payments.length ?? 0) === 0 ? (
          <Card>
            <EmptyState icon="payments" title={t('noWorkerPayments')} />
          </Card>
        ) : (
          data!.payments.map((p) => (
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
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
});
