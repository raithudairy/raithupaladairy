import type { PaymentStatus } from '@raithupaladairy/shared';
import { useLanguage } from '../context/LanguageContext';

export function PaymentStatusChip({ status }: { status: PaymentStatus }) {
  const { t } = useLanguage();
  if (status === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm whitespace-nowrap">
        <span aria-hidden="true">✓</span>
        <span>{t('statusPaid')}</span>
      </span>
    );
  }
  if (status === 'partially_paid') {
    return (
      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm whitespace-nowrap">
        <span aria-hidden="true">⏳</span>
        <span>{t('statusPartiallyPaid')}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm whitespace-nowrap">
      <span aria-hidden="true">!</span>
      <span>{t('statusUnpaid')}</span>
    </span>
  );
}
