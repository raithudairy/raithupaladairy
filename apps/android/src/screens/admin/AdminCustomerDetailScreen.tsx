import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Linking,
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
  DELIVERY_SCHEDULES,
  buildWhatsAppBillMessage,
  buildWhatsAppPaymentReminderMessage,
  buildWhatsAppUrl,
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstDate,
  getIstMonth,
  type BillDTO,
  type CustomerMilkEntriesResponse,
  type CustomerPaymentDTO,
  type CustomerPaymentsResponse,
  type DeliverySchedule,
  type MilkEntryDTO,
  type PaymentMethod,
  type PersonSummary,
  type ReceiptDTO,
  type RegenerateBillResponse,
} from '@raithupaladairy/shared';
import AddMilkCalendarModal from '../../components/admin/AddMilkCalendarModal';
import DatePickerField from '../../components/DatePickerField';
import CustomerAccountModals from '../../components/admin/CustomerAccountModals';
import OpeningBalanceCard from '../../components/OpeningBalanceCard';
import ReceiptModal from '../../components/ReceiptModal';
import KeyboardModalContainer from '../../components/KeyboardModalContainer';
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
import { ADDITIVE_MILK_BUTTONS_ML, formatRupeeInputToPaise } from '../../lib/calendar';
import { downloadAndSharePdf } from '../../lib/pdf';
import { borderRadius, colors, spacing, textStyle, touchTargetMin, type StatusKey } from '../../theme/tokens';
import type { AdminStackParamList } from '../../navigation/AdminNavigator';

type Props = NativeStackScreenProps<AdminStackParamList, 'AdminCustomerDetail'>;

const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'upi', 'bank', 'other'];

function mapBillStatus(status: BillDTO['paymentStatus'] | null | undefined): StatusKey {
  if (status === 'paid') return 'Paid';
  if (status === 'partially_paid') return 'Partially paid';
  if (status === 'unpaid') return 'Unpaid';
  return 'Deactivated';
}

