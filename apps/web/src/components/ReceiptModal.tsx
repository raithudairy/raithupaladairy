import {
  buildWhatsAppReceiptMessage,
  buildWhatsAppUrl,
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatIstDateTime,
  formatMonthLabel,
  type ReceiptDTO,
} from '@raithupaladairy/shared';

import { useLanguage } from '../context/LanguageContext';

interface ReceiptModalProps {
  receipt: ReceiptDTO;
  onClose: () => void;
}

const METHOD_LABEL_KEYS: Record<ReceiptDTO['method'], 'methodCash' | 'methodUpi' | 'methodBankTransfer' | 'methodOther'> = {
  cash: 'methodCash',
  upi: 'methodUpi',
  bank: 'methodBankTransfer',
  other: 'methodOther',
};

export default function ReceiptModal({ receipt, onClose }: ReceiptModalProps) {
  const { lang, t } = useLanguage();
  const waUrl = buildWhatsAppUrl(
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
  const handleAdminDownload = () => {
    // Only rendered when receipt.canDownload === true (Admin only)
    const lines = [
      'RaithuPalaDairy — Payment Receipt',
      `Receipt #: ${receipt.receiptNumber}`,
      `Date: ${formatBusinessDate(receipt.paidOn)}`,
      `Customer: ${receipt.customer.name} (${formatIndianPhone(receipt.customer.phone)})`,
      `Bill Month: ${formatMonthLabel(receipt.billMonth, true)}`,
      `Amount Paid: ${formatInr(receipt.amountPaise)}`,
      `Method: ${t(METHOD_LABEL_KEYS[receipt.method])}${receipt.reference ? ` (${receipt.reference})` : ''}`,
      `Bill Amount: ${formatInr(receipt.billFinalAmountPaise)}`,
      `Total Paid (this month): ${formatInr(receipt.totalPaidForMonthPaise)}`,
      `Total Paid (all time): ${formatInr(receipt.totalPaidSoFarPaise)}`,
      `Remaining Balance: ${formatInr(receipt.remainingBalancePaise)}`,
      `Advance Available: ${formatInr(receipt.advancePaise)}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Receipt-${receipt.receiptNumber}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-on-surface/40 flex items-center justify-center p-gutter-md"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="receiptTitle"
        className="w-full max-w-md bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-xl flex flex-col gap-gutter-md"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-gutter-sm border-b border-outline-variant pb-gutter-sm">
          <div>
            <h2 id="receiptTitle" className="font-headline text-headline-sm text-on-surface">
              {t('receiptTitle')}
            </h2>
            <p className="font-label text-label-sm text-on-surface-variant tabular-nums">
              {receipt.receiptNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('closeReceipt')}
            className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <div className="rounded-md bg-success-container p-gutter-md text-center flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-success-container">{t('amountReceived')}</span>
          <span className="font-headline text-headline-lg text-on-success-container tabular-nums">
            {formatInr(receipt.amountPaise)}
          </span>
          <span className="font-body text-body-md text-on-success-container tabular-nums">
            {formatBusinessDate(receipt.paidOn)} · {t(METHOD_LABEL_KEYS[receipt.method])}
          </span>
        </div>

        <dl className="flex flex-col gap-gutter-xs text-body-md">
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">{t('customerLabel')}</dt>
            <dd className="font-label text-label-md text-on-surface text-right">
              {receipt.customer.name}
              {receipt.customer.customerCode ? ` (${receipt.customer.customerCode})` : ''}
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">{t('phoneLabel')}</dt>
            <dd className="text-on-surface tabular-nums">
              {formatIndianPhone(receipt.customer.phone)}
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">{t('billMonthLabel')}</dt>
            <dd className="text-on-surface tabular-nums">
              {formatMonthLabel(receipt.billMonth, true)}
            </dd>
          </div>
          {receipt.reference && (
            <div className="flex justify-between gap-gutter-sm">
              <dt className="text-on-surface-variant">{t('referenceLabel')}</dt>
              <dd className="text-on-surface tabular-nums">{receipt.reference}</dd>
            </div>
          )}
          <div className="border-t border-outline-variant my-1" />
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">{t('totalPaidAllTime')}</dt>
            <dd className="font-label text-label-md text-on-surface tabular-nums">
              {formatInr(receipt.totalPaidSoFarPaise)}
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">{t('remainingBalance')}</dt>
            <dd
              className={`font-label text-label-md tabular-nums ${
                receipt.remainingBalancePaise > 0 ? 'text-error' : 'text-on-surface'
              }`}
            >
              {formatInr(receipt.remainingBalancePaise)}
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">{t('advanceBalance')}</dt>
            <dd className="font-label text-label-md text-primary tabular-nums">
              {formatInr(receipt.advancePaise)}
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">{t('recordedIst')}</dt>
            <dd className="text-on-surface-variant tabular-nums">
              {formatIstDateTime(receipt.recordedAt)}
            </dd>
          </div>
        </dl>

        <footer className="flex items-center justify-end gap-gutter-sm pt-gutter-xs border-t border-outline-variant">
          {!receipt.canDownload && (
            <span className="font-body text-label-sm text-on-surface-variant mr-auto">
              {t('receiptViewOnlyNote')}
            </span>
          )}
          {receipt.canDownload && waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md rounded-md bg-success-container text-on-success-container border border-primary/20 font-label text-label-md hover:opacity-90"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                chat
              </span>
              <span>{t('whatsappReceiptBtn')}</span>
            </a>
          )}
          {receipt.canDownload && (
            <button
              type="button"
              onClick={handleAdminDownload}
              className="inline-flex items-center gap-gutter-xs min-h-[44px] px-gutter-md rounded-md bg-surface-container-lowest text-primary border border-primary font-label text-label-md hover:bg-success-container"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                download
              </span>
              <span>{t('commonDownload')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-md"
          >
            {t('commonClose')}
          </button>
        </footer>
      </div>
    </div>
  );
}
