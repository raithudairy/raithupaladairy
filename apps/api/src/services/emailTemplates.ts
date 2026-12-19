import {
  APP_NAME,
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatLitres,
  formatMonthLabel,
  type PaymentMethod,
} from '@raithupaladairy/shared';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapHtml(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" /><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:24px;background:#FAF8F3;font-family:Inter,Arial,sans-serif;color:#2F4F2F;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #C2C9BB;border-radius:16px;overflow:hidden;">
    <div style="background:#4F7942;color:#FFFFFF;padding:18px 24px;">
      <strong style="font-size:18px;">${escapeHtml(APP_NAME)}</strong>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;">
      ${bodyHtml}
    </div>
    <div style="padding:14px 24px;background:#F1E9D6;font-size:12px;color:#42493E;">
      This is an automated message from ${escapeHtml(APP_NAME)}.
    </div>
  </div>
</body>
</html>`;
}

export function buildNewRegistrationEmail(params: {
  customerName: string;
  customerPhone: string;
}): { subject: string; htmlContent: string; textContent: string } {
  const formattedPhone = formatIndianPhone(params.customerPhone);
  const subject = `New customer registered: ${params.customerName}`;
  const textContent = [
    `A new customer has registered on ${APP_NAME}.`,
    `Name: ${params.customerName}`,
    `Phone: ${formattedPhone}`,
    `You can view them in the Admin Portal under People -> Customers.`,
  ].join('\n');
  const htmlContent = wrapHtml(
    subject,
    `<h2 style="margin:0 0 12px;font-size:18px;color:#2F4F2F;">New customer registered</h2>
     <p style="margin:0 0 12px;">A new customer has just created an account on ${escapeHtml(APP_NAME)}.</p>
     <table style="width:100%;border-collapse:collapse;background:#FAF8F3;border:1px solid #C2C9BB;border-radius:8px;">
       <tr><td style="padding:10px 12px;font-weight:600;color:#42493E;">Name</td><td style="padding:10px 12px;">${escapeHtml(params.customerName)}</td></tr>
       <tr><td style="padding:10px 12px;font-weight:600;color:#42493E;">Phone</td><td style="padding:10px 12px;">${escapeHtml(formattedPhone)}</td></tr>
     </table>`,
  );
  return { subject, htmlContent, textContent };
}

export function buildBillPdfEmail(params: {
  customerName: string;
  month: string;
  totalMl: number;
  milkChargesPaise: number;
  previousDuePaise: number;
  advanceAppliedPaise: number;
  finalAmountPaise: number;
  regenerated: boolean;
}): { subject: string; htmlContent: string; textContent: string } {
  const monthLabel = formatMonthLabel(params.month, true);
  const verb = params.regenerated ? 'updated' : 'ready';
  const subject = params.regenerated
    ? `Updated milk bill for ${monthLabel} — ${APP_NAME}`
    : `Your milk bill for ${monthLabel} — ${APP_NAME}`;

  const textLines = [
    `Hello ${params.customerName},`,
    ``,
    `Your ${APP_NAME} milk bill for ${monthLabel} is ${verb}. The PDF bill is attached to this email.`,
    `Total Milk: ${formatLitres(params.totalMl)}`,
    `Milk Charges: ${formatInr(params.milkChargesPaise)}`,
  ];
  if (params.previousDuePaise > 0) {
    textLines.push(`Previous Due: ${formatInr(params.previousDuePaise)}`);
  }
  if (params.advanceAppliedPaise > 0) {
    textLines.push(`Advance Applied: -${formatInr(params.advanceAppliedPaise)}`);
  }
  textLines.push(`Final Amount: ${formatInr(params.finalAmountPaise)}`);
  const textContent = textLines.join('\n');

  const htmlContent = wrapHtml(
    subject,
    `<h2 style="margin:0 0 12px;font-size:18px;color:#2F4F2F;">${params.regenerated ? 'Updated milk bill' : 'Monthly milk bill'}</h2>
     <p style="margin:0 0 12px;">Hello ${escapeHtml(params.customerName)},</p>
     <p style="margin:0 0 14px;">Your milk bill for <strong>${escapeHtml(monthLabel)}</strong> is ${verb}. Please find the detailed PDF attached.</p>
     <table style="width:100%;border-collapse:collapse;background:#FAF8F3;border:1px solid #C2C9BB;border-radius:8px;">
       <tr><td style="padding:8px 12px;color:#42493E;">Total Milk</td><td style="padding:8px 12px;text-align:right;font-weight:600;">${escapeHtml(formatLitres(params.totalMl))}</td></tr>
       <tr><td style="padding:8px 12px;color:#42493E;">Milk Charges</td><td style="padding:8px 12px;text-align:right;">${escapeHtml(formatInr(params.milkChargesPaise))}</td></tr>
       ${params.previousDuePaise > 0 ? `<tr><td style="padding:8px 12px;color:#B3402F;">Previous Due</td><td style="padding:8px 12px;text-align:right;color:#B3402F;">${escapeHtml(formatInr(params.previousDuePaise))}</td></tr>` : ''}
       ${params.advanceAppliedPaise > 0 ? `<tr><td style="padding:8px 12px;color:#4F7942;">Advance Applied</td><td style="padding:8px 12px;text-align:right;color:#4F7942;">- ${escapeHtml(formatInr(params.advanceAppliedPaise))}</td></tr>` : ''}
       <tr style="border-top:1px solid #C2C9BB;"><td style="padding:10px 12px;font-weight:700;">Final Amount</td><td style="padding:10px 12px;text-align:right;font-weight:700;">${escapeHtml(formatInr(params.finalAmountPaise))}</td></tr>
     </table>`,
  );

  return { subject, htmlContent, textContent };
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank Transfer',
  other: 'Other',
};

export function buildPaymentReceiptEmail(params: {
  customerName: string;
  receiptNumber: string;
  billMonth: string;
  amountPaise: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  totalPaidForMonthPaise: number;
  remainingBalancePaise: number;
  advancePaise: number;
}): { subject: string; htmlContent: string; textContent: string } {
  const monthLabel = formatMonthLabel(params.billMonth, true);
  const subject = `Payment receipt ${params.receiptNumber} (${formatInr(params.amountPaise)}) — ${APP_NAME}`;
  const methodLabel = METHOD_LABELS[params.method] ?? params.method;

  const textLines = [
    `Hello ${params.customerName},`,
    ``,
    `Thank you! We received your payment for ${monthLabel}.`,
    `Receipt Number: ${params.receiptNumber}`,
    `Amount Paid: ${formatInr(params.amountPaise)}`,
    `Paid On: ${formatBusinessDate(params.paidOn)}`,
    `Method: ${methodLabel}${params.reference ? ` (Ref: ${params.reference})` : ''}`,
    `Total Paid for ${monthLabel}: ${formatInr(params.totalPaidForMonthPaise)}`,
    params.advancePaise > 0
      ? `Advance Balance: ${formatInr(params.advancePaise)}`
      : `Remaining Balance: ${formatInr(params.remainingBalancePaise)}`,
  ];

  const htmlContent = wrapHtml(
    subject,
    `<h2 style="margin:0 0 12px;font-size:18px;color:#2F4F2F;">Payment received</h2>
     <p style="margin:0 0 12px;">Hello ${escapeHtml(params.customerName)},</p>
     <p style="margin:0 0 14px;">Thank you for your payment for <strong>${escapeHtml(monthLabel)}</strong>.</p>
     <table style="width:100%;border-collapse:collapse;background:#FAF8F3;border:1px solid #C2C9BB;border-radius:8px;">
       <tr><td style="padding:8px 12px;color:#42493E;">Receipt #</td><td style="padding:8px 12px;text-align:right;font-weight:600;">${escapeHtml(params.receiptNumber)}</td></tr>
       <tr><td style="padding:8px 12px;color:#42493E;">Amount Paid</td><td style="padding:8px 12px;text-align:right;font-weight:700;color:#4F7942;">${escapeHtml(formatInr(params.amountPaise))}</td></tr>
       <tr><td style="padding:8px 12px;color:#42493E;">Date</td><td style="padding:8px 12px;text-align:right;">${escapeHtml(formatBusinessDate(params.paidOn))}</td></tr>
       <tr><td style="padding:8px 12px;color:#42493E;">Method</td><td style="padding:8px 12px;text-align:right;">${escapeHtml(methodLabel)}${params.reference ? ` · ${escapeHtml(params.reference)}` : ''}</td></tr>
       <tr><td style="padding:8px 12px;color:#42493E;">Total Paid (${escapeHtml(monthLabel)})</td><td style="padding:8px 12px;text-align:right;">${escapeHtml(formatInr(params.totalPaidForMonthPaise))}</td></tr>
       <tr style="border-top:1px solid #C2C9BB;">
         <td style="padding:10px 12px;font-weight:600;">${params.advancePaise > 0 ? 'Advance Balance' : 'Remaining Balance'}</td>
         <td style="padding:10px 12px;text-align:right;font-weight:700;color:${params.advancePaise > 0 ? '#4F7942' : '#2F4F2F'};">${escapeHtml(formatInr(params.advancePaise > 0 ? params.advancePaise : params.remainingBalancePaise))}</td>
       </tr>
     </table>`,
  );

  return { subject, htmlContent, textContent: textLines.join('\n') };
}

export function buildOtpEmail(params: {
  recipientName: string;
  code: string;
  purpose: 'verify_email' | 'reset_password';
  expiryMinutes: number;
}): { subject: string; htmlContent: string; textContent: string } {
  const isReset = params.purpose === 'reset_password';
  const subject = isReset
    ? `Your password reset code — ${APP_NAME}`
    : `Verify your email address — ${APP_NAME}`;
  const intro = isReset
    ? 'Use the 6-digit code below to reset your password.'
    : 'Use the 6-digit code below to verify your email address.';

  const textContent = [
    `Hello ${params.recipientName},`,
    ``,
    `${intro}`,
    ``,
    `OTP Code: ${params.code}`,
    ``,
    `This code expires in ${params.expiryMinutes} minutes. If you did not request this, you can safely ignore this email.`,
  ].join('\n');

  const htmlContent = wrapHtml(
    subject,
    `<h2 style="margin:0 0 12px;font-size:18px;color:#2F4F2F;">${isReset ? 'Password reset code' : 'Verify your email'}</h2>
     <p style="margin:0 0 12px;">Hello ${escapeHtml(params.recipientName)},</p>
     <p style="margin:0 0 16px;">${escapeHtml(intro)}</p>
     <div style="text-align:center;margin:16px 0;padding:16px;background:#F1E9D6;border:1px solid #C2C9BB;border-radius:12px;">
       <span style="font-size:28px;font-weight:700;letter-spacing:8px;color:#2F4F2F;font-variant-numeric:tabular-nums;">${escapeHtml(params.code)}</span>
     </div>
     <p style="margin:12px 0 0;color:#42493E;font-size:13px;">This code expires in <strong>${params.expiryMinutes} minutes</strong>. If you did not request this, please ignore this email.</p>`,
  );

  return { subject, htmlContent, textContent };
}
