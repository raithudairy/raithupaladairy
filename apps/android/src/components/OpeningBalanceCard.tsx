import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatInr,
  formatMonthLabel,
  getIstMonth,
  paiseToRupees,
  shiftMonth,
  type OpeningBalanceDTO,
} from '@raithupaladairy/shared';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';
import { formatRupeeInputToPaise } from '../lib/calendar';
import { borderRadius, colors, spacing, textStyle } from '../theme/tokens';
import { Card, MonthSelector, PrimaryButton, TextField } from './UIPrimitives';

export default function OpeningBalanceCard({
  customerId,
  onChanged,
}: {
  customerId: string;
  onChanged: () => void;
}) {
  const { lang } = useLanguage();
  const { showToast } = useToast();
  const [items, setItems] = useState<OpeningBalanceDTO[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<OpeningBalanceDTO | null>(null);
  const [amount, setAmount] = useState('');
  const [month, setMonth] = useState(() => shiftMonth(getIstMonth(), -1));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: OpeningBalanceDTO[] }>(
        `/customers/${customerId}/opening-balances`,
      );
      setItems(res.items);
    } catch {
      // silent
    }
  }, [customerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setAmount('');
    setMonth(shiftMonth(getIstMonth(), -1));
    setNote('');
    setShowForm(true);
  };

  const openEdit = (item: OpeningBalanceDTO) => {
    setEditing(item);
    setAmount(String(paiseToRupees(item.amountPaise)));
    setMonth(item.month);
    setNote(item.note ?? '');
    setShowForm(true);
  };

  const handleSave = async () => {
    const amountPaise = formatRupeeInputToPaise(amount);
    if (amountPaise === null || amountPaise <= 0) {
      showToast('Enter a valid amount greater than ₹0', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/admin/opening-balances/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            amountPaise,
            month,
            note: note.trim() || null,
          }),
        });
        showToast('Old due updated', 'success');
      } else {
        await apiFetch(`/admin/customers/${customerId}/opening-balances`, {
          method: 'POST',
          body: JSON.stringify({
            amountPaise,
            month,
            note: note.trim() || null,
          }),
        });
        showToast('Old due added to balance', 'success');
      }
      setShowForm(false);
      await load();
      onChanged();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not save old due', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (item: OpeningBalanceDTO) => {
    Alert.alert(
      'Delete Old Due',
      `Remove ${formatInr(item.amountPaise)} (${formatMonthLabel(item.month)})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await apiFetch(`/admin/opening-balances/${item.id}`, { method: 'DELETE' });
                showToast('Old due deleted', 'success');
                await load();
                onChanged();
              } catch (err) {
                showToast(
                  err instanceof ApiError ? err.message : 'Could not delete old due',
                  'error',
                );
              }
            })();
          },
        },
      ],
    );
  };

  return (
    <Card style={{ gap: spacing['gutter-sm'] }}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            Old Due / Opening Balance
          </Text>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            Unpaid balance from earlier months
          </Text>
        </View>
        <PrimaryButton
          label={showForm ? 'Cancel' : '+ Add Due'}
          variant="outline"
          onPress={showForm ? () => setShowForm(false) : openAdd}
        />
      </View>

      {showForm ? (
        <View style={styles.formBox}>
          <TextField
            label="Due Amount (₹)"
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="e.g. 2400"
          />
          <View style={{ gap: 4 }}>
            <Text style={textStyle('label-sm', lang, colors['on-surface'])}>As of Month</Text>
            <View style={{ alignSelf: 'flex-start' }}>
              <MonthSelector month={month} onChange={setMonth} />
            </View>
          </View>
          <TextField
            label="Note (optional)"
            value={note}
            onChangeText={setNote}
            placeholder="e.g. Sep–Nov old due"
          />
          <PrimaryButton
            label={editing ? 'Update Due' : 'Save Due'}
            loading={saving}
            onPress={() => void handleSave()}
          />
        </View>
      ) : null}

      {items.map((item, idx) => (
        <View key={item.id} style={[styles.itemRow, idx > 0 && styles.borderTop]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
              {formatInr(item.amountPaise)} · {formatMonthLabel(item.month)}
            </Text>
            {item.note ? (
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {item.note}
              </Text>
            ) : null}
          </View>
          <Pressable onPress={() => openEdit(item)} style={styles.iconBtn}>
            <MaterialIcons name="edit" size={20} color={colors.primary} />
          </Pressable>
          <Pressable onPress={() => confirmDelete(item)} style={styles.iconBtn}>
            <MaterialIcons name="delete-outline" size={20} color={colors.error} />
          </Pressable>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  formBox: {
    gap: 8,
    padding: 12,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-low'],
  },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  borderTop: { borderTopWidth: 1, borderTopColor: colors['outline-variant'] },
  iconBtn: { padding: 6 },
});
