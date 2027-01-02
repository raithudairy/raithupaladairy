import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatBusinessDate,
  formatInr,
  getIstDate,
  paiseToRupees,
  rupeesToPaise,
  type DayBookBucket,
  type DayBookResponse,
} from '@raithupaladairy/shared';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';
import { borderRadius, colors, spacing, textStyle } from '../theme/tokens';
import DatePickerField from './DatePickerField';
import { Card, PrimaryButton, TextField } from './UIPrimitives';

function SummaryRow({
  label,
  bucket,
  lang,
  bold,
  subtext,
}: {
  label: string;
  bucket: DayBookBucket;
  lang: 'en' | 'te';
  bold?: boolean;
  subtext?: string;
}) {
  const variant = bold ? 'label-md' : 'body-md';
  return (
    <View style={styles.row}>
      <View style={{ flex: 1.4 }}>
        <Text style={textStyle(variant, lang, colors['on-surface'])}>{label}</Text>
        {subtext ? (
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>{subtext}</Text>
        ) : null}
      </View>
      <Text style={[textStyle(variant, lang, colors['on-surface']), styles.numCell]}>
        {formatInr(bucket.cashPaise)}
      </Text>
      <Text style={[textStyle(variant, lang, colors['on-surface']), styles.numCell]}>
        {formatInr(bucket.upiPaise)}
      </Text>
      <Text style={[textStyle('label-md', lang, colors['on-surface']), styles.numCell]}>
        {formatInr(bucket.totalPaise)}
      </Text>
    </View>
  );
}

