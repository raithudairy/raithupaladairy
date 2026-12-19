import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  formatBusinessDate,
  formatInr,
  formatLitres,
  formatMonthLabel,
  getIstMonth,
  type BillDTO,
  type CustomerPaymentsResponse,
  type PaymentMethod,
  type ReceiptDTO,
} from '@raithupaladairy/shared';
import AppHeader from '../../components/AppHeader';
import ReceiptModal from '../../components/ReceiptModal';
import {
  Banner,
  Card,
  EmptyState,
  MonthSelector,
  PrimaryButton,
  ScrollScreen,
  StatusChip,
} from '../../components/UIPrimitives';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { downloadAndSharePdf } from '../../lib/pdf';
import { borderRadius, colors, spacing, textStyle, type StatusKey } from '../../theme/tokens';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank',
  other: 'Other',
};

function mapBillStatus(status: BillDTO['paymentStatus']): StatusKey {
  if (status === 'paid') return 'Paid';
  if (status === 'partially_paid') return 'Partially paid';
  return 'Unpaid';
}

export default function CustomerBillsScreen() {
  const { user } = useAuth();
  const { lang, t } = useLanguage();
  const [month, setMonth] = useState(getIstMonth());
  const [bills, setBills] = useState<BillDTO[]>([]);
  const [selectedBill, setSelectedBill] = useState<BillDTO | null>(null);
  const [payData, setPayData] = useState<CustomerPaymentsResponse | null>(null);
  const [receipt, setReceipt] = useState<ReceiptDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sharingPdfId, setSharingPdfId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [billRes, payRes] = await Promise.all([
        apiFetch<{ bill: BillDTO | null; bills: BillDTO[] }>(
          `/customers/${user.id}/bills?month=${encodeURIComponent(month)}`,
        ),
        apiFetch<CustomerPaymentsResponse>(
          `/customers/${user.id}/payments?month=${encodeURIComponent(month)}`,
        ),
      ]);
      setBills(billRes.bills);
      setSelectedBill(billRes.bill);
      setPayData(payRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('offlineHint'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, month, t]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const handleSharePdf = async (bill: BillDTO) => {
    setError(null);
    setSharingPdfId(bill.id);
    try {
      const filename = `${user?.name ?? 'Bill'}-${formatMonthLabel(bill.month)}.pdf`;
      await downloadAndSharePdf(`/bills/${bill.id}/pdf`, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download bill PDF.');
    } finally {
      setSharingPdfId(null);
    }
  };

  const openReceipt = async (paymentId: string) => {
    setError(null);
    try {
      const res = await apiFetch<{ receipt: ReceiptDTO }>(
        `/customer-payments/${paymentId}/receipt`,
      );
      setReceipt(res.receipt);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load receipt.');
    }
  };

  const ledger = payData?.ledger;
  const monthLabel = formatMonthLabel(month);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppHeader
        title={t('billsTitle')}
        userName={user?.name}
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
        <View style={styles.monthBar}>
          <MonthSelector month={month} onChange={setMonth} />
        </View>

        {/* Balance Banner */}
        <Card variant="cream">
          <Text style={textStyle('label-md', lang, colors['on-surface-variant'])}>
            {ledger && ledger.advancePaise > 0
              ? t('totalAdvanceAvail')
              : t('totalBalanceDue')}
          </Text>
          <Text
            style={textStyle(
              'headline-lg',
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
          {selectedBill ? (
            <PrimaryButton
              label={t('downloadSharePdf')}
              icon="picture-as-pdf"
              loading={sharingPdfId === selectedBill.id}
              onPress={() => void handleSharePdf(selectedBill)}
              style={{ marginTop: 6 }}
            />
          ) : null}
        </Card>

        {error ? <Banner tone="error" text={error} icon="error-outline" /> : null}

        {/* Selected Month Bill Breakdown */}
        {loading ? (
          <Card>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('commonLoading')}
            </Text>
          </Card>
        ) : selectedBill ? (
          <Card>
            <View style={styles.rowBetween}>
              <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                {monthLabel} Bill
              </Text>
              <StatusChip status={mapBillStatus(selectedBill.paymentStatus)} />
            </View>
            <View style={styles.breakdown}>
              <InfoLine label={t('totalLabel')} value={formatLitres(selectedBill.totalMl)} lang={lang} />
              <InfoLine
                label={`Rate ${t('ratePerLitre')}`}
                value={formatInr(selectedBill.priceSnapshotPaise)}
                lang={lang}
              />
              <InfoLine
                label={t('milkCharges')}
                value={formatInr(selectedBill.milkChargesPaise)}
                lang={lang}
              />
              <InfoLine
                label={t('previousDue')}
                value={formatInr(selectedBill.previousDuePaise)}
                lang={lang}
              />
              <InfoLine
                label={t('advanceApplied')}
                value={`- ${formatInr(selectedBill.advanceAppliedPaise)}`}
                lang={lang}
                valueColor={colors.primary}
              />
              <View style={styles.divider} />
              <InfoLine
                label={t('finalAmount')}
                value={formatInr(selectedBill.finalAmountPaise)}
                lang={lang}
                bold
              />
              <InfoLine
                label={t('paidLabel')}
                value={formatInr(selectedBill.paidForMonthPaise)}
                lang={lang}
                valueColor={colors['on-success-container']}
              />
              <InfoLine
                label={t('remainingLabel')}
                value={formatInr(selectedBill.remainingForMonthPaise)}
                lang={lang}
                valueColor={
                  selectedBill.remainingForMonthPaise > 0
                    ? colors.error
                    : colors['on-success-container']
                }
              />
            </View>
          </Card>
        ) : (
          <Card>
            <View style={styles.rowBetween}>
              <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                {monthLabel}
              </Text>
              <StatusChip status="Deactivated" label={t('noBillYet')} />
            </View>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              {t('noBillsYet')}
            </Text>
          </Card>
        )}

        {/* Monthly Bills List */}
        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={styles.sectionHeader}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {t('monthlyBills')}
            </Text>
          </View>
          {bills.length === 0 ? (
            <EmptyState icon="receipt-long" title={t('noBillsYet')} />
          ) : (
            bills.map((b, idx) => (
              <Pressable
                key={b.id}
                onPress={() => setMonth(b.month)}
                style={[
                  styles.listRow,
                  idx > 0 && styles.borderTop,
                  b.month === month && { backgroundColor: colors['success-container'] },
                ]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={textStyle('title-md', lang, colors['on-surface'])}>
                    {formatMonthLabel(b.month)} · {formatInr(b.finalAmountPaise)}
                  </Text>
                  <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                    {formatLitres(b.totalMl)} · {t('paidLabel')} {formatInr(b.paidForMonthPaise)}
                  </Text>
                  <Pressable
                    onPress={() => void handleSharePdf(b)}
                    style={styles.inlineLink}
                  >
                    <MaterialIcons name="share" size={16} color={colors.primary} />
                    <Text style={textStyle('label-sm', lang, colors.primary)}>
                      {t('downloadSharePdf')}
                    </Text>
                  </Pressable>
                </View>
                <StatusChip status={mapBillStatus(b.paymentStatus)} />
              </Pressable>
            ))
          )}
        </Card>

        {/* Payment Receipts (View Only for Customers) */}
        <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
          <View style={styles.sectionHeader}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {t('paymentReceipts')} · {monthLabel}
            </Text>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              {t('viewOnly')}
            </Text>
          </View>
          {(payData?.payments.length ?? 0) === 0 ? (
            <EmptyState icon="payments" title={t('noPaymentsYet')} />
          ) : (
            payData!.payments.map((p, idx) => (
              <Pressable
                key={p.id}
                onPress={() => void openReceipt(p.id)}
                style={[styles.listRow, idx > 0 && styles.borderTop]}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                    {formatBusinessDate(p.paidOn)} · {METHOD_LABELS[p.method]}
                  </Text>
                  <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                    {p.receiptNumber}
                    {p.reference ? ` · ${p.reference}` : ''}
                  </Text>
                  <Text style={textStyle('label-sm', lang, colors.primary)}>
                    {t('viewReceipt')}
                  </Text>
                </View>
                <Text style={textStyle('title-md', lang, colors['on-success-container'])}>
                  {formatInr(p.amountPaise)}
                </Text>
              </Pressable>
            ))
          )}
        </Card>
      </ScrollScreen>

      <ReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </View>
  );
}

function InfoLine({
  label,
  value,
  lang,
  bold,
  valueColor,
}: {
  label: string;
  value: string;
  lang: 'en' | 'te';
  bold?: boolean;
  valueColor?: string;
}) {
  return (
    <View style={styles.infoLine}>
      <Text style={textStyle(bold ? 'label-lg' : 'body-md', lang, colors['on-surface-variant'])}>
        {label}
      </Text>
      <Text style={textStyle(bold ? 'title-md' : 'label-lg', lang, valueColor ?? colors['on-surface'])}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  monthBar: {
    alignSelf: 'flex-start',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  breakdown: {
    gap: spacing['gutter-xs'] + 2,
  },
  infoLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  divider: {
    height: 1,
    backgroundColor: colors['outline-variant'],
    marginVertical: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing['gutter-md'],
    borderBottomWidth: 1,
    borderBottomColor: colors['outline-variant'],
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
    padding: spacing['gutter-md'],
  },
  borderTop: {
    borderTopWidth: 1,
    borderTopColor: colors['outline-variant'],
  },
  inlineLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: 4,
    alignSelf: 'flex-start',
  },
});
