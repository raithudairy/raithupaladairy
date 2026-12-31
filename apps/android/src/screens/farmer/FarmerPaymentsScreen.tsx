import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import {
  formatBusinessDate,
  formatInr,
  formatMonthLabel,
  getIstMonth,
  type FarmerPaymentsResponse,
  type PaymentMethod,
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
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { downloadAndSharePdf } from '../../lib/pdf';
import { colors, spacing, textStyle } from '../../theme/tokens';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank Transfer',
  other: 'Other',
};

export default function FarmerPaymentsScreen() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { lang, t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [data, setData] = useState<FarmerPaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharingPdf, setSharingPdf] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const res = await apiFetch<FarmerPaymentsResponse>(`/farmers/${user.id}/payments`);
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('offlineHint'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, t]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const monthSummary = data?.monthSummaries.find((m) => m.month === month);
  const monthPayments = (data?.payments ?? []).filter((p) => p.month === month);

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
            {formatMonthLabel(month)}
          </Text>
          <View style={styles.summaryGrid}>
            <View style={styles.summaryItem}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('earned')}
              </Text>
              <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                {formatInr(monthSummary?.earnedPaise ?? 0)}
              </Text>
            </View>
            <View style={styles.summaryItem}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('amountReceived')}
              </Text>
              <Text style={textStyle('title-md', lang, colors['on-success-container'])}>
                {formatInr(monthSummary?.paidPaise ?? 0)}
              </Text>
            </View>
            <View style={styles.summaryItem}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('remainingBalance')}
              </Text>
              <Text
                style={textStyle(
                  'title-md',
                  lang,
                  (monthSummary?.remainingPaise ?? 0) > 0
                    ? colors.error
                    : colors['on-success-container'],
                )}
              >
                {formatInr(monthSummary?.remainingPaise ?? 0)}
              </Text>
            </View>
          </View>
          {user ? (
            <PrimaryButton
              label="Download Statement PDF"
              icon="picture-as-pdf"
              variant="outline"
              loading={sharingPdf}
              onPress={async () => {
                setSharingPdf(true);
                try {
                  await downloadAndSharePdf(
                    `/farmers/${user.id}/slip/pdf?month=${encodeURIComponent(month)}`,
                    `${user.name}-Slip-${formatMonthLabel(month, true)}.pdf`,
                  );
                } catch (err) {
                  showToast(
                    err instanceof Error ? err.message : 'Could not share statement PDF.',
                    'error',
                  );
                } finally {
                  setSharingPdf(false);
                }
              }}
              style={{ marginTop: 8 }}
            />
          ) : null}
        </Card>

        {error ? <Banner tone="error" text={error} /> : null}

        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('commonLoading')}
            </Text>
          </Card>
        ) : monthPayments.length === 0 ? (
          <Card>
            <EmptyState icon="payments" title={t('noWorkerPayments')} />
          </Card>
        ) : (
          monthPayments.map((p) => (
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
  summaryGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
    marginTop: 4,
  },
  summaryItem: {
    flex: 1,
    gap: 2,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
});
