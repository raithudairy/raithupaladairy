import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatBusinessDate,
  formatMonthLabel,
  getIstDate,
  shiftMonth,
} from '@raithupaladairy/shared';
import { useLanguage } from '../i18n/LanguageContext';
import { buildMonthCalendarCells } from '../lib/calendar';
import { borderRadius, colors, spacing, textStyle, touchTargetMin } from '../theme/tokens';
import { triggerSmoothLayout } from './MotionPrimitives';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

export default function DatePickerField({
  label,
  value,
  onChange,
  maxDate,
}: {
  label: string;
  value: string;
  onChange: (nextDate: string) => void;
  /** Defaults to today (IST) */
  maxDate?: string;
}) {
  const { lang, t } = useLanguage();
  const todayIst = maxDate ?? getIstDate();
  const currentMonth = todayIst.slice(0, 7);

  const [open, setOpen] = useState(false);
  const [calMonth, setCalMonth] = useState(() =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.slice(0, 7) : currentMonth,
  );

  const handleToggle = () => {
    if (!open && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      setCalMonth(value.slice(0, 7));
    }
    triggerSmoothLayout();
    setOpen((prev) => !prev);
  };

  const cells = useMemo(() => buildMonthCalendarCells(calMonth, todayIst), [calMonth, todayIst]);
  const isToday = value === todayIst;
  const displayValue = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${formatBusinessDate(value)}${isToday ? ` (${t('farmerSupplyTodayBtn')})` : ''}`
    : formatBusinessDate(todayIst);

  return (
    <View style={styles.wrap}>
      <Text style={textStyle('label-md', lang, colors['on-surface'])}>{label}</Text>

      <Pressable
        onPress={handleToggle}
        style={[styles.trigger, open && styles.triggerOpen]}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${displayValue}`}
      >
        <Text style={textStyle('body-lg', lang, colors['on-surface'])}>{displayValue}</Text>
        <View style={styles.iconBox}>
          <MaterialIcons
            name={open ? 'expand-less' : 'calendar-today'}
            size={20}
            color={colors.primary}
          />
        </View>
      </Pressable>

      {open ? (
        <View style={styles.calendarBox}>
          {/* Month stepper */}
          <View style={styles.headerRow}>
            <Pressable
              onPress={() => setCalMonth((m) => shiftMonth(m, -1))}
              style={styles.navBtn}
              accessibilityLabel="Previous month"
            >
              <MaterialIcons name="chevron-left" size={22} color={colors['on-surface']} />
            </Pressable>
            <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
              {formatMonthLabel(calMonth)}
            </Text>
            <Pressable
              onPress={() =>
                setCalMonth((m) => {
                  const next = shiftMonth(m, 1);
                  return next <= currentMonth ? next : m;
                })
              }
              disabled={calMonth >= currentMonth}
              style={[styles.navBtn, calMonth >= currentMonth && { opacity: 0.35 }]}
              accessibilityLabel="Next month"
            >
              <MaterialIcons name="chevron-right" size={22} color={colors['on-surface']} />
            </Pressable>
          </View>

          {/* Weekday row */}
          <View style={styles.weekRow}>
            {WEEKDAYS.map((wd) => (
              <Text
                key={wd}
                style={[styles.weekLabel, textStyle('label-sm', lang, colors['on-surface-variant'])]}
              >
                {wd}
              </Text>
            ))}
          </View>

          {/* Days grid */}
          <View style={styles.grid}>
            {cells.map((cell, idx) => {
              if (!cell.date || cell.day === null) {
                return <View key={`blank-${idx}`} style={styles.cellSlot} />;
              }
              const selected = cell.date === value;
              const isCellToday = cell.date === todayIst;
              return (
                <View key={cell.date} style={styles.cellSlot}>
                  <Pressable
                    disabled={cell.isFuture}
                    onPress={() => {
                      onChange(cell.date!);
                      setOpen(false);
                    }}
                    style={[
                      styles.dayBtn,
                      isCellToday && !selected && styles.dayToday,
                      selected && styles.daySelected,
                      cell.isFuture && styles.dayDisabled,
                    ]}
                  >
                    <Text
                      style={textStyle(
                        'label-md',
                        lang,
                        selected
                          ? colors['on-primary']
                          : cell.isFuture
                            ? colors.outline
                            : colors['on-surface'],
                      )}
                    >
                      {cell.day}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>

          {/* Quick Today button */}
          <Pressable
            onPress={() => {
              onChange(todayIst);
              setCalMonth(currentMonth);
              setOpen(false);
            }}
            style={styles.todayChip}
          >
            <MaterialIcons name="today" size={16} color={colors.primary} />
            <Text style={textStyle('label-sm', lang, colors.primary)}>
              {t('farmerSupplyGoToTodayBtn')}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  trigger: {
    minHeight: touchTargetMin,
    paddingHorizontal: spacing['gutter-md'],
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-lowest'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  triggerOpen: {
    borderColor: colors.primary,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: borderRadius.full,
    backgroundColor: colors['success-container'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarBox: {
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-lowest'],
    padding: spacing['gutter-sm'],
    gap: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBtn: {
    width: 34,
    height: 34,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekLabel: {
    width: `${100 / 7}%`,
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cellSlot: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    padding: 2,
  },
  dayBtn: {
    flex: 1,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayToday: {
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors['success-container'],
  },
  daySelected: {
    backgroundColor: colors.primary,
  },
  dayDisabled: {
    opacity: 0.35,
  },
  todayChip: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors['success-container'],
  },
});
