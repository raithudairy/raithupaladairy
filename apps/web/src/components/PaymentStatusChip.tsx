import type { PaymentStatus } from '@raithupaladairy/shared';
import { useLanguage } from '../context/LanguageContext';

export function PaymentStatusChip({ status }: { status: PaymentStatus }) {
  const { t } = useLanguage();
  if (status === 'paid') {
    return (
      <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm whitespace-nowrap">
        {t('statusPaid')}
      </span>
    );
  }
  if (status === 'partially_paid') {
    return (
      <span className="px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm whitespace-nowrap">
        {t('statusPartiallyPaid')}
      </span>
    );
  }
  return (
    <span className="px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm whitespace-nowrap">
      {t('statusUnpaid')}
    </span>
  );
}
