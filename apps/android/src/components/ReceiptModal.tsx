import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  buildWhatsAppReceiptMessage,
  buildWhatsAppUrl,
  formatBusinessDate,
  formatInr,
  formatMonthLabel,
  type PaymentMethod,
  type ReceiptDTO,
} from '@raithupaladairy/shared';
import { useLanguage } from '../i18n/LanguageContext';
import { borderRadius, colors, shadowStyle, spacing, textStyle } from '../theme/tokens';
import { Banner, PrimaryButton } from './UIPrimitives';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank Transfer',
  other: 'Other',
};

/**
 * View-only payment receipt modal for customers (spec §9.4: customers view only,
 * no PDF download/share button).
 */
export default function ReceiptModal({
  receipt,
  onClose,
}: {
  receipt: ReceiptDTO | null;
  onClose: () => void;
}) {
  const { lang, t } = useLanguage();
  if (!receipt) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View>
              <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                {t('receiptTitle')}
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {t('receiptNumber')} {receipt.receiptNumber}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel={t('commonClose')}>
              <MaterialIcons name="close" size={22} color={colors['on-surface']} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <Banner tone="info" text={t('receiptViewOnlyNote')} icon="visibility" />

            <View style={styles.amountBox}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                Amount paid
              </Text>
              <Text style={textStyle('headline-lg', lang, colors['on-success-container'])}>
                {formatInr(receipt.amountPaise)}
              </Text>
            </View>

            <View style={styles.rows}>
              <Row
                label="Customer"
                value={
                  receipt.customer.customerCode
                    ? `${receipt.customer.name} (${receipt.customer.customerCode})`
                    : receipt.customer.name
                }
                lang={lang}
              />
              <Row label="Billing month" value={formatMonthLabel(receipt.billMonth)} lang={lang} />
              <Row label="Paid on" value={formatBusinessDate(receipt.paidOn)} lang={lang} />
              <Row label="Method" value={METHOD_LABELS[receipt.method]} lang={lang} />
              {receipt.reference ? (
                <Row label="Reference" value={receipt.reference} lang={lang} />
              ) : null}
              <View style={styles.divider} />
              <Row label="Total paid so far" value={formatInr(receipt.totalPaidSoFarPaise)} lang={lang} />
              <Row
                label="Remaining balance"
                value={formatInr(receipt.remainingBalancePaise)}
                lang={lang}
                valueColor={receipt.remainingBalancePaise > 0 ? colors.error : colors['on-success-container']}
              />
              {receipt.advancePaise > 0 ? (
                <Row
                  label="Advance"
                  value={formatInr(receipt.advancePaise)}
                  lang={lang}
                  valueColor={colors.primary}
                />
              ) : null}
            </View>
          </ScrollView>

          {receipt.canDownload ? (
            <PrimaryButton
              label={t('whatsappReceiptBtn')}
              icon="chat"
              onPress={() => {
                const url = buildWhatsAppUrl(
                  receipt.customer.phone,
                  buildWhatsAppReceiptMessage({
                    lang,
                    customerName: receipt.customer.name,
                    customerCode: receipt.customer.customerCode,
                    receiptNumber: receipt.receiptNumber,
                    billMonth: receipt.billMonth,
                    amountPaise: receipt.amountPaise,
                    paidOn: receipt.paidOn,
                    method: receipt.method,
                    remainingBalancePaise: receipt.remainingBalancePaise,
                  }),
                );
                if (url) void Linking.openURL(url);
              }}
            />
          ) : null}
          <PrimaryButton label={t('commonClose')} variant="outline" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function Row({
  label,
  value,
  lang,
  valueColor,
}: {
  label: string;
  value: string;
  lang: 'en' | 'te';
  valueColor?: string;
}) {
  return (
    <View style={styles.row}>
      <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>{label}</Text>
      <Text style={textStyle('label-lg', lang, valueColor ?? colors['on-surface'])}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(47, 79, 47, 0.45)',
    justifyContent: 'center',
    padding: spacing['gutter-md'],
  },
  card: {
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.lg,
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-md'],
    maxHeight: '85%',
    ...shadowStyle('lg'),
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    gap: spacing['gutter-md'],
  },
  amountBox: {
    backgroundColor: colors['success-container'],
    borderRadius: borderRadius.md,
    padding: spacing['gutter-md'],
    alignItems: 'center',
    gap: 2,
  },
  rows: {
    gap: spacing['gutter-sm'],
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing['gutter-sm'],
  },
  divider: {
    height: 1,
    backgroundColor: colors['outline-variant'],
    marginVertical: 4,
  },
});
