import type { AuditActorRef } from '@raithupaladairy/shared';
import type { Types } from 'mongoose';
import { UserModel } from '../models/User.js';

export async function fetchActorNameMap(
  ids: (Types.ObjectId | null | undefined)[],
): Promise<Map<string, string>> {
  const unique = new Set<string>();
  for (const id of ids) {
    if (id) unique.add(id.toString());
  }
  if (unique.size === 0) return new Map();

  const docs = await UserModel.find({ _id: { $in: Array.from(unique) } })
    .select('_id name')
    .lean<{ _id: Types.ObjectId; name: string }[]>()
    .exec();

  const map = new Map<string, string>();
  for (const doc of docs) {
    map.set(doc._id.toString(), doc.name);
  }
  return map;
}

export function toActorRef(
  id: Types.ObjectId | null | undefined,
  actorMap: Map<string, string>,
): AuditActorRef | null {
  if (!id) return null;
  const key = id.toString();
  return { id: key, name: actorMap.get(key) ?? 'Admin' };
}
