import type { NotificationType } from '@raithupaladairy/shared';
import { colors } from '../theme/tokens';

export interface NotificationVisual {
  iconName:
    | 'person-add'
    | 'water-drop'
    | 'event-busy'
    | 'receipt-long'
    | 'payments'
    | 'account-balance-wallet'
    | 'agriculture';
  label: string;
  bgColor: string;
  fgColor: string;
}

const VISUAL_MAP: Record<NotificationType, NotificationVisual> = {
  new_customer: {
    iconName: 'person-add',
    label: 'New customer',
    bgColor: colors['primary-container'],
    fgColor: colors['on-primary-container'],
  },
  milk_entry: {
    iconName: 'water-drop',
    label: 'Milk entry',
    bgColor: colors['success-container'],
    fgColor: colors['on-success-container'],
  },
  grazing_absent: {
    iconName: 'event-busy',
    label: 'Attendance alert',
    bgColor: colors['warning-container'],
    fgColor: colors['on-warning-container'],
  },
  bill_generated: {
    iconName: 'receipt-long',
    label: 'Bill ready',
    bgColor: colors['accent-container'],
    fgColor: colors['on-accent-container'],
  },
  payment_recorded: {
    iconName: 'payments',
    label: 'Payment',
    bgColor: colors['success-container'],
    fgColor: colors['on-success-container'],
  },
  worker_payment_recorded: {
    iconName: 'account-balance-wallet',
    label: 'Worker payment',
    bgColor: colors['secondary-container'],
    fgColor: colors['on-secondary-container'],
  },
  farmer_supply_recorded: {
    iconName: 'agriculture',
    label: 'Milk supply',
    bgColor: colors['success-container'],
    fgColor: colors['on-success-container'],
  },
  farmer_payment_recorded: {
    iconName: 'payments',
    label: 'Farmer payment',
    bgColor: colors['secondary-container'],
    fgColor: colors['on-secondary-container'],
  },
};

export function getNotificationVisual(type: NotificationType): NotificationVisual {
  return VISUAL_MAP[type] ?? VISUAL_MAP.milk_entry;
}
