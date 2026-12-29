import type { AuditActorRef, PersonSummary, PublicUser } from '@raithupaladairy/shared';
import type { Types } from 'mongoose';
import type { IUser } from '../models/User.js';

export type UserLean = IUser & { _id: Types.ObjectId };

export function toPublicUser(user: UserLean): PublicUser {
  return {
    id: user._id.toString(),
    name: user.name,
    phone: user.phone,
    email: user.email ?? null,
    emailVerified: user.emailVerified ?? false,
    role: user.role,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword ?? false,
    preferredLanguage: user.preferredLanguage ?? 'en',
    deactivatedAt: user.deactivatedAt ? new Date(user.deactivatedAt).toISOString() : null,
    deactivationReason: user.deactivationReason ?? null,
    createdAt: new Date(user.createdAt).toISOString(),
    updatedAt: new Date(user.updatedAt).toISOString(),
  };
}

export function toPersonSummary(
  user: UserLean,
  actorMap: Map<string, string>,
  extras?: { dailyWagePaise?: number | null; monthlySalaryPaise?: number | null },
): PersonSummary {
  const ref = (id: Types.ObjectId | null | undefined): AuditActorRef | null => {
    if (!id) return null;
    const idStr = id.toString();
    const name = actorMap.get(idStr);
    return name ? { id: idStr, name } : { id: idStr, name: 'Admin' };
  };

  return {
    ...toPublicUser(user),
    ...(user.role === 'customer'
      ? {
          deliverySchedule: user.deliverySchedule ?? null,
          customerCode: user.customerCode ?? null,
          customerType: user.customerType ?? 'regular',
          customPricePaisePerLitre: user.customPricePaisePerLitre ?? null,
        }
      : {}),
    ...(user.role === 'grazing' ? { dailyWagePaise: extras?.dailyWagePaise ?? null } : {}),
    ...(user.role === 'buffalo'
      ? { monthlySalaryPaise: extras?.monthlySalaryPaise ?? null }
      : {}),
    createdBy: ref(user.createdBy),
    updatedBy: ref(user.updatedBy),
    deactivatedBy: ref(user.deactivatedBy),
  };
}
