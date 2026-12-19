import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatLitres,
  getIstDate,
  getIstMonth,
  type BuffaloWorkerDetailResponse,
  type PaymentMethod,
  type PersonSummary,
  type WorkerPaymentDTO,
} from '@raithupaladairy/shared';
import CustomerAccountModals from '../../components/admin/CustomerAccountModals';
import {
  Banner,
  Card,
  EmptyState,
  MonthSelector,
  PrimaryButton,
  StatusChip,
  TextField,
} from '../../components/UIPrimitives';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { formatRupeeInputToPaise } from '../../lib/calendar';
import { borderRadius, colors, spacing, textStyle, touchTargetMin } from '../../theme/tokens';
import type { AdminStackParamList } from '../../navigation/AdminNavigator';

type Props = NativeStackScreenProps<AdminStackParamList, 'AdminBuffaloWorkerDetail'>;
const METHODS: PaymentMethod[] = ['cash', 'upi', 'bank', 'other'];

export default function AdminBuffaloWorkerDetailScreen({ route, navigation }: Props) {
  const { workerId, initialName } = route.params;
  const { lang } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [detail, setDetail] = useState<BuffaloWorkerDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // Edit Salary modal (applies from next month)
  const [salaryOpen, setSalaryOpen] = useState(false);
  const [salaryRupees, setSalaryRupees] = useState('');
  const [salaryError, setSalaryError] = useState<string | null>(null);

  // Payment modal
  const [payOpen, setPayOpen] = useState(false);
  const [editingPay, setEditingPay] = useState<WorkerPaymentDTO | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getIstDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<BuffaloWorkerDetailResponse>(
        `/admin/buffalo-workers/${workerId}/detail?month=${encodeURIComponent(month)}`,
      );
      setDetail(res);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to load buffalo worker.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [workerId, month]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const handleSaveSalary = async () => {
    setSalaryError(null);
    const paise = formatRupeeInputToPaise(salaryRupees);
    if (paise === null) {
      setSalaryError('Enter a valid monthly salary in rupees.');
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/admin/buffalo-workers/${workerId}/salary`, {
        method: 'POST',
        body: JSON.stringify({ monthlySalaryPaise: paise }),
      });
      setSalaryOpen(false);
      setToast({ tone: 'success', text: 'Monthly salary updated (takes effect next month).' });
      await load();
    } catch (err) {
      setSalaryError(err instanceof ApiError ? err.message : 'Could not update salary.');
    } finally {
      setBusy(false);
    }
  };

  const openAddPayment = () => {
    setEditingPay(null);
    setPayAmount('');
    setPayDate(getIstDate());
    setPayMethod('cash');
    setPayRef('');
    setPayError(null);
    setPayOpen(true);
  };

  const openEditPayment = (p: WorkerPaymentDTO) => {
    setEditingPay(p);
    setPayAmount(String(p.amountPaise / 100));
    setPayDate(p.paidOn);
    setPayMethod(p.method);
    setPayRef(p.reference ?? '');
    setPayError(null);
    setPayOpen(true);
  };

  const handleSavePayment = async () => {
    setPayError(null);
    const amountPaise = formatRupeeInputToPaise(payAmount);
    if (amountPaise === null) {
      setPayError('Enter a valid amount in rupees.');
      return;
    }
    setBusy(true);
    try {
      if (editingPay) {
        await apiFetch(`/admin/worker-payments/${editingPay.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            month,
            amountPaise,
            paidOn: payDate.trim(),
            method: payMethod,
            reference: payRef.trim() || null,
          }),
        });
        setToast({ tone: 'success', text: 'Payment updated.' });
      } else {
        await apiFetch(`/admin/workers/${workerId}/payments`, {
          method: 'POST',
          body: JSON.stringify({
            month,
            amountPaise,
            paidOn: payDate.trim(),
            method: payMethod,
            ...(payRef.trim() ? { reference: payRef.trim() } : {}),
          }),
        });
        setToast({ tone: 'success', text: 'Payment recorded.' });
      }
      setPayOpen(false);
      await load();
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : 'Could not save payment.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDeletePayment = (p: WorkerPaymentDTO) => {
    Alert.alert('Delete payment?', `Remove ${formatInr(p.amountPaise)}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await apiFetch(`/admin/worker-payments/${p.id}`, { method: 'DELETE' });
              setToast({ tone: 'success', text: 'Payment deleted.' });
              await load();
            } catch (err) {
              setToast({ tone: 'error', text: err instanceof ApiError ? err.message : 'Delete failed.' });
            }
          })();
        },
      },
    ]);
  };

  const worker: PersonSummary | null = detail?.worker ?? null;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.iconBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors['on-surface']} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={textStyle('title-lg', lang, colors['on-surface'])} numberOfLines={1}>
            {worker?.name ?? initialName ?? 'Buffalo Worker'}
          </Text>
          {worker ? (
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {formatIndianPhone(worker.phone)}
            </Text>
          ) : null}
        </View>
        {worker ? <StatusChip status={worker.isActive ? 'Active' : 'Deactivated'} /> : null}
        <Pressable onPress={() => setMenuOpen(true)} style={styles.iconBtn}>
          <MaterialIcons name="more-vert" size={24} color={colors['on-surface']} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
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

        {toast ? <Banner tone={toast.tone} text={toast.text} /> : null}

        <View style={styles.summaryGrid}>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Entries</Text>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {loading ? '—' : `${detail?.summary.entriesCount ?? 0}`}
            </Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Monthly salary</Text>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {loading ? '—' : formatInr(detail?.summary.monthlySalaryPaise ?? 0)}
            </Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Paid</Text>
            <Text style={textStyle('title-lg', lang, colors['on-success-container'])}>
              {loading ? '—' : formatInr(detail?.summary.paidPaise ?? 0)}
            </Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Remaining</Text>
            <Text
              style={textStyle(
                'title-lg',
                lang,
                (detail?.summary.remainingPaise ?? 0) > 0
                  ? colors.error
                  : colors['on-success-container'],
              )}
            >
              {loading ? '—' : formatInr(detail?.summary.remainingPaise ?? 0)}
            </Text>
          </Card>
        </View>

        <View style={styles.actionRow}>
          <PrimaryButton label="Add Payment" icon="payments" onPress={openAddPayment} style={{ flex: 1 }} />
          <PrimaryButton
            label="Edit Salary"
            icon="edit"
            variant="outline"
            onPress={() => {
              setSalaryRupees(String((detail?.summary.monthlySalaryPaise ?? 0) / 100));
              setSalaryError(null);
              setSalaryOpen(true);
            }}
            style={{ flex: 1 }}
          />
        </View>

        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={styles.sectionHeader}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              Payments ({detail?.payments.length ?? 0})
            </Text>
          </View>
          {(detail?.payments.length ?? 0) === 0 ? (
            <EmptyState icon="payments" title="No payments recorded for this month." />
          ) : (
            detail!.payments.map((p, idx) => (
              <View key={p.id} style={[styles.row, idx > 0 && styles.borderTop]}>
                <View style={{ flex: 1 }}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {formatInr(p.amountPaise)} · {p.method.toUpperCase()}
                  </Text>
                  <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                    {formatBusinessDate(p.paidOn)}
                    {p.reference ? ` · ${p.reference}` : ''}
                  </Text>
                </View>
                <Pressable onPress={() => openEditPayment(p)} style={styles.smallBtn}>
                  <MaterialIcons name="edit" size={20} color={colors.primary} />
                </Pressable>
                <Pressable onPress={() => confirmDeletePayment(p)} style={styles.smallBtn}>
                  <MaterialIcons name="delete-outline" size={20} color={colors.error} />
                </Pressable>
              </View>
            ))
          )}
        </Card>

        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={styles.sectionHeader}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              Production Entries ({detail?.entries.length ?? 0})
            </Text>
          </View>
          {(detail?.entries.length ?? 0) === 0 ? (
            <EmptyState icon="agriculture" title="No production entries in this month." />
          ) : (
            detail!.entries.map((e, idx) => (
              <View key={e.id} style={[styles.row, idx > 0 && styles.borderTop]}>
                <View style={{ flex: 1 }}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {e.buffaloName}
                  </Text>
                  <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                    {formatBusinessDate(e.date)} · {e.session === 'morning' ? 'Morning' : 'Evening'}
                  </Text>
                </View>
                <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                  {formatLitres(e.quantityMl)}
                </Text>
              </View>
            ))
          )}
        </Card>
      </ScrollView>

      {worker ? (
        <CustomerAccountModals
          person={worker}
          owedPaise={0}
          menuVisible={menuOpen}
          onCloseMenu={() => setMenuOpen(false)}
          onUpdated={(next, msg) => {
            setDetail((prev) => (prev ? { ...prev, worker: next } : prev));
            setToast({ tone: 'success', text: msg });
          }}
        />
      ) : null}

      <Modal visible={salaryOpen} transparent animationType="fade" onRequestClose={() => setSalaryOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>Edit Monthly Salary</Text>
            <Banner tone="info" text="New salary takes effect starting next month." />
            {salaryError ? <Banner tone="error" text={salaryError} /> : null}
            <TextField
              label="Monthly salary (₹)"
              value={salaryRupees}
              onChangeText={setSalaryRupees}
              keyboardType="decimal-pad"
            />
            <View style={styles.actionRow}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setSalaryOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton label="Save" onPress={() => void handleSaveSalary()} loading={busy} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={payOpen} transparent animationType="slide" onRequestClose={() => setPayOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {editingPay ? 'Edit Payment' : 'Record Salary Payment'}
            </Text>
            {payError ? <Banner tone="error" text={payError} /> : null}
            <TextField label="Amount (₹)" value={payAmount} onChangeText={setPayAmount} keyboardType="decimal-pad" />
            <TextField label="Paid on (YYYY-MM-DD)" value={payDate} onChangeText={setPayDate} />
            <View style={styles.toggleRow}>
              {METHODS.map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setPayMethod(m)}
                  style={[styles.chipBtn, payMethod === m && styles.chipBtnActive]}
                >
                  <Text style={textStyle('label-sm', lang, payMethod === m ? colors['on-primary'] : colors['on-surface'])}>
                    {m.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextField label="Reference (optional)" value={payRef} onChangeText={setPayRef} />
            <View style={styles.actionRow}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setPayOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton label="Save" onPress={() => void handleSavePayment()} loading={busy} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    minHeight: 60,
    paddingHorizontal: spacing['gutter-xs'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
    backgroundColor: colors.surface,
  },
  iconBtn: { width: touchTargetMin - 4, height: touchTargetMin - 4, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: spacing['gutter-md'], gap: spacing['gutter-md'], paddingBottom: spacing['section'] },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['gutter-sm'] },
  statCard: { width: '48.5%', flexGrow: 1, gap: 2 },
  actionRow: { flexDirection: 'row', gap: spacing['gutter-sm'] },
  sectionHeader: { padding: spacing['gutter-md'], borderBottomWidth: 1, borderBottomColor: colors['outline-variant'] },
  row: { flexDirection: 'row', alignItems: 'center', padding: spacing['gutter-md'], gap: 4 },
  borderTop: { borderTopWidth: 1, borderTopColor: colors['outline-variant'] },
  smallBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(47, 79, 47, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors['surface-container-lowest'],
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-sm'],
  },
  toggleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chipBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    justifyContent: 'center',
  },
  chipBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
});
