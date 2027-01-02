import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  buildWhatsAppPaymentReminderMessage,
  buildWhatsAppUrl,
  formatInr,
  formatMonthLabel,
  getIstDate,
  type AdminOverviewResponse,
} from '@raithupaladairy/shared';
import { useLanguage } from '../i18n/LanguageContext';
import { downloadAndSharePdf } from '../lib/pdf';
import { borderRadius, colors, spacing, textStyle } from '../theme/tokens';
import { PrimaryButton } from './UIPrimitives';

type UnpaidCustomer = AdminOverviewResponse['needsAttention']['highBalanceCustomers'][number];

function storageKey(): string {
  return `rpd_reminded_${getIstDate()}`;
}

export default function ReminderQueueModal({
  visible,
  customers,
  onClose,
}: {
  visible: boolean;
  customers: UnpaidCustomer[];
  onClose: () => void;
}) {
  const { lang } = useLanguage();
  const [remindedIds, setRemindedIds] = useState<string[]>([]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!visible) return;
    void AsyncStorage.getItem(storageKey())
      .then((raw) => {
        const ids: string[] = raw ? JSON.parse(raw) : [];
        const clean = Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : [];
        setRemindedIds(clean);
        const firstPending = customers.findIndex((c) => !clean.includes(c.customerId));
        setIndex(firstPending >= 0 ? firstPending : 0);
      })
      .catch(() => {
        setRemindedIds([]);
        setIndex(0);
      });
  }, [visible, customers]);

  const current = customers[index] ?? null;
  const remindedCount = customers.filter((c) => remindedIds.includes(c.customerId)).length;
  const pct = customers.length > 0 ? Math.round((remindedCount / customers.length) * 100) : 0;

  const markAndNext = (id: string) => {
    const nextIds = remindedIds.includes(id) ? remindedIds : [...remindedIds, id];
    setRemindedIds(nextIds);
    void AsyncStorage.setItem(storageKey(), JSON.stringify(nextIds)).catch(() => undefined);
    const nextPending = customers.findIndex(
      (c, i) => i > index && !nextIds.includes(c.customerId),
    );
    if (nextPending >= 0) setIndex(nextPending);
    else if (index + 1 < customers.length) setIndex(index + 1);
  };

  const handleSend = () => {
    if (!current) return;
    const url = buildWhatsAppUrl(
      current.phone,
      buildWhatsAppPaymentReminderMessage({
        lang: 'en',
        customerName: current.name,
        customerCode: current.customerCode,
        duePaise: current.balancePaise,
        bill: current.latestBill
          ? {
              month: current.latestBill.month,
              totalMl: current.latestBill.totalMl,
              pricePaisePerLitre: current.latestBill.priceSnapshotPaise,
              milkChargesPaise: current.latestBill.milkChargesPaise,
              previousDuePaise: current.latestBill.previousDuePaise,
              advanceAppliedPaise: current.latestBill.advanceAppliedPaise,
              finalAmountPaise: current.latestBill.finalAmountPaise,
              paidForMonthPaise: current.latestBill.paidForMonthPaise,
              remainingForMonthPaise: current.latestBill.remainingForMonthPaise,
            }
          : null,
      }),
    );
    if (url) void Linking.openURL(url);
    markAndNext(current.customerId);
  };

  const handleReset = () => {
    setRemindedIds([]);
    setIndex(0);
    void AsyncStorage.setItem(storageKey(), JSON.stringify([])).catch(() => undefined);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
                WhatsApp Reminder Queue
              </Text>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                {remindedCount} of {customers.length} reminded today
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <MaterialIcons name="close" size={24} color={colors['on-surface']} />
            </Pressable>
          </View>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${pct}%` }]} />
          </View>

          {customers.length === 0 ? (
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              All caught up — no unpaid customers!
            </Text>
          ) : current ? (
            <View style={styles.card}>
              <View style={styles.headerRow}>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {index + 1} of {customers.length}
                </Text>
                {remindedIds.includes(current.customerId) ? (
                  <Text style={textStyle('label-sm', lang, colors['on-success-container'])}>
                    ✓ Reminded today
                  </Text>
                ) : null}
              </View>
              <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
                {current.customerCode ? `${current.customerCode} · ` : ''}
                {current.name}
              </Text>
              <Text style={textStyle('title-lg', lang, colors.error)}>
                Due: {formatInr(current.balancePaise)}
              </Text>
              {current.latestBill ? (
                <Pressable
                  onPress={() => {
                    const b = current.latestBill!;
                    void downloadAndSharePdf(
                      `/bills/${b.billId}/pdf`,
                      `${current.name}-${formatMonthLabel(b.month, true)}.pdf`,
                    ).catch(() => undefined);
                  }}
                  style={styles.pdfBtn}
                >
                  <MaterialIcons name="picture-as-pdf" size={16} color={colors.primary} />
                  <Text style={textStyle('label-sm', lang, colors.primary)}>
                    Share {formatMonthLabel(current.latestBill.month)} PDF
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {current ? (
            <PrimaryButton
              label="Open WhatsApp & Mark Sent"
              icon="chat"
              onPress={handleSend}
            />
          ) : null}

          <View style={styles.navRow}>
            <Pressable
              disabled={index <= 0}
              onPress={() => setIndex((i) => Math.max(0, i - 1))}
              style={[styles.navBtn, index <= 0 && { opacity: 0.4 }]}
            >
              <Text style={textStyle('label-sm', lang, colors['on-surface'])}>← Prev</Text>
            </Pressable>
            <Pressable onPress={handleReset}>
              <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>Reset Today</Text>
            </Pressable>
            <Pressable
              disabled={index + 1 >= customers.length}
              onPress={() => setIndex((i) => Math.min(customers.length - 1, i + 1))}
              style={[styles.navBtn, index + 1 >= customers.length && { opacity: 0.4 }]}
            >
              <Text style={textStyle('label-sm', lang, colors['on-surface'])}>Next →</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: spacing['gutter-md'],
  },
  sheet: {
    backgroundColor: colors['surface-container-lowest'],
    borderRadius: borderRadius.lg,
    padding: spacing['gutter-lg'],
    gap: spacing['gutter-md'],
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: colors['surface-container'],
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: colors.primary, borderRadius: 999 },
  card: {
    padding: spacing['gutter-md'],
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container-low'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    gap: 6,
  },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.primary,
    marginTop: 4,
  },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
  },
});
