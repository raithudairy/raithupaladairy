import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatBusinessDate,
  formatLitres,
  getIstDate,
  type MilkSession,
  type MinimalBuffaloDTO,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import {
  Banner,
  Card,
  EmptyState,
  PrimaryButton,
  ScrollScreen,
  StatusChip,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import {
  borderRadius,
  colors,
  spacing,
  textStyle,
  touchTargetMin,
  type StatusKey,
} from '../../theme/tokens';

const QUICK_AMOUNTS_ML = [2000, 2500, 3000, 3500, 4000, 4500, 5000] as const;

function mapBuffaloStatus(status: MinimalBuffaloDTO['status']): StatusKey {
  if (status === 'milk_giving') return 'Milk-giving';
  if (status === 'pregnant') return 'Pregnant';
  return 'Dry';
}

export default function BuffaloMilkingScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [session, setSession] = useState<MilkSession>('morning');
  const [buffaloes, setBuffaloes] = useState<MinimalBuffaloDTO[]>([]);
  const [selectedQty, setSelectedQty] = useState<Record<string, number>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ buffaloes: MinimalBuffaloDTO[] }>('/buffaloes?state=active');
      setBuffaloes(res.buffaloes);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : t('offlineHint'),
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (b: MinimalBuffaloDTO) => {
    const quantityMl = selectedQty[b.id] ?? 3000;
    setSavingId(b.id);
    setToast(null);
    try {
      await apiFetch(`/buffaloes/${b.id}/production`, {
        method: 'POST',
        body: JSON.stringify({ session, quantityMl }),
      });
      setToast({
        tone: 'success',
        text: `${t('savedLabel')}: ${formatLitres(quantityMl)} (${session === 'morning' ? t('morning') : t('evening')}) · ${b.name}`,
      });
      await load();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Could not save production.',
      });
    } finally {
      setSavingId(null);
    }
  };

  const todayMorning = buffaloes.reduce((sum, b) => sum + (b.todayMorningMl ?? 0), 0);
  const todayEvening = buffaloes.reduce((sum, b) => sum + (b.todayEveningMl ?? 0), 0);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title={t('tabMilking')}
        userName={user?.name}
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
        <Card variant="cream">
          <View style={styles.rowBetween}>
            <View>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {formatBusinessDate(getIstDate())} · {t('activeBuffaloes')} ({buffaloes.length})
              </Text>
              <Text style={textStyle('headline-sm', lang, colors['on-success-container'])}>
                {formatLitres(todayMorning + todayEvening)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('morning')}: {formatLitres(todayMorning)}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('evening')}: {formatLitres(todayEvening)}
              </Text>
            </View>
          </View>
        </Card>

        <View style={styles.sessionToggle}>
          {(['morning', 'evening'] as MilkSession[]).map((s) => (
            <Pressable
              key={s}
              onPress={() => setSession(s)}
              style={[styles.toggleOption, session === s && styles.toggleActive]}
            >
              <MaterialIcons
                name={s === 'morning' ? 'wb-sunny' : 'dark-mode'}
                size={18}
                color={session === s ? colors['on-primary'] : colors['on-surface']}
              />
              <Text
                style={textStyle(
                  'label-md',
                  lang,
                  session === s ? colors['on-primary'] : colors['on-surface'],
                )}
              >
                {s === 'morning' ? t('morning') : t('evening')}
              </Text>
            </Pressable>
          ))}
        </View>

        {toast ? (
          <Banner
            tone={toast.tone}
            text={toast.text}
            icon={toast.tone === 'success' ? 'check-circle' : 'error-outline'}
          />
        ) : null}

        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('commonLoading')}
            </Text>
          </Card>
        ) : buffaloes.length === 0 ? (
          <Card>
            <EmptyState icon="agriculture" title="No active buffaloes found." />
          </Card>
        ) : (
          buffaloes.map((b) => {
            const existing = session === 'morning' ? b.todayMorningMl : b.todayEveningMl;
            const alreadySaved = existing !== null && existing > 0;
            const chosenQty = selectedQty[b.id] ?? 3000;

            return (
              <Card key={b.id}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                      {b.name}
                    </Text>
                    <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                      {b.breed}
                    </Text>
                  </View>
                  <StatusChip status={mapBuffaloStatus(b.status)} />
                </View>

                {alreadySaved ? (
                  <View style={styles.savedBox}>
                    <MaterialIcons
                      name="check-circle"
                      size={20}
                      color={colors['on-success-container']}
                    />
                    <Text style={textStyle('label-lg', lang, colors['on-success-container'])}>
                      {t('recordedToday')}: {formatLitres(existing!)} (
                      {session === 'morning' ? t('morning') : t('evening')})
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.qtyRow}>
                      {QUICK_AMOUNTS_ML.map((ml) => {
                        const active = chosenQty === ml;
                        return (
                          <Pressable
                            key={ml}
                            onPress={() => setSelectedQty((prev) => ({ ...prev, [b.id]: ml }))}
                            style={[styles.qtyChip, active && styles.qtyChipActive]}
                          >
                            <Text
                              style={textStyle(
                                'label-sm',
                                lang,
                                active ? colors['on-primary'] : colors['on-surface'],
                              )}
                            >
                              {formatLitres(ml)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <PrimaryButton
                      label={`${t('saveProduction')} ${formatLitres(chosenQty)}`}
                      onPress={() => void handleSave(b)}
                      loading={savingId === b.id}
                    />
                  </>
                )}
              </Card>
            );
          })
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
  sessionToggle: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
    backgroundColor: colors['surface-container'],
    padding: 4,
    borderRadius: borderRadius.md,
  },
  toggleOption: {
    flex: 1,
    minHeight: 44,
    borderRadius: borderRadius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  toggleActive: {
    backgroundColor: colors.primary,
  },
  savedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors['success-container'],
    borderRadius: borderRadius.md,
    padding: spacing['gutter-sm'] + 4,
  },
  qtyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  qtyChip: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    justifyContent: 'center',
  },
  qtyChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
});
