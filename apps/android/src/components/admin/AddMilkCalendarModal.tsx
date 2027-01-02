import { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  formatLitres,
  formatMonthLabel,
  getIstDate,
  shiftMonth,
  type CustomerMilkEntriesResponse,
  type MilkSession,
} from '@raithupaladairy/shared';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import {
  ADDITIVE_MILK_BUTTONS_ML,
  buildMonthCalendarCells,
  toggleSelectedDate,
} from '../../lib/calendar';
import { borderRadius, colors, spacing, textStyle, touchTargetMin } from '../../theme/tokens';
import { Banner, PrimaryButton, TextField } from '../UIPrimitives';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

export default function AddMilkCalendarModal({
  visible,
  customerId,
  initialMonth,
  isBulk = false,
  onClose,
  onSaved,
}: {
  visible: boolean;
  customerId: string;
  initialMonth: string;
  isBulk?: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { lang, t } = useLanguage();
  const insets = useSafeAreaInsets();
  const todayIst = getIstDate();

  const [session, setSession] = useState<MilkSession>('morning');
  const [quantityMl, setQuantityMl] = useState(0);
  const [bulkLitresInput, setBulkLitresInput] = useState('');
  const [calMonth, setCalMonth] = useState(initialMonth);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [takenBySession, setTakenBySession] = useState<{
    morning: Map<string, number>;
    evening: Map<string, number>;
  }>({
    morning: new Map(),
    evening: new Map(),
  });
  const [loadingTaken, setLoadingTaken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMonthEntries = useCallback(async (targetMonth: string) => {
    setLoadingTaken(true);
    try {
      const res = await apiFetch<CustomerMilkEntriesResponse>(
        `/customers/${customerId}/milk-entries?month=${encodeURIComponent(targetMonth)}`,
      );
      const morning = new Map<string, number>();
      const evening = new Map<string, number>();
      for (const e of res.entries) {
        if (e.session === 'morning') morning.set(e.date, (morning.get(e.date) ?? 0) + e.quantityMl);
        else evening.set(e.date, (evening.get(e.date) ?? 0) + e.quantityMl);
      }
      setTakenBySession({ morning, evening });
    } catch {
      // Keep empty set if offline
    } finally {
      setLoadingTaken(false);
    }
  }, [customerId]);

  useEffect(() => {
    if (!visible) return;
    setCalMonth(initialMonth);
    setSelectedDates([]);
    setQuantityMl(0);
    setBulkLitresInput('');
    setSession('morning');
    setError(null);
    void loadMonthEntries(initialMonth);
  }, [visible, initialMonth, loadMonthEntries]);

  const handleShiftMonth = (delta: number) => {
    const next = shiftMonth(calMonth, delta);
    setCalMonth(next);
    setSelectedDates([]);
    void loadMonthEntries(next);
  };

  const handleSessionChange = (next: MilkSession) => {
    setSession(next);
    // Drop any selected date already taken in the newly selected session
    const taken = next === 'morning' ? takenBySession.morning : takenBySession.evening;
    setSelectedDates((prev) => prev.filter((d) => !taken.has(d)));
  };

  const cells = useMemo(() => buildMonthCalendarCells(calMonth, todayIst), [calMonth, todayIst]);
  const takenMap = session === 'morning' ? takenBySession.morning : takenBySession.evening;

  const handleSubmit = async () => {
    setError(null);
    const effectiveQuantityMl = isBulk
      ? Math.round(Number(bulkLitresInput) * 1000)
      : quantityMl;
    if (!Number.isFinite(effectiveQuantityMl) || effectiveQuantityMl <= 0) {
      setError(isBulk ? t('enterValidLitresMsg') : 'Build a quantity greater than 0 L.');
      return;
    }
    if (selectedDates.length === 0) {
      setError('Select at least one day on the calendar.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/customers/${customerId}/milk-entries/bulk`, {
        method: 'POST',
        body: JSON.stringify({
          session,
          quantityMl: effectiveQuantityMl,
          dates: selectedDates,
        }),
      });
      onSaved(
        `Added ${formatLitres(effectiveQuantityMl)} (${session}) for ${selectedDates.length} day${selectedDates.length === 1 ? '' : 's'}.`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save milk entries.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={styles.backdrop}>
          <View
            style={[
              styles.sheet,
              { paddingBottom: Math.max(insets.bottom, 24) + spacing['gutter-md'] },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                Add Milk Entry
              </Text>
              <Pressable onPress={onClose} style={styles.closeBtn}>
                <MaterialIcons name="close" size={22} color={colors['on-surface']} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.body}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
            {error ? <Banner tone="error" text={error} /> : null}

            {/* Session selector */}
            <View style={styles.sessionToggle}>
              {(['morning', 'evening'] as MilkSession[]).map((s) => (
                <Pressable
                  key={s}
                  onPress={() => handleSessionChange(s)}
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
                    {s === 'morning' ? 'Morning' : 'Evening'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Multi-day calendar with month arrows */}
            <View style={styles.calBox}>
              <View style={styles.rowBetween}>
                <Pressable onPress={() => handleShiftMonth(-1)} style={styles.calArrow}>
                  <MaterialIcons name="chevron-left" size={24} color={colors['on-surface']} />
                </Pressable>
                <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                  {formatMonthLabel(calMonth)}
                  {loadingTaken ? ' …' : ''}
                </Text>
                <Pressable onPress={() => handleShiftMonth(1)} style={styles.calArrow}>
                  <MaterialIcons name="chevron-right" size={24} color={colors['on-surface']} />
                </Pressable>
              </View>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                <Pressable
                  onPress={() => {
                    const avail = cells
                      .filter((c) => c.date && !c.isFuture && !takenMap.has(c.date))
                      .map((c) => c.date!);
                    setSelectedDates(avail);
                  }}
                  style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors['secondary-container'] }}
                >
                  <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>All Past Days</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    const avail = cells
                      .filter((c) => c.date && !c.isFuture && !takenMap.has(c.date))
                      .map((c) => c.date!);
                    setSelectedDates(avail.filter((_, idx) => idx % 2 === 0));
                  }}
                  style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors['secondary-container'] }}
                >
                  <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>Alternate Days</Text>
                </Pressable>
                <Pressable
                  onPress={() => setSelectedDates([])}
                  style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors['surface-container'], borderWidth: 1, borderColor: colors['outline-variant'] }}
                >
                  <Text style={textStyle('label-sm', lang, colors.error)}>Clear</Text>
                </Pressable>
              </View>

              <View style={styles.weekRow}>
                {WEEKDAYS.map((w) => (
                  <Text
                    key={w}
                    style={[
                      textStyle('label-sm', lang, colors['on-surface-variant']),
                      styles.weekCell,
                    ]}
                  >
                    {w}
                  </Text>
                ))}
              </View>

              <View style={styles.calGrid}>
                {cells.map((cell, idx) => {
                  if (!cell.date || cell.day === null) {
                    return <View key={`empty-${idx}`} style={styles.dayCell} />;
                  }
                  const takenMl = takenMap.get(cell.date);
                  const taken = takenMl !== undefined;
                  const isSelected = selectedDates.includes(cell.date);
                  const disabled = cell.isFuture || taken;

                  return (
                    <Pressable
                      key={cell.date}
                      disabled={disabled}
                      onPress={() => setSelectedDates((prev) => toggleSelectedDate(prev, cell.date!))}
                      style={[
                        styles.dayCell,
                        styles.dayBtn,
                        taken && styles.dayTaken,
                        cell.isFuture && styles.dayFuture,
                        isSelected && styles.daySelected,
                      ]}
                    >
                      <Text
                        style={textStyle(
                          'label-md',
                          lang,
                          isSelected
                            ? colors['on-primary']
                            : taken
                              ? colors['on-success-container']
                              : cell.isFuture
                                ? colors.outline
                                : colors['on-surface'],
                        )}
                      >
                        {cell.day}
                      </Text>
                      {taken ? (
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 9,
                            color: colors['on-success-container'],
                            fontWeight: '600',
                            marginTop: -2,
                          }}
                        >
                          {formatLitres(takenMl)}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.legendRow}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    Selected ({selectedDates.length})
                  </Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: colors['success-container'] }]} />
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    Recorded
                  </Text>
                </View>
              </View>
            </View>

            {/* Quantity Input (direct litres for Bulk, additive builder for Regular) */}
            {isBulk ? (
              <TextField
                label={t('litresInputLabel')}
                value={bulkLitresInput}
                onChangeText={setBulkLitresInput}
                placeholder={t('litresInputPlaceholder')}
                keyboardType="decimal-pad"
              />
            ) : (
            <View style={styles.qtyBox}>
              <View style={styles.rowBetween}>
                <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
                  Quantity (tap to add)
                </Text>
                <Pressable onPress={() => setQuantityMl(0)}>
                  <Text style={textStyle('label-sm', lang, colors.error)}>Clear</Text>
                </Pressable>
              </View>
              <Text style={textStyle('headline-md', lang, colors['on-surface'])}>
                {quantityMl > 0 ? formatLitres(quantityMl) : '0 L'}
              </Text>
              <View style={styles.qtyRow}>
                {ADDITIVE_MILK_BUTTONS_ML.map((ml) => (
                  <Pressable
                    key={ml}
                    onPress={() => setQuantityMl((prev) => prev + ml)}
                    style={styles.qtyBtn}
                  >
                    <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                      + {formatLitres(ml)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            )}
          </ScrollView>

          <View style={styles.actions}>
            <PrimaryButton label="Cancel" variant="outline" onPress={onClose} style={{ flex: 1 }} />
            <PrimaryButton
              label={`Save (${selectedDates.length})`}
              onPress={() => void handleSubmit()}
              loading={saving}
              style={{ flex: 1 }}
            />
          </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(47, 79, 47, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors['surface-container-lowest'],
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    paddingHorizontal: spacing['gutter-lg'],
    paddingTop: spacing['gutter-lg'],
    gap: spacing['gutter-sm'],
    maxHeight: '86%',
  },
  body: {
    gap: spacing['gutter-md'],
    paddingBottom: spacing['gutter-sm'],
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  closeBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionToggle: {
    flexDirection: 'row',
    backgroundColor: colors['surface-container'],
    borderRadius: borderRadius.md,
    padding: 4,
    gap: 4,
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
  qtyBox: {
    backgroundColor: colors['surface-container'],
    borderRadius: borderRadius.md,
    padding: spacing['gutter-md'],
    gap: spacing['gutter-xs'],
  },
  qtyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  qtyBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    justifyContent: 'center',
  },
  calBox: {
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    borderRadius: borderRadius.md,
    padding: spacing['gutter-sm'],
    gap: spacing['gutter-xs'],
  },
  calArrow: {
    width: touchTargetMin - 4,
    height: touchTargetMin - 4,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors['surface-container'],
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekCell: {
    width: '14.285%',
    textAlign: 'center',
    paddingVertical: 4,
  },
  calGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.285%',
    aspectRatio: 1,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBtn: {
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-low'],
  },
  dayTaken: {
    backgroundColor: colors['success-container'],
  },
  dayFuture: {
    backgroundColor: 'transparent',
    opacity: 0.45,
  },
  daySelected: {
    backgroundColor: colors.primary,
  },
  legendRow: {
    flexDirection: 'row',
    gap: spacing['gutter-md'],
    paddingTop: 6,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 12,
    height: 12,
    borderRadius: borderRadius.full,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
    paddingTop: spacing['gutter-xs'],
  },
});
