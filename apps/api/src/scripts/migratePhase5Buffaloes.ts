import { fileURLToPath } from 'node:url';
import path from 'node:path';
import mongoose, { type Types } from 'mongoose';
import { getIstDate } from '@raithupaladairy/shared';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { BuffaloModel } from '../models/Buffalo.js';
import { BuffaloProductionModel } from '../models/BuffaloProduction.js';
import { BuffaloStatusHistoryModel } from '../models/BuffaloStatusHistory.js';
import { CalfModel } from '../models/Calf.js';

export interface Phase5MigrationResult {
  dryRun: boolean;
  buffaloesScanned: number;
  buffaloesBackfilled: number;
  statusHistoryCreated: number;
  indexesSynced: boolean;
}

/**
 * Safe, idempotent migration for Phase 5 (Buffaloes & Calves).
 * - Backfills any missing Phase 5 fields on existing `buffaloes` documents
 *   without overwriting existing valid data.
 * - Creates one initial `buffalo_status_history` entry for any buffalo that
 *   has zero history entries.
 * - Ensures indexes exist on `buffaloes`, `buffalo_production`, `calves`,
 *   and `buffalo_status_history`.
 */
export async function migratePhase5Buffaloes(options?: {
  dryRun?: boolean;
}): Promise<Phase5MigrationResult> {
  const dryRun = options?.dryRun === true;
  const collection = mongoose.connection.collection('buffaloes');
  const docs = await collection.find({}).toArray();

  let buffaloesBackfilled = 0;
  let statusHistoryCreated = 0;

  for (const doc of docs) {
    const patch: Record<string, unknown> = {};

    if (doc.sellerReportedMl === undefined || doc.sellerReportedMl === null) {
      patch.sellerReportedMl = 0;
    }
    if (doc.deliveryDate === undefined) {
      patch.deliveryDate = null;
    }
    if (doc.status === undefined || doc.status === null) {
      patch.status = 'milk_giving';
    }
    if (doc.state === undefined || doc.state === null) {
      patch.state = 'active';
    }
    if (doc.stateDate === undefined) {
      patch.stateDate = null;
    }
    if (doc.stateReason === undefined) {
      patch.stateReason = null;
    }
    if (doc.motherId === undefined) {
      patch.motherId = null;
    }
    if (doc.dob === undefined) {
      patch.dob = null;
    }
    if (doc.updatedBy === undefined) {
      patch.updatedBy = null;
    }

    if (Object.keys(patch).length > 0) {
      buffaloesBackfilled += 1;
      if (!dryRun) {
        await collection.updateOne({ _id: doc._id }, { $set: patch });
      }
    }

    const existingHistoryCount = await BuffaloStatusHistoryModel.countDocuments({
      buffaloId: doc._id as Types.ObjectId,
    }).exec();

    if (existingHistoryCount === 0 && doc.createdBy) {
      statusHistoryCreated += 1;
      const effectiveStatus = (patch.status ?? doc.status ?? 'milk_giving') as
        | 'dry'
        | 'milk_giving'
        | 'pregnant';
      const createdAt = doc.createdAt instanceof Date ? doc.createdAt : new Date();
      const changedOn = getIstDate(createdAt);

      if (!dryRun) {
        await BuffaloStatusHistoryModel.create({
          buffaloId: doc._id as Types.ObjectId,
          status: effectiveStatus,
          changedOn,
          changedBy: doc.createdBy as Types.ObjectId,
        });
      }
    }
  }

  let indexesSynced = false;
  if (!dryRun) {
    await Promise.all([
      BuffaloModel.createIndexes(),
      BuffaloProductionModel.createIndexes(),
      CalfModel.createIndexes(),
      BuffaloStatusHistoryModel.createIndexes(),
    ]);
    indexesSynced = true;
  }

  return {
    dryRun,
    buffaloesScanned: docs.length,
    buffaloesBackfilled,
    statusHistoryCreated,
    indexesSynced,
  };
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const dryRun = process.argv.includes('--dry-run');
  (async () => {
    try {
      await connectDatabase();
      const result = await migratePhase5Buffaloes({ dryRun });
      console.info(
        `[migrate:phase5] ${dryRun ? '(dry-run) ' : ''}scanned=${result.buffaloesScanned} backfilled=${result.buffaloesBackfilled} statusHistoryCreated=${result.statusHistoryCreated} indexesSynced=${result.indexesSynced}`,
      );
      await disconnectDatabase();
      process.exit(0);
    } catch (err) {
      console.error('[migrate:phase5] failed:', err instanceof Error ? err.message : err);
      await disconnectDatabase().catch(() => undefined);
      process.exit(1);
    }
  })();
}