export default function DayBookCard() {
  const { lang } = useLanguage();
  const { showToast } = useToast();
  const todayIst = getIstDate();
  const [date, setDate] = useState(todayIst);
  const [data, setData] = useState<DayBookResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [actualRupees, setActualRupees] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<
    Array<{ date: string; expectedCashPaise: number; actualCashPaise: number; variancePaise: number }>
  >([]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiFetch<{
        items: Array<{ date: string; expectedCashPaise: number; actualCashPaise: number; variancePaise: number }>;
      }>('/admin/day-book/history');
      setHistory(res.items);
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<DayBookResponse>(`/admin/day-book?date=${encodeURIComponent(date)}`);
      setData(res);
      if (res.closing) {
        setActualRupees(String(paiseToRupees(res.closing.actualCashPaise)));
        setNote(res.closing.note ?? '');
      } else {
        setActualRupees('');
        setNote('');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load day book', 'error');
    } finally {
      setLoading(false);
    }
  }, [date, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    const num = Number(actualRupees);
    if (!Number.isFinite(num) || num < 0) {
      showToast('Enter a valid non-negative cash amount', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<DayBookResponse>('/admin/day-book/closing', {
        method: 'PUT',
        body: JSON.stringify({
          date,
          actualCashPaise: rupeesToPaise(num),
          note: note.trim() || null,
        }),
      });
      setData(res);
      setShowForm(false);
      showToast('Day cash closing saved', 'success');
      void loadHistory();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not save closing', 'error');
    } finally {
      setSaving(false);
    }
  };

  const variance = data?.closing?.variancePaise ?? null;

  return (
    <Card style={{ gap: spacing['gutter-sm'] }}>
      <View style={styles.headerRow}>
        <MaterialIcons name="point-of-sale" size={20} color={colors.primary} />
        <Text style={[textStyle('title-md', lang, colors['on-surface']), { flex: 1 }]}>
          Day Book &amp; Cash Closing
        </Text>
      </View>

      <DatePickerField label="Date" value={date} onChange={setDate} maxDate={todayIst} />

      {loading && !data ? (
        <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
          Loading {formatBusinessDate(date)}...
        </Text>
      ) : data ? (
        <>
          <View style={styles.kpiRow}>
            <View style={[styles.kpiBox, { backgroundColor: colors['success-container'] }]}>
              <Text style={textStyle('label-sm', lang, colors['on-success-container'])}>
                Expected Cash
              </Text>
              <Text style={textStyle('title-md', lang, colors['on-success-container'])}>
                {formatInr(data.net.cashPaise)}
              </Text>
            </View>
            <View style={[styles.kpiBox, { backgroundColor: colors['surface-container-low'] }]}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Net UPI</Text>
              <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                {formatInr(data.net.upiPaise)}
              </Text>
            </View>
          </View>

          {data.closing ? (
            <View style={styles.closingBadge}>
              <Text style={textStyle('label-sm', lang, colors['on-surface'])}>
                Counted: {formatInr(data.closing.actualCashPaise)}
              </Text>
              <Text
                style={textStyle(
                  'label-sm',
                  lang,
                  variance === 0
                    ? colors.primary
                    : variance! > 0
                      ? colors['on-success-container']
                      : colors.error,
                )}
              >
                {variance === 0
                  ? 'Exact match'
                  : variance! > 0
                    ? `Extra ${formatInr(variance!)}`
                    : `Short ${formatInr(Math.abs(variance!))}`}
              </Text>
            </View>
          ) : null}

          <View style={styles.tableHeader}>
            <Text style={[textStyle('label-sm', lang, colors['on-surface-variant']), { flex: 1.4 }]}>
              Item
            </Text>
            <Text style={[textStyle('label-sm', lang, colors['on-surface-variant']), styles.numCell]}>
              Cash
            </Text>
            <Text style={[textStyle('label-sm', lang, colors['on-surface-variant']), styles.numCell]}>
              UPI
            </Text>
            <Text style={[textStyle('label-sm', lang, colors['on-surface-variant']), styles.numCell]}>
              Total
            </Text>
          </View>

          <Text style={textStyle('label-sm', lang, colors.primary)}>Money In</Text>
          <SummaryRow label="Shop Milk" bucket={data.moneyIn.shopMilk} lang={lang} />
          <SummaryRow label="Products" bucket={data.moneyIn.productSales} lang={lang} />
          <SummaryRow label="Customer Pay" bucket={data.moneyIn.customerPayments} lang={lang} />
          <SummaryRow label="Total In" bucket={data.moneyIn.total} lang={lang} bold />

          <Text style={[textStyle('label-sm', lang, colors.error), { marginTop: 4 }]}>Money Out</Text>
          <SummaryRow
            label="Expenses"
            bucket={data.moneyOut.expensesAll}
            lang={lang}
            subtext={
              data.moneyOut.expensesHouse.totalPaise > 0
                ? `Incl. House ${formatInr(data.moneyOut.expensesHouse.totalPaise)}`
                : undefined
            }
          />
          <SummaryRow label="Farmer Pay" bucket={data.moneyOut.farmerPayments} lang={lang} />
          <SummaryRow label="Worker Pay" bucket={data.moneyOut.workerPayments} lang={lang} />
          <SummaryRow label="Total Out" bucket={data.moneyOut.total} lang={lang} bold />

          <View style={[styles.row, styles.netRow]}>
            <Text style={[textStyle('label-md', lang, colors['on-surface']), { flex: 1.4 }]}>Net</Text>
            <Text style={[textStyle('label-md', lang, colors['on-surface']), styles.numCell]}>
              {formatInr(data.net.cashPaise)}
            </Text>
            <Text style={[textStyle('label-md', lang, colors['on-surface']), styles.numCell]}>
              {formatInr(data.net.upiPaise)}
            </Text>
            <Text style={[textStyle('label-md', lang, colors['on-surface']), styles.numCell]}>
              {formatInr(data.net.totalPaise)}
            </Text>
          </View>

          {!showForm ? (
            <Pressable
              onPress={() => setShowForm(true)}
              style={styles.closeBtn}
              accessibilityLabel={data.closing ? 'Update Closing' : 'Close Day'}
            >
              <MaterialIcons name="fact-check" size={18} color={colors['on-primary']} />
              <Text style={textStyle('label-md', lang, colors['on-primary'])}>
                {data.closing ? 'Update Closing' : 'Close Day'}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.formBox}>
              <TextField
                label="Actual Cash Counted (₹)"
                value={actualRupees}
                onChangeText={setActualRupees}
                keyboardType="decimal-pad"
                placeholder="e.g. 4250"
              />
              <TextField
                label="Note (optional)"
                value={note}
                onChangeText={setNote}
                placeholder="Reason for difference, if any"
              />
              <View style={styles.formActions}>
                <PrimaryButton
                  label="Cancel"
                  variant="outline"
                  onPress={() => setShowForm(false)}
                  style={{ flex: 1 }}
                />
                <PrimaryButton
                  label="Save Closing"
                  loading={saving}
                  onPress={() => void handleSave()}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          )}
        </>
      ) : null}

      {history.length > 0 ? (
        <View style={{ paddingTop: 8, borderTopWidth: 1, borderTopColor: colors['outline-variant'], gap: 6 }}>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            Last 7 Days Closing History
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {history.map((h) => {
              const bg =
                h.variancePaise === 0
                  ? colors['success-container']
                  : h.variancePaise > 0
                    ? colors['secondary-container']
                    : colors['error-container'];
              const fg =
                h.variancePaise === 0
                  ? colors['on-success-container']
                  : h.variancePaise > 0
                    ? colors['on-secondary-container']
                    : colors['on-error-container'];
              return (
                <Pressable
                  key={h.date}
                  onPress={() => setDate(h.date)}
                  style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: bg }}
                >
                  <Text style={textStyle('label-sm', lang, fg)}>
                    {formatBusinessDate(h.date)} ·{' '}
                    {h.variancePaise === 0
                      ? '✓ Exact'
                      : h.variancePaise > 0
                        ? `+${formatInr(h.variancePaise)}`
                        : `-${formatInr(Math.abs(h.variancePaise))}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kpiRow: { flexDirection: 'row', gap: 8 },
  kpiBox: {
    flex: 1,
    padding: 12,
    borderRadius: borderRadius.md,
    gap: 2,
  },
  closingBadge: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-low'],
  },
  tableHeader: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
    paddingBottom: 6,
    marginTop: 4,
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  numCell: { flex: 1, textAlign: 'right' },
  netRow: {
    borderTopWidth: 1.5,
    borderTopColor: colors['outline-variant'],
    paddingTop: 6,
    marginTop: 2,
  },
  closeBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: borderRadius.md,
    backgroundColor: colors.primary,
  },
  formBox: {
    gap: 8,
    padding: 12,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-low'],
  },
  formActions: { flexDirection: 'row', gap: 8 },
});
