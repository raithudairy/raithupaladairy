import type { BuffaloState, BuffaloStatus } from '@raithupaladairy/shared';
import { useLanguage } from '../context/LanguageContext';

export const BUFFALO_STATUS_LABELS: Record<BuffaloStatus, string> = {
  milk_giving: 'Milk-giving',
  dry: 'Dry',
  pregnant: 'Pregnant',
};

const BUFFALO_STATUS_KEYS: Record<BuffaloStatus, 'buffaloMilkGiving' | 'buffaloDry' | 'buffaloPregnant'> = {
  milk_giving: 'buffaloMilkGiving',
  dry: 'buffaloDry',
  pregnant: 'buffaloPregnant',
};

const BUFFALO_STATUS_CLASSES: Record<BuffaloStatus, string> = {
  milk_giving:
    'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0 whitespace-nowrap',
  dry:
    'px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm shrink-0 whitespace-nowrap',
  pregnant:
    'px-3 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm shrink-0 whitespace-nowrap',
};

export const BUFFALO_STATE_LABELS: Record<BuffaloState, string> = {
  active: 'Active',
  sold: 'Sold',
  deceased: 'Deceased',
};

const BUFFALO_STATE_KEYS: Record<BuffaloState, 'buffaloActive' | 'buffaloSold' | 'buffaloDeceased'> = {
  active: 'buffaloActive',
  sold: 'buffaloSold',
  deceased: 'buffaloDeceased',
};

const BUFFALO_STATE_CLASSES: Record<BuffaloState, string> = {
  active:
    'px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0 whitespace-nowrap',
  sold:
    'px-3 py-1 rounded-full bg-muted text-on-muted font-label text-label-sm shrink-0 whitespace-nowrap',
  deceased:
    'px-3 py-1 rounded-full bg-error-container text-on-error-container font-label text-label-sm shrink-0 whitespace-nowrap',
};

export function BuffaloStatusChip({ status }: { status: BuffaloStatus }) {
  const { t } = useLanguage();
  return <span className={BUFFALO_STATUS_CLASSES[status]}>{t(BUFFALO_STATUS_KEYS[status])}</span>;
}

export function BuffaloStateChip({ state }: { state: BuffaloState }) {
  const { t } = useLanguage();
  return <span className={BUFFALO_STATE_CLASSES[state]}>{t(BUFFALO_STATE_KEYS[state])}</span>;
}
