import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatBusinessDate,
  formatIstDateTime,
  formatLitres,
  getIstMonth,
  type BuffaloWorkerSummaryResponse,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import {
  Banner,
  Card,
  EmptyState,
  ScrollScreen,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';

export default function BuffaloLogScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const month = getIstMonth();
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
    void load();
  }, [load]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader title={t('tabLog')} userName={user?.name} showBell />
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
          <View style={styles.rowBetween}>
            <View>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('todaysLog')}
              </Text>
              <Text style={textStyle('headline-sm', lang, colors['on-success-container'])}>
                {summary ? formatBusinessDate(summary.todayIst) : '—'}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('monthLabel')} · {t('entriesLabel')}
              </Text>
              <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                {summary?.entriesCount ?? 0} · {formatLitres(summary?.totalMl ?? 0)}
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
        ) : (summary?.todayProduction.length ?? 0) === 0 ? (
          <Card>
            <EmptyState icon="history" title={t('noProductionToday')} />
          </Card>
        ) : (
          summary!.todayProduction.map((entry) => (
            <Card key={entry.id}>
              <View style={styles.rowBetween}>
                <View style={styles.left}>
                  <View style={styles.iconBox}>
                    <MaterialIcons
                      name={entry.session === 'morning' ? 'wb-sunny' : 'dark-mode'}
                      size={18}
                      color={colors['on-accent-container']}
                    />
                  </View>
                  <View>
                    <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                      {entry.buffaloName}
                    </Text>
                    <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                      {entry.session === 'morning' ? t('morning') : t('evening')} ·{' '}
                      {formatIstDateTime(entry.createdAt)}
                    </Text>
                  </View>
                </View>
                <Text style={textStyle('title-md', lang, colors['on-success-container'])}>
                  {formatLitres(entry.quantityMl)}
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
    flex: 1,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.md,
    backgroundColor: colors['accent-container'],
    alignItems: 'center',
    justifyContent: 'center',
  },
});