export default function AdminCustomerDetailScreen({ route, navigation }: Props) {
  const { customerId, initialName } = route.params;
  const { lang, t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());

  const [person, setPerson] = useState<PersonSummary | null>(null);
  const [milkData, setMilkData] = useState<CustomerMilkEntriesResponse | null>(null);
  const [bill, setBill] = useState<BillDTO | null>(null);
  const [payData, setPayData] = useState<CustomerPaymentsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(
    null,
  );
  const [actionBusy, setActionBusy] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [customerCodeInput, setCustomerCodeInput] = useState('');
  const [savingCode, setSavingCode] = useState(false);
  const [customPriceInput, setCustomPriceInput] = useState('');
  const [savingCustomPrice, setSavingCustomPrice] = useState(false);
  const isBulkCustomer = person?.customerType === 'bulk';

  useEffect(() => {
    setCustomerCodeInput(person?.customerCode ?? '');
  }, [person?.id, person?.customerCode]);

  useEffect(() => {
    setCustomPriceInput(
      person?.customPricePaisePerLitre != null
        ? String(person.customPricePaisePerLitre / 100)
        : '',
    );
  }, [person?.id, person?.customPricePaisePerLitre]);

  const handleSaveCustomPrice = async () => {
    if (!person || savingCustomPrice || !isBulkCustomer) return;
    const priceNum = Number(customPriceInput);
    if (!Number.isFinite(priceNum) || priceNum < 1 || priceNum > 500) {
      setToast({ tone: 'error', text: 'Enter a valid custom price per litre (₹1 to ₹500).' });
      return;
    }
    setSavingCustomPrice(true);
    try {
      const res = await apiFetch<{ person: PersonSummary }>(`/admin/people/${person.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ customPricePaisePerLitre: Math.round(priceNum * 100) }),
      });
      setPerson(res.person);
      setToast({ tone: 'success', text: t('customPriceUpdatedMsg') });
      void loadAll();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to update custom price.',
      });
    } finally {
      setSavingCustomPrice(false);
    }
  };

  const handleSaveCustomerCode = async (override?: string | null) => {
    if (!person || savingCode) return;
    const raw = override !== undefined ? override : customerCodeInput;
    const normalized = raw === null ? null : raw.trim().toUpperCase() || null;
    if (normalized === (person.customerCode ?? null)) return;
    setSavingCode(true);
    try {
      const res = await apiFetch<{ person: PersonSummary }>(`/admin/people/${person.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ customerCode: normalized }),
      });
      setPerson(res.person);
      setCustomerCodeInput(res.person.customerCode ?? '');
      setToast({
        tone: 'success',
        text: normalized ? t('customerIdUpdatedMsg') : t('customerIdClearedMsg'),
      });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to update Customer ID.',
      });
    } finally {
      setSavingCode(false);
    }
  };

  const handleUpdateSchedule = async (next: DeliverySchedule) => {
    if (!person || savingSchedule || person.deliverySchedule === next) return;
    setSavingSchedule(true);
    try {
      const res = await apiFetch<{ person: PersonSummary }>(`/admin/people/${person.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ deliverySchedule: next }),
      });
      setPerson(res.person);
      setToast({ tone: 'success', text: t('scheduleUpdatedMsg') });
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to update delivery session.',
      });
    } finally {
      setSavingSchedule(false);
    }
  };

  // Modals
  const [menuOpen, setMenuOpen] = useState(false);
  const [addMilkOpen, setAddMilkOpen] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptDTO | null>(null);

  // Edit milk modal
  const [editingMilk, setEditingMilk] = useState<MilkEntryDTO | null>(null);
  const [editQtyMl, setEditQtyMl] = useState(1000);
  const [editBulkLitresText, setEditBulkLitresText] = useState('1');

  // Add / Edit payment modal
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<CustomerPaymentDTO | null>(null);
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [payDate, setPayDate] = useState(getIstDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payRef, setPayRef] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [pRes, mRes, bRes, payRes] = await Promise.all([
        apiFetch<{ person: PersonSummary }>(`/admin/people/${customerId}?month=${encodeURIComponent(month)}`),
        apiFetch<CustomerMilkEntriesResponse>(
          `/customers/${customerId}/milk-entries?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<{ bill: BillDTO | null }>(
          `/customers/${customerId}/bills?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<CustomerPaymentsResponse>(
          `/customers/${customerId}/payments?month=${encodeURIComponent(month)}`,
        ),
      ]);
      setPerson(pRes.person);
      setMilkData(mRes);
      setBill(bRes.bill);
      setPayData(payRes);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Failed to load customer details.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [customerId, month]);

  useEffect(() => {
    setLoading(true);
    void loadAll();
  }, [loadAll]);

  const handleGenerateOrRegenerateBill = () => {
    const isRegen = Boolean(bill);
    Alert.alert(
      isRegen ? 'Regenerate bill?' : 'Generate bill?',
      isRegen
        ? `Replace the milk charge for ${formatMonthLabel(month)} while keeping all recorded payments?`
        : `Generate the bill for ${formatMonthLabel(month)} using this month's price and carried balance?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isRegen ? 'Regenerate' : 'Generate',
          onPress: () => {
            void (async () => {
              setActionBusy(true);
              setToast(null);
              try {
                if (isRegen) {
                  const res = await apiFetch<RegenerateBillResponse>(
                    `/customers/${customerId}/bills/${encodeURIComponent(month)}/regenerate`,
                    { method: 'POST', body: JSON.stringify({}) },
                  );
                  const warn =
                    res.affectedLaterMonths.length > 0
                      ? ` Later bills may be affected: ${res.affectedLaterMonths.join(', ')}.`
                      : '';
                  setToast({
                    tone: res.affectedLaterMonths.length > 0 ? 'warning' : 'success',
                    text: `Bill regenerated.${warn}`,
                  });
                } else {
                  await apiFetch(`/customers/${customerId}/bills/generate`, {
                    method: 'POST',
                    body: JSON.stringify({ month }),
                  });
                  setToast({ tone: 'success', text: `Bill generated for ${formatMonthLabel(month)}.` });
                }
                await loadAll();
              } catch (err) {
                setToast({
                  tone: 'error',
                  text: err instanceof ApiError ? err.message : 'Could not generate bill.',
                });
              } finally {
                setActionBusy(false);
              }
            })();
          },
        },
      ],
    );
  };

  const handleSharePdf = async () => {
    if (!bill) return;
    setActionBusy(true);
    try {
      const filename = `${person?.name ?? 'Customer'}-${formatMonthLabel(bill.month)}.pdf`;
      await downloadAndSharePdf(`/bills/${bill.id}/pdf`, filename);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Could not share bill PDF.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const openAddPayment = () => {
    if (!bill) {
      Alert.alert('Generate the bill first', `Please generate the ${formatMonthLabel(month)} bill before recording a payment.`);
      return;
    }
    setEditingPayment(null);
    setPayAmountRupees('');
    setPayDate(getIstDate());
    setPayMethod('cash');
    setPayRef('');
    setPayError(null);
    setPaymentModalOpen(true);
  };

  const openEditPayment = (p: CustomerPaymentDTO) => {
    setEditingPayment(p);
    setPayAmountRupees((p.amountPaise / 100).toString());
    setPayDate(p.paidOn);
    setPayMethod(p.method);
    setPayRef(p.reference ?? '');
    setPayError(null);
    setPaymentModalOpen(true);
  };

  const handleSavePayment = async () => {
    setPayError(null);
    const amountPaise = formatRupeeInputToPaise(payAmountRupees);
    if (amountPaise === null) {
      setPayError('Enter a valid amount in rupees.');
      return;
    }
    setActionBusy(true);
    try {
      if (editingPayment) {
        await apiFetch(`/customer-payments/${editingPayment.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            amountPaise,
            paidOn: payDate.trim(),
            method: payMethod,
            reference: payRef.trim() || null,
          }),
        });
        setToast({ tone: 'success', text: 'Payment updated.' });
      } else {
        await apiFetch(`/customers/${customerId}/payments`, {
          method: 'POST',
          body: JSON.stringify({
            billMonth: month,
            amountPaise,
            paidOn: payDate.trim(),
            method: payMethod,
            ...(payRef.trim() ? { reference: payRef.trim() } : {}),
          }),
        });
        setToast({ tone: 'success', text: 'Payment recorded.' });
      }
      setPaymentModalOpen(false);
      await loadAll();
    } catch (err) {
      setPayError(err instanceof ApiError ? err.message : 'Could not save payment.');
    } finally {
      setActionBusy(false);
    }
  };

  const confirmDeletePayment = (p: CustomerPaymentDTO) => {
    Alert.alert('Delete payment?', `Remove ${formatInr(p.amountPaise)} (${p.receiptNumber})?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await apiFetch(`/customer-payments/${p.id}`, { method: 'DELETE' });
              setToast({ tone: 'success', text: 'Payment deleted.' });
              await loadAll();
            } catch (err) {
              setToast({
                tone: 'error',
                text: err instanceof ApiError ? err.message : 'Could not delete payment.',
              });
            }
          })();
        },
      },
    ]);
  };

  const handleSaveMilkEdit = async () => {
    if (!editingMilk || editQtyMl <= 0) return;
    setActionBusy(true);
    try {
      await apiFetch(`/milk-entries/${editingMilk.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantityMl: editQtyMl }),
      });
      setEditingMilk(null);
      setToast({ tone: 'success', text: 'Milk entry updated.' });
      await loadAll();
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Could not update milk entry.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const confirmDeleteMilk = (entry: MilkEntryDTO) => {
    Alert.alert(
      'Delete milk entry?',
      `Permanently remove ${formatBusinessDate(entry.date)} ${entry.session} (${formatLitres(entry.quantityMl)})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await apiFetch(`/milk-entries/${entry.id}`, { method: 'DELETE' });
                setToast({ tone: 'success', text: 'Milk entry deleted.' });
                await loadAll();
              } catch (err) {
                setToast({
                  tone: 'error',
                  text: err instanceof ApiError ? err.message : 'Could not delete milk entry.',
                });
              }
            })();
          },
        },
      ],
    );
  };

  const openReceipt = async (paymentId: string) => {
    try {
      const res = await apiFetch<{ receipt: ReceiptDTO }>(`/customer-payments/${paymentId}/receipt`);
      setReceipt(res.receipt);
    } catch (err) {
      setToast({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Could not open receipt.',
      });
    }
  };

  const ledger = payData?.ledger;

  return (
    <SafeAreaView style={styles.safe}>
      {/* Top Bar */}
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.iconBtn}>
          <MaterialIcons name="arrow-back" size={24} color={colors['on-surface']} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={textStyle('title-lg', lang, colors['on-surface'])} numberOfLines={1}>
            {person?.name ?? initialName ?? 'Customer'}
          </Text>
          {person ? (
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {formatIndianPhone(person.phone)}
            </Text>
          ) : null}
        </View>
        {person ? <StatusChip status={person.isActive ? 'Active' : 'Deactivated'} /> : null}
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
              void loadAll();
            }}
            colors={[colors.primary]}
          />
        }
      >
        <View style={{ alignSelf: 'flex-start' }}>
          <MonthSelector month={month} onChange={setMonth} />
        </View>

        {toast ? <Banner tone={toast.tone} text={toast.text} /> : null}

        {person ? (
          <Card>
            <View style={{ gap: 8, marginBottom: 12 }}>
              <TextField
                label={t('customerIdLabel')}
                value={customerCodeInput}
                onChangeText={(v) => setCustomerCodeInput(v.toUpperCase())}
                placeholder={t('customerIdPlaceholder')}
                autoCapitalize="characters"
                maxLength={20}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <PrimaryButton
                  label={t('commonSave')}
                  onPress={() => void handleSaveCustomerCode()}
                  loading={savingCode}
                  disabled={(customerCodeInput.trim().toUpperCase() || null) === (person.customerCode ?? null)}
                  style={{ flex: 1, minHeight: 40 }}
                />
                {person.customerCode ? (
                  <PrimaryButton
                    label={t('resetBtn')}
                    variant="outline"
                    onPress={() => void handleSaveCustomerCode(null)}
                    disabled={savingCode}
                    style={{ minHeight: 40, paddingHorizontal: 16 }}
                  />
                ) : null}
              </View>
            </View>
            {isBulkCustomer ? (
              <View style={{ gap: 8 }}>
                <View
                  style={{
                    alignSelf: 'flex-start',
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: borderRadius.full,
                    backgroundColor: colors['secondary-container'],
                  }}
                >
                  <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>
                    {t('bulkCustomerBadge')} · {t('shopPickupOnlyLabel')}
                  </Text>
                </View>
                <TextField
                  label={t('customPricePerLitreLabel')}
                  value={customPriceInput}
                  onChangeText={setCustomPriceInput}
                  placeholder={t('customPricePlaceholder')}
                  keyboardType="decimal-pad"
                />
                <PrimaryButton
                  label={t('commonSave')}
                  onPress={() => void handleSaveCustomPrice()}
                  loading={savingCustomPrice}
                  style={{ minHeight: 40 }}
                />
              </View>
            ) : (
            <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                {t('deliveryScheduleLabel')}
              </Text>
              {!person.deliverySchedule ? (
                <View
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 3,
                    borderRadius: borderRadius.full,
                    backgroundColor: colors['accent-container'],
                  }}
                >
                  <Text style={textStyle('label-sm', lang, colors['on-accent-container'])}>
                    {t('scheduleUnassigned')}
                  </Text>
                </View>
              ) : null}
            </View>
            <View style={styles.qtyRow}>
              {DELIVERY_SCHEDULES.map((sched) => {
                const active = person.deliverySchedule === sched;
                const label =
                  sched === 'morning'
                    ? t('morning')
                    : sched === 'evening'
                      ? t('evening')
                      : t('scheduleBoth');
                return (
                  <Pressable
                    key={sched}
                    disabled={savingSchedule}
                    onPress={() => void handleUpdateSchedule(sched)}
                    style={[styles.qtyBtn, { flex: 1, alignItems: 'center' }, active && styles.qtyBtnActive]}
                  >
                    <Text
                      style={textStyle(
                        'label-md',
                        lang,
                        active ? colors['on-primary'] : colors['on-surface'],
                      )}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            </>
            )}
          </Card>
        ) : null}

        {/* Summary Cards */}
        <View style={styles.summaryGrid}>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              Milk ({formatMonthLabel(month)})
            </Text>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {loading ? '—' : formatLitres(milkData?.totalMl ?? 0)}
            </Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Bill</Text>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              {loading ? '—' : bill ? formatInr(bill.finalAmountPaise) : 'Not yet'}
            </Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Paid</Text>
            <Text style={textStyle('title-lg', lang, colors['on-success-container'])}>
              {loading ? '—' : formatInr(payData?.monthPaidPaise ?? 0)}
            </Text>
          </Card>
          <Card style={styles.statCard}>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {ledger && ledger.advancePaise > 0 ? 'Advance' : 'Balance due'}
            </Text>
            <Text
              style={textStyle(
                'title-lg',
                lang,
                ledger && ledger.duePaise > 0 ? colors.error : colors['on-success-container'],
              )}
            >
              {ledger
                ? ledger.advancePaise > 0
                  ? formatInr(ledger.advancePaise)
                  : formatInr(ledger.duePaise)
                : '₹0'}
            </Text>
          </Card>
        </View>

        {bill ? (
          <Card variant="cream">
            <View style={styles.rowBetween}>
              <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                {formatMonthLabel(month)} Bill
              </Text>
              <StatusChip status={mapBillStatus(bill.paymentStatus)} />
            </View>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {formatLitres(bill.totalMl)} × {formatInr(bill.priceSnapshotPaise)}/L · Milk{' '}
              {formatInr(bill.milkChargesPaise)} · Prev {formatInr(bill.previousDuePaise)} · Adv -
              {formatInr(bill.advanceAppliedPaise)}
            </Text>
          </Card>
        ) : null}

        {/* Action Buttons */}
        <View style={styles.actionsGrid}>
          <PrimaryButton
            label="Add Milk"
            icon="water-drop"
            onPress={() => setAddMilkOpen(true)}
            style={styles.actionBtn}
          />
          <PrimaryButton
            label={bill ? 'Regenerate Bill' : 'Generate Bill'}
            icon="receipt-long"
            variant="outline"
            loading={actionBusy}
            onPress={handleGenerateOrRegenerateBill}
            style={styles.actionBtn}
          />
          <PrimaryButton
            label="Add Payment"
            icon="payments"
            variant={bill ? 'primary' : 'outline'}
            onPress={openAddPayment}
            style={styles.actionBtn}
          />
          {bill ? (
            <PrimaryButton
              label="Share Bill PDF"
              icon="share"
              variant="outline"
              loading={actionBusy}
              onPress={() => void handleSharePdf()}
              style={styles.actionBtn}
            />
          ) : null}
          {bill && person ? (
            <PrimaryButton
              label={t('whatsappShareBill')}
              icon="chat"
              onPress={() => {
                const url = buildWhatsAppUrl(
                  person.phone,
                  buildWhatsAppBillMessage({
                    lang: 'en',
                    customerName: person.name,
                    customerCode: person.customerCode,
                    month: bill.month,
                    totalMl: bill.totalMl,
                    pricePaisePerLitre: bill.priceSnapshotPaise,
                    milkChargesPaise: bill.milkChargesPaise,
                    previousDuePaise: bill.previousDuePaise,
                    advanceAppliedPaise: bill.advanceAppliedPaise,
                    finalAmountPaise: bill.finalAmountPaise,
                    paidForMonthPaise: bill.paidForMonthPaise,
                    remainingForMonthPaise: bill.remainingForMonthPaise,
                  }),
                );
                if (url) void Linking.openURL(url);
              }}
              style={styles.actionBtn}
            />
          ) : null}
          {person && (payData?.ledger.duePaise ?? 0) > 0 ? (
            <PrimaryButton
              label={t('whatsappReminderBtn')}
              icon="send"
              variant="outline"
              onPress={() => {
                const url = buildWhatsAppUrl(
                  person.phone,
                  buildWhatsAppPaymentReminderMessage({
                    lang: 'en',
                    customerName: person.name,
                    customerCode: person.customerCode,
                    duePaise: payData?.ledger.duePaise ?? 0,
                    month: bill ? bill.month : null,
                    bill: bill
                      ? {
                          month: bill.month,
                          totalMl: bill.totalMl,
                          pricePaisePerLitre: bill.priceSnapshotPaise,
                          milkChargesPaise: bill.milkChargesPaise,
                          previousDuePaise: bill.previousDuePaise,
                          advanceAppliedPaise: bill.advanceAppliedPaise,
                          finalAmountPaise: bill.finalAmountPaise,
                          paidForMonthPaise: bill.paidForMonthPaise,
                          remainingForMonthPaise: bill.remainingForMonthPaise,
                        }
                      : null,
                  }),
                );
                if (url) void Linking.openURL(url);
              }}
              style={styles.actionBtn}
            />
          ) : null}
        </View>

        {/* Milk Entries */}
        <OpeningBalanceCard customerId={customerId} onChanged={() => void loadAll()} />

        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={styles.sectionHeader}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              Milk Entries ({milkData?.entries.length ?? 0})
            </Text>
          </View>
          {(milkData?.entries.length ?? 0) === 0 ? (
            <EmptyState icon="water-drop" title="No milk entries for this month." />
          ) : (
            milkData!.entries.map((entry, idx) => (
              <View key={entry.id} style={[styles.itemRow, idx > 0 && styles.borderTop]}>
                <View style={{ flex: 1 }}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {formatBusinessDate(entry.date)} · {entry.session === 'morning' ? 'Morning' : 'Evening'}
                  </Text>
                  <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                    {formatLitres(entry.quantityMl)}
                    {entry.amountPaise !== null ? ` · ${formatInr(entry.amountPaise)}` : ''}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setEditingMilk(entry);
                    setEditQtyMl(entry.quantityMl);
                    setEditBulkLitresText(String(entry.quantityMl / 1000));
                  }}
                  style={styles.smallIconBtn}
                >
                  <MaterialIcons name="edit" size={20} color={colors.primary} />
                </Pressable>
                <Pressable onPress={() => confirmDeleteMilk(entry)} style={styles.smallIconBtn}>
                  <MaterialIcons name="delete-outline" size={20} color={colors.error} />
                </Pressable>
              </View>
            ))
          )}
        </Card>

        {/* Payments List */}
        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={styles.sectionHeader}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              Payments ({payData?.payments.length ?? 0})
            </Text>
          </View>
          {(payData?.payments.length ?? 0) === 0 ? (
            <EmptyState icon="payments" title="No payments recorded for this month." />
          ) : (
            payData!.payments.map((p, idx) => (
              <View key={p.id} style={[styles.itemRow, idx > 0 && styles.borderTop]}>
                <Pressable style={{ flex: 1 }} onPress={() => void openReceipt(p.id)}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {formatInr(p.amountPaise)} · {p.method.toUpperCase()}
                  </Text>
                  <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                    {formatBusinessDate(p.paidOn)} · {p.receiptNumber}
                  </Text>
                </Pressable>
                <Pressable onPress={() => openEditPayment(p)} style={styles.smallIconBtn}>
                  <MaterialIcons name="edit" size={20} color={colors.primary} />
                </Pressable>
                <Pressable onPress={() => confirmDeletePayment(p)} style={styles.smallIconBtn}>
                  <MaterialIcons name="delete-outline" size={20} color={colors.error} />
                </Pressable>
              </View>
            ))
          )}
        </Card>
      </ScrollView>

      {/* Add Milk Multi-day Calendar */}
      <AddMilkCalendarModal
        visible={addMilkOpen}
        customerId={customerId}
        initialMonth={month}
        isBulk={isBulkCustomer}
        onClose={() => setAddMilkOpen(false)}
        onSaved={(msg) => {
          setToast({ tone: 'success', text: msg });
          void loadAll();
        }}
      />

      {/* Account Menu Modals */}
      {person ? (
        <CustomerAccountModals
          person={person}
          owedPaise={ledger?.duePaise ?? 0}
          menuVisible={menuOpen}
          onCloseMenu={() => setMenuOpen(false)}
          onUpdated={(next, msg) => {
            setPerson(next);
            setToast({ tone: 'success', text: msg });
          }}
          onDeleted={() => {
            navigation.goBack();
          }}
        />
      ) : null}

      {/* Edit Milk Entry Modal */}
      <Modal visible={Boolean(editingMilk)} transparent animationType="fade" onRequestClose={() => setEditingMilk(null)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>Edit Milk Entry</Text>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {editingMilk ? `${formatBusinessDate(editingMilk.date)} · ${editingMilk.session}` : ''}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
                {formatLitres(editQtyMl)}
              </Text>
              {isBulkCustomer ? (
                <Pressable
                  onPress={() => {
                    setEditQtyMl(0);
                    setEditBulkLitresText('');
                  }}
                >
                  <Text style={textStyle('label-md', lang, colors.error)}>Clear</Text>
                </Pressable>
              ) : null}
            </View>
            {isBulkCustomer ? (
              <View style={{ gap: 10 }}>
                <View style={styles.qtyRow}>
                  {[1000, 2000, 5000, 10000].map((ml) => (
                    <Pressable
                      key={ml}
                      onPress={() => {
                        setEditQtyMl((prev) => {
                          const next = prev + ml;
                          setEditBulkLitresText(String(next / 1000));
                          return next;
                        });
                      }}
                      style={styles.qtyBtn}
                    >
                      <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                        + {ml / 1000} L
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <TextField
                  label="Or enter litres directly"
                  value={editBulkLitresText}
                  onChangeText={(txt) => {
                    setEditBulkLitresText(txt);
                    const n = Number(txt);
                    setEditQtyMl(Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : 0);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="e.g. 7.5"
                />
              </View>
            ) : (
              <View style={styles.qtyRow}>
                {ADDITIVE_MILK_BUTTONS_ML.map((ml) => (
                  <Pressable key={ml} onPress={() => setEditQtyMl(ml)} style={styles.qtyBtn}>
                    <Text style={textStyle('label-md', lang, colors['on-surface'])}>
                      {formatLitres(ml)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            <View style={styles.modalActions}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setEditingMilk(null)} style={{ flex: 1 }} />
              <PrimaryButton
                label="Save"
                disabled={editQtyMl <= 0}
                onPress={() => void handleSaveMilkEdit()}
                loading={actionBusy}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Add / Edit Payment Modal */}
      <Modal visible={paymentModalOpen} transparent animationType="slide" onRequestClose={() => setPaymentModalOpen(false)}>
        <KeyboardModalContainer>
          <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
            {editingPayment ? 'Edit Payment' : 'Record Payment'}
          </Text>
          {payError ? <Banner tone="error" text={payError} /> : null}
          <TextField
            label="Amount (₹)"
            value={payAmountRupees}
            onChangeText={setPayAmountRupees}
            placeholder="e.g. 1500"
            keyboardType="decimal-pad"
          />
          <DatePickerField
            label="Paid on"
            value={payDate}
            onChange={setPayDate}
          />
          <View style={styles.qtyRow}>
            {PAYMENT_METHODS.map((m) => (
              <Pressable
                key={m}
                onPress={() => setPayMethod(m)}
                style={[styles.qtyBtn, payMethod === m && styles.qtyBtnActive]}
              >
                <Text
                  style={textStyle(
                    'label-sm',
                    lang,
                    payMethod === m ? colors['on-primary'] : colors['on-surface'],
                  )}
                >
                  {m.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextField
            label="Reference (optional)"
            value={payRef}
            onChangeText={setPayRef}
            placeholder="UTR / receipt note"
          />
          <View style={styles.modalActions}>
            <PrimaryButton label="Cancel" variant="outline" onPress={() => setPaymentModalOpen(false)} style={{ flex: 1 }} />
            <PrimaryButton label="Save" onPress={() => void handleSavePayment()} loading={actionBusy} style={{ flex: 1 }} />
          </View>
        </KeyboardModalContainer>
      </Modal>

      <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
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
  iconBtn: {
    width: touchTargetMin - 4,
    height: touchTargetMin - 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    padding: spacing['gutter-md'],
    gap: spacing['gutter-md'],
    paddingBottom: spacing['section'],
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing['gutter-sm'],
  },
  statCard: {
    width: '48.5%',
    flexGrow: 1,
    gap: 2,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing['gutter-sm'],
  },
  actionBtn: {
    minWidth: '47%',
    flexGrow: 1,
  },
  sectionHeader: {
    padding: spacing['gutter-md'],
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing['gutter-md'],
    gap: 4,
  },
  borderTop: {
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
  },
  smallIconBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(47, 79, 47, 0.45)',
    justifyContent: 'center',
    padding: spacing['gutter-md'],
  },
  sheet: {
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.lg,
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-sm'],
  },
  qtyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  qtyBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    justifyContent: 'center',
  },
  qtyBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing['gutter-sm'],
    marginTop: 4,
  },
});
