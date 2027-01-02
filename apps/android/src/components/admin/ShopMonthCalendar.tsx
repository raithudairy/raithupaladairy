import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { formatMonthLabel } from '@raithupaladairy/shared';
import { useLanguage } from '../../i18n/LanguageContext';
import { buildMonthCalendarCells } from '../../lib/calendar';
import { borderRadius, colors, spacing, textStyle } from '../../theme/tokens';
import { Card } from '../UIPrimitives';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

export interface CalendarDayMeta {
  primary: string;
  secondary?: string;
  hasData: boolean;
}

export default function ShopMonthCalendar({
  month,
  todayIst,
  title,
  getDayMeta,
  onSelectDate,
}: {
  month: string;
  todayIst: string;
  title: string;
  getDayMeta: (date: string) => CalendarDayMeta;
  onSelectDate: (date: string) => void;
}) {
  const { lang } = useLanguage();
  const cells = buildMonthCalendarCells(month, todayIst);

  return (
    <Card style={{ gap: spacing['gutter-sm'] }}>
      <View style={styles.headerRow}>
        <MaterialIcons name="calendar-month" size={20} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            {title} · {formatMonthLabel(month)}
          </Text>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            Tap any day to view or add sales for that date
          </Text>
        </View>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS.map((wd) => (
          <Text
            key={wd}
            style={[textStyle('label-sm', lang, colors['on-surface-variant']), styles.weekLabel]}
          >
            {wd}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((cell, idx) => {
          if (!cell || !cell.date) {
            return <View key={`blank-${idx}`} style={styles.cellWrap} />;
          }
          const cellDate = cell.date;
          const isFuture = cellDate > todayIst;
          const isToday = cellDate === todayIst;
          const meta = getDayMeta(cellDate);
          return (
            <View key={cellDate} style={styles.cellWrap}>
              <Pressable
                disabled={isFuture}
                onPress={() => onSelectDate(cellDate)}
                style={[
                  styles.cell,
                  isFuture
                    ? styles.cellFuture
                    : meta.hasData
                      ? styles.cellFilled
                      : styles.cellEmpty,
                  isToday && styles.cellToday,
                ]}
              >
                <Text style={styles.dayNum}>{cell.day}</Text>
                {!isFuture && meta.hasData ? (
                  <>
                    <Text style={styles.metaPrimary} numberOfLines={1}>
                      {meta.primary}
                    </Text>
                    {meta.secondary ? (
                      <Text style={styles.metaSecondary} numberOfLines={1}>
                        {meta.secondary}
                      </Text>
                    ) : null}
                  </>
                ) : !isFuture ? (
                  <Text style={styles.dash}>—</Text>
                ) : null}
              </Pressable>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  weekRow: { flexDirection: 'row' },
  weekLabel: { flex: 1, textAlign: 'center', paddingVertical: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cellWrap: { width: '14.2857%', padding: 2 },
  cell: {
    minHeight: 58,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 1,
    gap: 1,
  },
  cellFuture: {
    backgroundColor: colors['surface-container-low'],
    borderColor: colors['outline-variant'],
    opacity: 0.35,
  },
  cellEmpty: {
    backgroundColor: colors['surface-container-low'],
    borderColor: colors['outline-variant'],
  },
  cellFilled: {
    backgroundColor: colors['success-container'],
    borderColor: colors.primary,
  },
  cellToday: { borderWidth: 2, borderColor: colors.primary },
  dayNum: { fontSize: 11, fontWeight: '600', color: colors['on-surface'] },
  metaPrimary: { fontSize: 9, fontWeight: '700', color: colors['on-success-container'] },
  metaSecondary: { fontSize: 8.5, color: colors['on-surface-variant'] },
  dash: { fontSize: 10, color: colors['on-surface-variant'], opacity: 0.5 },
});
