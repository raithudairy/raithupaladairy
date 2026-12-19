import {
  formatBusinessDate,
  formatIndianPhone,
  formatInr,
  formatIstDateTime,
  formatMonthLabel,
  type ReceiptDTO,
} from '@raithupaladairy/shared';

interface ReceiptModalProps {
  receipt: ReceiptDTO;
  onClose: () => void;
}

const METHOD_LABEL: Record<ReceiptDTO['method'], string> = {
  cash: 'Cash',
  upi: 'UPI',
  bank: 'Bank Transfer',
  other: 'Other',
};

export default function ReceiptModal({ receipt, onClose }: ReceiptModalProps) {
  const handleAdminDownload = () => {
    // Only rendered when receipt.canDownload === true (Admin only)
    const lines = [
      'RaithuPalaDairy — Payment Receipt',
      `Receipt #: ${receipt.receiptNumber}`,
      `Date: ${formatBusinessDate(receipt.paidOn)}`,
      `Customer: ${receipt.customer.name} (${formatIndianPhone(receipt.customer.phone)})`,
      `Bill Month: ${formatMonthLabel(receipt.billMonth, true)}`,
      `Amount Paid: ${formatInr(receipt.amountPaise)}`,
      `Method: ${METHOD_LABEL[receipt.method]}${receipt.reference ? ` (${receipt.reference})` : ''}`,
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
              Payment Receipt
            </h2>
            <p className="font-label text-label-sm text-on-surface-variant tabular-nums">
              {receipt.receiptNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <div className="rounded-md bg-success-container p-gutter-md text-center flex flex-col gap-1">
          <span className="font-label text-label-sm text-on-success-container">Amount received</span>
          <span className="font-headline text-headline-lg text-on-success-container tabular-nums">
            {formatInr(receipt.amountPaise)}
          </span>
          <span className="font-body text-body-md text-on-success-container tabular-nums">
            {formatBusinessDate(receipt.paidOn)} · {METHOD_LABEL[receipt.method]}
          </span>
        </div>

        <dl className="flex flex-col gap-gutter-xs text-body-md">
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">Customer</dt>
            <dd className="font-label text-label-md text-on-surface text-right">
              {receipt.customer.name}
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">Phone</dt>
            <dd className="text-on-surface tabular-nums">
              {formatIndianPhone(receipt.customer.phone)}
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">Bill month</dt>
            <dd className="text-on-surface tabular-nums">
              {formatMonthLabel(receipt.billMonth, true)}
            </dd>
          </div>
          {receipt.reference && (
            <div className="flex justify-between gap-gutter-sm">
              <dt className="text-on-surface-variant">Reference</dt>
              <dd className="text-on-surface tabular-nums">{receipt.reference}</dd>
            </div>
          )}
          <div className="border-t border-outline-variant my-1" />
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">Total paid (all time)</dt>
            <dd className="font-label text-label-md text-on-surface tabular-nums">
              {formatInr(receipt.totalPaidSoFarPaise)}
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">Remaining balance</dt>
            <dd
              className={`font-label text-label-md tabular-nums ${
                receipt.remainingBalancePaise > 0 ? 'text-error' : 'text-on-surface'
              }`}
            >
              {formatInr(receipt.remainingBalancePaise)}
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">Advance balance</dt>
            <dd className="font-label text-label-md text-primary tabular-nums">
              {formatInr(receipt.advancePaise)}
            </dd>
          </div>
          <div className="flex justify-between gap-gutter-sm">
            <dt className="text-on-surface-variant">Recorded (IST)</dt>
            <dd className="text-on-surface-variant tabular-nums">
              {formatIstDateTime(receipt.recordedAt)}
            </dd>
          </div>
        </dl>

        <footer className="flex items-center justify-end gap-gutter-sm pt-gutter-xs border-t border-outline-variant">
          {!receipt.canDownload && (
            <span className="font-body text-label-sm text-on-surface-variant mr-auto">
              View-only receipt
            </span>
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
              <span>Download</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-gutter-lg rounded-md bg-primary text-on-primary font-label text-label-md"
          >
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}
