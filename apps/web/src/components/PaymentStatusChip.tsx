import type { PaymentStatus } from '@raithupaladairy/shared';

export function PaymentStatusChip({ status }: { status: PaymentStatus }) {
  if (status === 'paid') {
    return (
      <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm whitespace-nowrap">
        Paid
      </span>
    );
  }
  if (status === 'partially_paid') {
    return (
      <span className="px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm whitespace-nowrap">
        Partially paid
      </span>
    );
  }
  return (
    <span className="px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm whitespace-nowrap">
      Unpaid
    </span>
  );
}
