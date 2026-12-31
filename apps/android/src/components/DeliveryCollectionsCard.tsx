import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  formatBusinessDate,
  formatInr,
  getIstDate,
  type DeliveryCollectionDTO,
  type DeliveryCollectionsResponse,
  type DeliveryCustomersOverviewResponse,
  type ShopPaymentMethod,
} from '@raithupaladairy/shared';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../i18n/LanguageContext';
import { ApiError, apiFetch } from '../lib/api';
import { formatRupeeInputToPaise } from '../lib/calendar';
import { borderRadius, colors, spacing, textStyle } from '../theme/tokens';
import DatePickerField from './DatePickerField';
import { Card, PrimaryButton, TextField } from './UIPrimitives';

interface Props {
  mode: 'admin' | 'delivery';
  month: string;
  deliveryPersonId?: string;
}

export default function DeliveryCollectionsCard({ mode, month, deliveryPersonId }: Props) {
  const { lang } = useLanguage();
  const { showToast } = useToast();
  const [data, setData] = useState<DeliveryCollectionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [customers, setCustomers] = useState<{ id: string; name: string; customerCode?: string | null }[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<ShopPaymentMethod>('cash');
  const [paidOn, setPaidOn] = useState(getIstDate());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ month });
      if (mode === 'admin' && deliveryPersonId) qs.set('deliveryPersonId', deliveryPersonId);
      const res = await apiFetch<DeliveryCollectionsResponse>(`/delivery-collections?${qs.toString()}`);
      setData(res);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to load route collections', 'error');
    } finally {
      setLoading(false);
    }
  }, [mode, month, deliveryPersonId, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (mode !== 'delivery' || !showForm || customers.length > 0) return;
    void apiFetch<DeliveryCustomersOverviewResponse>(
      `/delivery/customers-overview?date=${encodeURIComponent(getIstDate())}&limit=200`,
    )
      .then((res) => {
        setCustomers(
          res.customers.map((c) => ({
            id: c.id,
            name: c.name,
            customerCode: c.customerCode,
          })),
        );
      })
      .catch(() => undefined);
  }, [mode, showForm, customers.length]);

  const handleLog = async () => {
    const amountPaise = formatRupeeInputToPaise(amount);
    if (!customerId) {
      showToast('Select a customer', 'error');
      return;
    }
    if (amountPaise === null || amountPaise <= 0) {
      showToast('Enter a valid amount', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/delivery-collections', {
        method: 'POST',
        body: JSON.stringify({
          customerId,
          amountPaise,
          method,
          paidOn,
          note: note.trim() || null,
        }),
      });
      setShowForm(false);
      setCustomerId('');
      setAmount('');
      setNote('');
      showToast('Collection logged for admin confirmation', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not log collection', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSettle = async (item: DeliveryCollectionDTO, action: 'settle' | 'reject') => {
    setBusyId(item.id);
    try {
      const res = await apiFetch<{ paymentCreated?: boolean }>(
        `/admin/delivery-collections/${item.id}/settle`,
        {
          method: 'POST',
          body: JSON.stringify({ action }),
        },
      );
      showToast(
        action === 'settle'
          ? res.paymentCreated
            ? 'Handover confirmed & payment recorded'
            : 'Handover confirmed'
          : 'Collection rejected',
        'success',
      );
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Action failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/delivery-collections/${id}`, { method: 'DELETE' });
      showToast('Pending collection deleted', 'success');
      void load();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card style={{ gap: spacing['gutter-sm'] }}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            Route Cash Handover
          </Text>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            Pending Cash: {formatInr(data?.pendingCashPaise ?? 0)} · UPI: {formatInr(data?.pendingUpiPaise ?? 0)}
          </Text>
        </View>
        {mode === 'delivery' ? (
          <PrimaryButton
            label={showForm ? 'Close' : '+ Log'}
            variant="outline"
            onPress={() => setShowForm((s) => !s)}
          />
        ) : null}
      </View>

      {mode === 'delivery' && showForm ? (
        <View style={styles.formBox}>
          <Text style={textStyle('label-sm', lang, colors['on-surface'])}>Select Customer</Text>
          <View style={styles.chipWrap}>
            {customers.slice(0, 20).map((c) => {
              const active = customerId === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setCustomerId(c.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text
                    style={textStyle(
                      'label-sm',
                      lang,
                      active ? colors['on-primary'] : colors['on-surface'],
                    )}
                    numberOfLines={1}
                  >
                    {c.customerCode ? `${c.customerCode} ` : ''}
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <TextField
            label="Amount (₹)"
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="e.g. 500"
          />
          <View style={styles.rowGap}>
            {(['cash', 'upi'] as ShopPaymentMethod[]).map((m) => (
              <Pressable
                key={m}
                onPress={() => setMethod(m)}
                style={[styles.chip, method === m && styles.chipActive, { flex: 1, alignItems: 'center' }]}
              >
                <Text
                  style={textStyle(
                    'label-sm',
                    lang,
                    method === m ? colors['on-primary'] : colors['on-surface'],
                  )}
                >
                  {m.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>
          <DatePickerField label="Date" value={paidOn} onChange={setPaidOn} />
          <TextField label="Note (optional)" value={note} onChangeText={setNote} />
          <PrimaryButton label="Submit Collection" loading={saving} onPress={() => void handleLog()} />
        </View>
      ) : null}

      {loading && !data ? (
        <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>Loading...</Text>
      ) : (data?.items.length ?? 0) === 0 ? (
        <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
          No route collections logged yet.
        </Text>
      ) : (
        data!.items.map((item, idx) => (
          <View key={item.id} style={[styles.itemRow, idx > 0 && styles.borderTop]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                {item.customerCode ? `${item.customerCode} · ` : ''}
                {item.customerName} — {formatInr(item.amountPaise)}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {formatBusinessDate(item.paidOn)} · {item.method.toUpperCase()} · {item.status.toUpperCase()}
              </Text>
            </View>
            {item.status === 'pending' && mode === 'admin' ? (
              <View style={styles.rowGap}>
                <Pressable
                  disabled={busyId === item.id}
                  onPress={() => void handleSettle(item, 'settle')}
                  style={styles.receiveBtn}
                >
                  <Text style={textStyle('label-sm', lang, colors['on-primary'])}>Receive</Text>
                </Pressable>
                <Pressable
                  disabled={busyId === item.id}
                  onPress={() => void handleSettle(item, 'reject')}
                  style={styles.rejectBtn}
                >
                  <Text style={textStyle('label-sm', lang, colors.error)}>Reject</Text>
                </Pressable>
              </View>
            ) : item.status === 'pending' ? (
              <Pressable disabled={busyId === item.id} onPress={() => void handleDelete(item.id)}>
                <Text style={textStyle('label-sm', lang, colors.error)}>Delete</Text>
              </Pressable>
            ) : null}
          </View>
        ))
      )}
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
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-lowest'],
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  rowGap: { flexDirection: 'row', gap: 6 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  borderTop: { borderTopWidth: 1, borderTopColor: colors['outline-variant'] },
  receiveBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.primary,
  },
  rejectBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.error,
  },
});
