import type { NotificationType } from '@raithupaladairy/shared';

export interface NotificationVisual {
  icon: string;
  label: string;
  iconWrapClass: string;
}

const VISUAL_MAP: Record<NotificationType, NotificationVisual> = {
  new_customer: {
    icon: 'person_add',
    label: 'New customer',
    iconWrapClass: 'bg-primary-container text-on-primary-container',
  },
  milk_entry: {
    icon: 'water_drop',
    label: 'Milk entry',
    iconWrapClass: 'bg-success-container text-on-success-container',
  },
  grazing_absent: {
    icon: 'event_busy',
    label: 'Attendance alert',
    iconWrapClass: 'bg-warning-container text-on-warning-container',
  },
  bill_generated: {
    icon: 'receipt_long',
    label: 'Bill ready',
    iconWrapClass: 'bg-accent-container text-on-accent-container',
  },
  payment_recorded: {
    icon: 'payments',
    label: 'Payment',
    iconWrapClass: 'bg-success-container text-on-success-container',
  },
  worker_payment_recorded: {
    icon: 'account_balance_wallet',
    label: 'Worker payment',
    iconWrapClass: 'bg-secondary-container text-on-secondary-container',
  },
  farmer_supply_recorded: {
    icon: 'agriculture',
    label: 'Milk supply',
    iconWrapClass: 'bg-success-container text-on-success-container',
  },
  farmer_payment_recorded: {
    icon: 'payments',
    label: 'Farmer payment',
    iconWrapClass: 'bg-secondary-container text-on-secondary-container',
  },
};

export function getNotificationVisual(type: NotificationType): NotificationVisual {
  return VISUAL_MAP[type] ?? VISUAL_MAP.milk_entry;
}
