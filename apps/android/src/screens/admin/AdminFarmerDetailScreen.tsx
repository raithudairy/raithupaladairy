import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import KeyboardModalContainer from '../../components/KeyboardModalContainer';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  buildWhatsAppFarmerStatementMessage,
  buildWhatsAppUrl,
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  shiftMonth,
  type FarmerDetailResponse,
  type FarmerPaymentDTO,
  type FarmerSupplyDTO,
  type FarmerSupplyResponse,
  type MilkSession,
  type PaymentMethod,
  type PersonSummary,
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
import { downloadAndSharePdf } from '../../lib/pdf';
import {
  buildMonthCalendarCells,
  formatRupeeInputToPaise,
  toggleSelectedDate,
} from '../../lib/calendar';
import { borderRadius, colors, spacing, textStyle, touchTargetMin } from '../../theme/tokens';
import type { AdminStackParamList } from '../../navigation/AdminNavigator';

type Props = NativeStackScreenProps<AdminStackParamList, 'AdminFarmerDetail'>;
const METHODS: PaymentMethod[] = ['cash', 'upi', 'bank', 'other'];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const FARMER_PRICE_PRESETS = ['60', '70', '80', '90', '100'] as const;

export default function AdminFarmerDetailScreen({ route, navigation }: Props) {
  const { farmerId, initialName } = route.params;
  const { lang } = useLanguage();
  const insets = useSafeAreaInsets();
  const [month, setMonth] = useState(getIstMonth());
  const [detail, setDetail] = useState<FarmerDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // Supply modal (multi-day calendar for Add, single date for Edit)
  const [supplyOpen, setSupplyOpen] = useState(false);
  const [editingSupply, setEditingSupply] = useState<FarmerSupplyDTO | null>(null);
  const [supDate, setSupDate] = useState(getIstDate());
  const [supCalMonth, setSupCalMonth] = useState(getIstMonth());
  const [supCalEntries, setSupCalEntries] = useState<FarmerSupplyDTO[]>([]);
  const [supCalLoading, setSupCalLoading] = useState(false);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [supSession, setSupSession] = useState<MilkSession>('morning');
  const [supLitres, setSupLitres] = useState('');
  const [supTemp, setSupTemp] = useState('');
  const [supLacto, setSupLacto] = useState('');
  const [supPriceRupees, setSupPriceRupees] = useState('60');
  const [priceDropdownOpen, setPriceDropdownOpen] = useState(false);
  const [supError, setSupError] = useState<string | null>(null);
  const todayIst = getIstDate();
  const currentIstMonth = getIstMonth();

  // Payment modal
  const [payOpen, setPayOpen] = useState(false);
  const [editingPay, setEditingPay] = useState<FarmerPaymentDTO | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getIstDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<FarmerDetailResponse>(
        `/admin/farmers/${farmerId}/detail?month=${encodeURIComponent(month)}`,
      );
      setDetail(res);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to load farmer details.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [farmerId, month]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const loadDialogSupply = useCallback(
    async (targetMonth: string) => {
      setSupCalLoading(true);
      try {
        const res = await apiFetch<FarmerSupplyResponse>(
          `/farmers/${farmerId}/supply?month=${encodeURIComponent(targetMonth)}`,
        );
        setSupCalEntries(res.entries);
      } catch {
        setSupCalEntries([]);
      } finally {
        setSupCalLoading(false);
      }
    },
    [farmerId],
  );

  const handleShiftCalMonth = (delta: number) => {
    const next = shiftMonth(supCalMonth, delta);
    if (next > currentIstMonth) return;
    setSupCalMonth(next);
    setSelectedDates([]);
    void loadDialogSupply(next);
  };

  const calCells = useMemo(() => buildMonthCalendarCells(supCalMonth, todayIst), [supCalMonth, todayIst]);
  const takenByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of supCalEntries) {
      if (e.session === supSession) {
        map.set(e.date, (map.get(e.date) ?? 0) + e.quantityMl);
      }
    }
    return map;
  }, [supCalEntries, supSession]);

  const openAddSupply = () => {
    const initialMonth = month <= currentIstMonth ? month : currentIstMonth;
    setEditingSupply(null);
    setSupDate(todayIst);
    setSupCalMonth(initialMonth);
    setSelectedDates([]);
    setSupSession('morning');
    setSupLitres('');
    setSupTemp('');
    setSupLacto('');
    setSupPriceRupees('60');
    setPriceDropdownOpen(false);
    setSupError(null);
    setSupplyOpen(true);
    void loadDialogSupply(initialMonth);
  };

  const openEditSupply = (s: FarmerSupplyDTO) => {
    setEditingSupply(s);
    setSupDate(s.date);
    setSupSession(s.session);
    setSupLitres(String(s.quantityMl / 1000));
    setSupTemp(String(s.thermometer));
    setSupLacto(String(s.lactometer));
    setSupPriceRupees(String(s.pricePaisePerLitre / 100));
    setPriceDropdownOpen(false);
    setSupError(null);
    setSupplyOpen(true);
  };

  const handleSaveSupply = async () => {
    setSupError(null);
    const litresRaw = supLitres.trim();
    const tempRaw = supTemp.trim();
    const lactoRaw = supLacto.trim();
    const litresNum = litresRaw ? Number(litresRaw) : NaN;
    const tempNum = tempRaw ? Number(tempRaw) : NaN;
    const lactoNum = lactoRaw ? Number(lactoRaw) : NaN;
    const pricePaise = formatRupeeInputToPaise(supPriceRupees);

    if (!Number.isFinite(litresNum) || litresNum <= 0) {
      setSupError('Enter a valid quantity in litres (> 0).');
      return;
    }
    if (!Number.isFinite(tempNum) || !Number.isFinite(lactoNum)) {
      setSupError('Enter valid thermometer and lactometer numbers.');
      return;
    }
    if (pricePaise === null) {
      setSupError('Enter a valid price per litre in rupees.');
      return;
    }
    if (!editingSupply && selectedDates.length === 0) {
      setSupError('Select at least one day on the calendar.');
      return;
    }

    setBusy(true);
    try {
      if (editingSupply) {
        await apiFetch(`/admin/farmer-supply/${editingSupply.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            date: supDate.trim(),
            session: supSession,
            quantityMl: Math.round(litresNum * 1000),
            thermometer: tempNum,
            lactometer: lactoNum,
            pricePaisePerLitre: pricePaise,
          }),
        });
        setToast({ tone: 'success', text: 'Milk supply updated.' });
      } else {
        await apiFetch(`/admin/farmers/${farmerId}/supply/bulk`, {
          method: 'POST',
          body: JSON.stringify({
            dates: selectedDates,
            session: supSession,
            quantityMl: Math.round(litresNum * 1000),
            thermometer: tempNum,
            lactometer: lactoNum,
            pricePaisePerLitre: pricePaise,
          }),
        });
        setToast({
          tone: 'success',
          text: `Milk supply added for ${selectedDates.length} day${selectedDates.length === 1 ? '' : 's'}.`,
        });
      }
      setSupplyOpen(false);
      await load();
    } catch (err) {
      setSupError(err instanceof ApiError ? err.message : 'Could not save milk supply.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteSupply = (s: FarmerSupplyDTO) => {
    Alert.alert('Delete supply?', `Remove ${formatBusinessDate(s.date)} ${s.session} (${formatLitres(s.quantityMl)})?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await apiFetch(`/admin/farmer-supply/${s.id}`, { method: 'DELETE' });
              setToast({ tone: 'success', text: 'Supply entry deleted.' });
              await load();
            } catch (err) {
              setToast({ tone: 'error', text: err instanceof ApiError ? err.message : 'Delete failed.' });
            }
          })();
        },
      },
    ]);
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

  const openEditPayment = (p: FarmerPaymentDTO) => {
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
        await apiFetch(`/admin/farmer-payments/${editingPay.id}`, {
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
        await apiFetch(`/admin/farmers/${farmerId}/payments`, {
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

  const confirmDeletePayment = (p: FarmerPaymentDTO) => {
    Alert.alert('Delete payment?', `Remove ${formatInr(p.amountPaise)}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await apiFetch(`/admin/farmer-payments/${p.id}`, { method: 'DELETE' });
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

  const farmer: PersonSummary | null = detail?.farmer ?? null;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.iconBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors['on-surface']} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={textStyle('title-lg', lang, colors['on-surface'])} numberOfLines={1}>
            {farmer?.name ?? initialName ?? 'Farmer'}
          </Text>
          {farmer ? (
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {formatIndianPhone(farmer.phone)}
            </Text>
          ) : null}
        </View>
        {farmer ? <StatusChip status={farmer.isActive ? 'Active' : 'Deactivated'} /> : null}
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
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Supplied</Text>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {loading ? '—' : formatLitres(detail?.summary.totalMl ?? 0)}
            </Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Earned</Text>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {loading ? '—' : formatInr(detail?.summary.earnedPaise ?? 0)}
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
          <PrimaryButton
            label="Add Milk Supply"
            icon="agriculture"
            onPress={openAddSupply}
            style={{ flex: 1 }}
          />
          <PrimaryButton
            label="Add Payment"
            icon="payments"
            variant="outline"
            onPress={openAddPayment}
            style={{ flex: 1 }}
          />
        </View>
        {farmer ? (
          <View style={styles.actionRow}>
            <PrimaryButton
              label="Share Slip PDF"
              icon="picture-as-pdf"
              variant="outline"
              onPress={() => {
                void downloadAndSharePdf(
                  `/farmers/${farmer.id}/slip/pdf?month=${encodeURIComponent(month)}`,
                  `${farmer.name}-Slip-${formatMonthLabel(month, true)}.pdf`,
                ).catch((err) => {
                  setToast({
                    tone: 'error',
                    text: err instanceof Error ? err.message : 'Could not share slip PDF.',
                  });
                });
              }}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              label="WhatsApp Slip"
              icon="chat"
              onPress={() => {
                const entries = detail?.supply ?? [];
                let morningMl = 0;
                let eveningMl = 0;
                let lactoSum = 0;
                for (const s of entries) {
                  if (s.session === 'morning') morningMl += s.quantityMl;
                  else eveningMl += s.quantityMl;
                  lactoSum += s.lactometer;
                }
                const url = buildWhatsAppUrl(
                  farmer.phone,
                  buildWhatsAppFarmerStatementMessage({
                    farmerName: farmer.name,
                    month,
                    totalMl: detail?.summary.totalMl ?? 0,
                    morningMl,
                    eveningMl,
                    avgLactometer: entries.length > 0 ? lactoSum / entries.length : null,
                    earnedPaise: detail?.summary.earnedPaise ?? 0,
                    paidPaise: detail?.summary.paidPaise ?? 0,
                    remainingPaise: detail?.summary.remainingPaise ?? 0,
                  }),
                );
                if (url) void Linking.openURL(url);
              }}
              style={{ flex: 1 }}
            />
          </View>
        ) : null}

        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={styles.sectionHeader}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              Milk Supply · {formatMonthLabel(month)} ({detail?.supply.length ?? 0})
            </Text>
          </View>
          {(detail?.supply.length ?? 0) === 0 ? (
            <EmptyState icon="agriculture" title="No milk supply entries yet." />
          ) : (
            detail!.supply.map((s, idx) => (
              <View key={s.id} style={[styles.row, idx > 0 && styles.borderTop]}>
                <View style={{ flex: 1 }}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {formatBusinessDate(s.date)} · {s.session === 'morning' ? 'Morning' : 'Evening'}
                  </Text>
                  <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                    {formatLitres(s.quantityMl)} · {formatInr(s.pricePaisePerLitre)}/L · {formatInr(s.amountPaise)}
                  </Text>
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    Lacto: {s.lactometer} · Temp: {s.thermometer}
                  </Text>
                </View>
                <Pressable onPress={() => openEditSupply(s)} style={styles.smallBtn}>
                  <MaterialIcons name="edit" size={20} color={colors.primary} />
                </Pressable>
                <Pressable onPress={() => confirmDeleteSupply(s)} style={styles.smallBtn}>
                  <MaterialIcons name="delete-outline" size={20} color={colors.error} />
                </Pressable>
              </View>
            ))
          )}
        </Card>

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
      </ScrollView>

      {farmer ? (
        <CustomerAccountModals
          person={farmer}
          owedPaise={0}
          menuVisible={menuOpen}
          onCloseMenu={() => setMenuOpen(false)}
          onUpdated={(next, msg) => {
            setDetail((prev) => (prev ? { ...prev, farmer: next } : prev));
            setToast({ tone: 'success', text: msg });
          }}
        />
      ) : null}

      {/* Add / Edit Supply Modal */}
      <Modal visible={supplyOpen} transparent animationType="slide" onRequestClose={() => setSupplyOpen(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <View style={styles.backdrop}>
            <View
              style={[
                styles.sheet,
                { paddingBottom: Math.max(insets.bottom, 24) + spacing['gutter-md'] },
              ]}
            >
              <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                {editingSupply ? 'Edit Milk Supply' : 'Add Milk Supply'}
              </Text>
              <ScrollView
                contentContainerStyle={{ gap: spacing['gutter-sm'] }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
              {supError ? <Banner tone="error" text={supError} /> : null}
              {editingSupply ? (
                <TextField label="Date (YYYY-MM-DD)" value={supDate} onChangeText={setSupDate} />
              ) : null}
              <View style={styles.toggleRow}>
                {(['morning', 'evening'] as MilkSession[]).map((s) => (
                  <Pressable
                    key={s}
                    onPress={() => {
                      setSupSession(s);
                      setSelectedDates([]);
                    }}
                    style={[styles.chipBtn, supSession === s && styles.chipBtnActive, { flex: 1, alignItems: 'center' }]}
                  >
                    <Text
                      style={textStyle('label-md', lang, supSession === s ? colors['on-primary'] : colors['on-surface'])}
                    >
                      {s === 'morning' ? 'Morning' : 'Evening'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {!editingSupply ? (
                <View style={styles.calBox}>
                  <View style={styles.rowBetween}>
                    <Pressable onPress={() => handleShiftCalMonth(-1)} style={styles.calArrow}>
                      <MaterialIcons name="chevron-left" size={24} color={colors['on-surface']} />
                    </Pressable>
                    <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                      {formatMonthLabel(supCalMonth)}
                      {supCalLoading ? ' …' : ''}
                    </Text>
                    <Pressable
                      disabled={supCalMonth >= currentIstMonth}
                      onPress={() => handleShiftCalMonth(1)}
                      style={[styles.calArrow, supCalMonth >= currentIstMonth && { opacity: 0.4 }]}
                    >
                      <MaterialIcons name="chevron-right" size={24} color={colors['on-surface']} />
                    </Pressable>
                  </View>
                  <View style={styles.weekRow}>
                    {WEEKDAYS.map((w) => (
                      <Text key={w} style={[textStyle('label-sm', lang, colors['on-surface-variant']), styles.weekCell]}>
                        {w}
                      </Text>
                    ))}
                  </View>
                  <View style={styles.calGrid}>
                    {calCells.map((cell, idx) => {
                      if (!cell.date || cell.day === null) {
                        return <View key={`empty-${idx}`} style={styles.dayCell} />;
                      }
                      const takenMl = takenByDate.get(cell.date);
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
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    <Pressable
                      onPress={() => {
                        const avail = calCells
                          .filter((c) => c.date && !c.isFuture && !takenByDate.has(c.date))
                          .map((c) => c.date!);
                        setSelectedDates(avail);
                      }}
                      style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors['secondary-container'] }}
                    >
                      <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>All Past Days</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        const avail = calCells
                          .filter((c) => c.date && !c.isFuture && !takenByDate.has(c.date))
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
                  <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                    Selected ({selectedDates.length}) · Taken &amp; future days disabled
                  </Text>
                </View>
              ) : null}
              <TextField label="Quantity (Litres)" value={supLitres} onChangeText={setSupLitres} placeholder="e.g. 10" keyboardType="decimal-pad" />
              <View style={styles.dropdownWrap}>
                <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                  Price per litre (₹)
                </Text>
                <Pressable
                  onPress={() => setPriceDropdownOpen((prev) => !prev)}
                  style={styles.dropdownTrigger}
                  accessibilityRole="button"
                  accessibilityLabel="Select price per litre"
                >
                  <Text style={textStyle('body-lg', lang, colors['on-surface'])}>
                    ₹{supPriceRupees || '60'}
                  </Text>
                  <MaterialIcons
                    name={priceDropdownOpen ? 'arrow-drop-up' : 'arrow-drop-down'}
                    size={24}
                    color={colors['on-surface-variant']}
                  />
                </Pressable>
                {priceDropdownOpen ? (
                  <View style={styles.dropdownMenu}>
                    {(
                      !FARMER_PRICE_PRESETS.includes(
                        supPriceRupees as (typeof FARMER_PRICE_PRESETS)[number],
                      ) && supPriceRupees.trim() !== ''
                        ? [supPriceRupees, ...FARMER_PRICE_PRESETS]
                        : [...FARMER_PRICE_PRESETS]
                    ).map((price) => {
                      const active = supPriceRupees === price;
                      return (
                        <Pressable
                          key={price}
                          onPress={() => {
                            setSupPriceRupees(price);
                            setPriceDropdownOpen(false);
                          }}
                          style={[styles.dropdownItem, active && styles.dropdownItemActive]}
                        >
                          <Text
                            style={textStyle(
                              'body-lg',
                              lang,
                              active ? colors.primary : colors['on-surface'],
                            )}
                          >
                            ₹{price}
                          </Text>
                          {active ? (
                            <MaterialIcons name="check" size={18} color={colors.primary} />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
              <View style={styles.actionRow}>
                <View style={{ flex: 1 }}>
                  <TextField
                    label={`Lactometer (${detail?.readingBounds.lactometerMin ?? 15}–${detail?.readingBounds.lactometerMax ?? 40})`}
                    value={supLacto}
                    onChangeText={setSupLacto}
                    placeholder="e.g. 28"
                    keyboardType="decimal-pad"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <TextField
                    label={`Thermometer (${detail?.readingBounds.thermometerMin ?? 30}–${detail?.readingBounds.thermometerMax ?? 45})`}
                    value={supTemp}
                    onChangeText={setSupTemp}
                    placeholder="e.g. 37"
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>
            </ScrollView>
            <View style={styles.actionRow}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setSupplyOpen(false)} style={{ flex: 1 }} />
              <PrimaryButton
                label={editingSupply ? 'Save' : `Save (${selectedDates.length})`}
                onPress={() => void handleSaveSupply()}
                loading={busy}
                style={{ flex: 1 }}
              />
            </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add / Edit Payment Modal */}
      <Modal visible={payOpen} transparent animationType="slide" onRequestClose={() => setPayOpen(false)}>
        <KeyboardModalContainer>
          <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
            {editingPay ? 'Edit Payment' : 'Record Farmer Payment'}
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
        </KeyboardModalContainer>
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
    paddingHorizontal: spacing['gutter-lg'],
    paddingTop: spacing['gutter-lg'],
    gap: spacing['gutter-sm'],
    maxHeight: '86%',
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
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing['gutter-sm'] },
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
  weekRow: { flexDirection: 'row' },
  weekCell: { width: '14.285%', textAlign: 'center', paddingVertical: 4 },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.285%', aspectRatio: 1, padding: 2, alignItems: 'center', justifyContent: 'center' },
  dayBtn: { borderRadius: borderRadius.md, backgroundColor: colors['surface-container-low'] },
  dayTaken: { backgroundColor: colors['success-container'] },
  dayFuture: { backgroundColor: 'transparent', opacity: 0.45 },
  daySelected: { backgroundColor: colors.primary },
  dropdownWrap: { gap: spacing['gutter-xs'] },
  dropdownTrigger: {
    minHeight: touchTargetMin,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing['gutter-md'],
  },
  dropdownMenu: {
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-lowest'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    overflow: 'hidden',
  },
  dropdownItem: {
    minHeight: 44,
    paddingHorizontal: spacing['gutter-md'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  dropdownItemActive: {
    backgroundColor: colors['success-container'],
  },
});
