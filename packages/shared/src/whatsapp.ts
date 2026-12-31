import { formatBusinessDate } from './dates.js';
import { formatMonthLabel } from './dates.js';
import type { PreferredLanguage } from './schemas.js';
import { formatLitres } from './milk.js';
import { formatInr } from './money.js';

function toWhatsAppDigits(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

/**
 * Builds an official WhatsApp click-to-chat URL with pre-filled message text.
 * Returns null if the phone number cannot be normalized to digits.
 */
export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const waPhone = toWhatsAppDigits(phone);
  if (!waPhone) return null;
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
}

function formatNameWithCode(name: string, customerCode?: string | null): string {
  const code = customerCode?.trim();
  return code ? `${name} (${code})` : name;
}

export function buildWhatsAppBillMessage(params: {
  lang: PreferredLanguage;
  customerName: string;
  customerCode?: string | null;
  month: string;
  totalMl: number;
  pricePaisePerLitre: number;
  milkChargesPaise: number;
  previousDuePaise: number;
  advanceAppliedPaise: number;
  finalAmountPaise: number;
  paidForMonthPaise: number;
  remainingForMonthPaise: number;
}): string {
  const monthLabel = formatMonthLabel(params.month, true);
  const customerLabel = formatNameWithCode(params.customerName, params.customerCode);
  const qty = formatLitres(params.totalMl);
  const rate = formatInr(params.pricePaisePerLitre);
  const milkCharges = formatInr(params.milkChargesPaise);
  const finalAmt = formatInr(params.finalAmountPaise);
  const paid = formatInr(params.paidForMonthPaise);
  const due = formatInr(Math.max(0, params.remainingForMonthPaise));

  if (params.lang === 'te') {
    const lines = [
      'RaithuPalaDairy (రైతు పాలు)',
      `బిల్లు — ${monthLabel}`,
      `కస్టమర్: ${customerLabel}`,
      `పాలు: ${qty} × ${rate}/L = ${milkCharges}`,
    ];
    if (params.previousDuePaise > 0) {
      lines.push(`పాత బకాయి: ${formatInr(params.previousDuePaise)}`);
    }
    if (params.advanceAppliedPaise > 0) {
      lines.push(`అడ్వాన్స్ తగ్గింపు: -${formatInr(params.advanceAppliedPaise)}`);
    }
    lines.push(`మొత్తం బిల్లు: ${finalAmt}`);
    lines.push(`చెల్లించిన మొత్తం: ${paid}`);
    lines.push(
      params.remainingForMonthPaise > 0 ? `మిగిలిన బకాయి: ${due}` : 'స్థితి: పూర్తిగా చెల్లించారు',
    );
    lines.push('', 'ధన్యవాదాలు!');
    return lines.join('\n');
  }

  const lines = [
    'RaithuPalaDairy (రైతు పాలు)',
    `Bill — ${monthLabel}`,
    `Customer: ${customerLabel}`,
    `Milk: ${qty} × ${rate}/L = ${milkCharges}`,
  ];
  if (params.previousDuePaise > 0) {
    lines.push(`Previous Due: ${formatInr(params.previousDuePaise)}`);
  }
  if (params.advanceAppliedPaise > 0) {
    lines.push(`Advance Applied: -${formatInr(params.advanceAppliedPaise)}`);
  }
  lines.push(`Total Payable: ${finalAmt}`);
  lines.push(`Paid: ${paid}`);
  lines.push(params.remainingForMonthPaise > 0 ? `Remaining Due: ${due}` : 'Status: Paid in full');
  lines.push('', 'Thank you!');
  return lines.join('\n');
}

export function buildWhatsAppPaymentReminderMessage(params: {
  lang: PreferredLanguage;
  customerName: string;
  customerCode?: string | null;
  duePaise: number;
  month?: string | null;
  bill?: {
    month: string;
    totalMl: number;
    pricePaisePerLitre: number;
    milkChargesPaise: number;
    previousDuePaise: number;
    advanceAppliedPaise: number;
    finalAmountPaise: number;
    paidForMonthPaise: number;
    remainingForMonthPaise: number;
  } | null;
}): string {
  const customerLabel = formatNameWithCode(params.customerName, params.customerCode);

  if (params.bill) {
    const b = params.bill;
    const monthLabel = formatMonthLabel(b.month, true);
    const qty = formatLitres(b.totalMl);
    const rate = formatInr(b.pricePaisePerLitre);
    const milkCharges = formatInr(b.milkChargesPaise);
    const finalAmt = formatInr(b.finalAmountPaise);
    const paid = formatInr(b.paidForMonthPaise);
    const due = formatInr(Math.max(0, params.duePaise || b.remainingForMonthPaise));

    if (params.lang === 'te') {
      const lines = [
        'RaithuPalaDairy (రైతు పాలు)',
        `నమస్కారం ${customerLabel},`,
        `${monthLabel} పాల బిల్లు వివరాలు:`,
        `మొత్తం పాలు: ${qty} × ${rate}/L = ${milkCharges}`,
      ];
      if (b.previousDuePaise > 0) lines.push(`పాత బకాయి: ${formatInr(b.previousDuePaise)}`);
      if (b.advanceAppliedPaise > 0) lines.push(`అడ్వాన్స్ తగ్గింపు: -${formatInr(b.advanceAppliedPaise)}`);
      lines.push(`మొత్తం బిల్లు: ${finalAmt}`);
      lines.push(`చెల్లించినది: ${paid}`);
      lines.push(`మిగిలిన బకాయి: ${due}`);
      lines.push('', 'దయచేసి వీలైనంత త్వరగా చెల్లించగలరు.', 'ధన్యవాదాలు!');
      return lines.join('\n');
    }

    const lines = [
      'RaithuPalaDairy',
      `Hello ${customerLabel},`,
      `Milk Bill Reminder — ${monthLabel}:`,
      `Total Milk: ${qty} × ${rate}/L = ${milkCharges}`,
    ];
    if (b.previousDuePaise > 0) lines.push(`Previous Due: ${formatInr(b.previousDuePaise)}`);
    if (b.advanceAppliedPaise > 0) lines.push(`Advance Applied: -${formatInr(b.advanceAppliedPaise)}`);
    lines.push(`Total Bill: ${finalAmt}`);
    lines.push(`Paid: ${paid}`);
    lines.push(`Balance Due: ${due}`);
    lines.push('', 'Please arrange payment at your convenience.', 'Thank you!');
    return lines.join('\n');
  }

  const due = formatInr(Math.max(0, params.duePaise));
  const monthPart = params.month ? formatMonthLabel(params.month, true) : null;

  if (params.lang === 'te') {
    return [
      'RaithuPalaDairy (రైతు పాలు)',
      `నమస్కారం ${customerLabel},`,
      monthPart
        ? `${monthPart} నెలకు మీ పాల బిల్లు బకాయి ${due} పెండింగ్‌లో ఉంది.`
        : `మీ పాల బిల్లు బకాయి ${due} పెండింగ్‌లో ఉంది.`,
      'దయచేసి వీలైనంత త్వరగా చెల్లించగలరు.',
      'ధన్యవాదాలు!',
    ].join('\n');
  }

  return [
    'RaithuPalaDairy',
    `Hello ${customerLabel},`,
    monthPart
      ? `Friendly reminder: your milk bill balance for ${monthPart} is ${due}.`
      : `Friendly reminder: your total milk bill balance due is ${due}.`,
    'Please arrange payment at your convenience.',
    'Thank you!',
  ].join('\n');
}

export function buildWhatsAppReceiptMessage(params: {
  lang: PreferredLanguage;
  customerName: string;
  customerCode?: string | null;
  receiptNumber: string;
  billMonth: string;
  amountPaise: number;
  paidOn: string;
  method: string;
  remainingBalancePaise: number;
}): string {
  const customerLabel = formatNameWithCode(params.customerName, params.customerCode);
  const monthLabel = formatMonthLabel(params.billMonth, true);
  const amount = formatInr(params.amountPaise);
  const dateLabel = formatBusinessDate(params.paidOn);
  const methodLabel = params.method.toUpperCase();
  const balance = formatInr(Math.max(0, params.remainingBalancePaise));

  if (params.lang === 'te') {
    return [
      'RaithuPalaDairy (రైతు పాలు)',
      `చెల్లింపు రశీదు: ${params.receiptNumber}`,
      `కస్టమర్: ${customerLabel}`,
      `నెల: ${monthLabel}`,
      `చెల్లించిన మొత్తం: ${amount} (${methodLabel})`,
      `తేదీ: ${dateLabel}`,
      params.remainingBalancePaise > 0 ? `మిగిలిన బకాయి: ${balance}` : 'బకాయి: ₹0',
      'ధన్యవాదాలు!',
    ].join('\n');
  }

  return [
    'RaithuPalaDairy (రైతు పాలు)',
    `Payment Receipt: ${params.receiptNumber}`,
    `Customer: ${customerLabel}`,
    `Month: ${monthLabel}`,
    `Amount Paid: ${amount} (${methodLabel})`,
    `Date: ${dateLabel}`,
    params.remainingBalancePaise > 0 ? `Remaining Due: ${balance}` : 'Balance Due: ₹0',
    'Thank you!',
  ].join('\n');
}

export function buildWhatsAppFarmerStatementMessage(params: {
  farmerName: string;
  month: string;
  totalMl: number;
  morningMl: number;
  eveningMl: number;
  avgLactometer: number | null;
  earnedPaise: number;
  paidPaise: number;
  remainingPaise: number;
}): string {
  const monthLabel = formatMonthLabel(params.month, true);
  const lines = [
    'RaithuPalaDairy',
    `Hello ${params.farmerName},`,
    `Monthly Milk Supply Statement — ${monthLabel}:`,
    `Total Supplied: ${formatLitres(params.totalMl)} (M: ${formatLitres(params.morningMl)} · E: ${formatLitres(params.eveningMl)})`,
  ];
  if (params.avgLactometer !== null) {
    lines.push(`Avg Lactometer: ${params.avgLactometer.toFixed(1)} CLR`);
  }
  lines.push(`Total Earned: ${formatInr(params.earnedPaise)}`);
  lines.push(`Amount Paid: ${formatInr(params.paidPaise)}`);
  lines.push(
    params.remainingPaise > 0
      ? `Remaining Balance: ${formatInr(params.remainingPaise)}`
      : params.remainingPaise < 0
        ? `Advance Paid: ${formatInr(Math.abs(params.remainingPaise))}`
        : 'Status: Settled in full',
  );
  lines.push('', 'Please see the attached PDF statement for daily details.', 'Thank you!');
  return lines.join('\n');
}
