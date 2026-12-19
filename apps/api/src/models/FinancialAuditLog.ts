import mongoose, { type Model, type Types } from 'mongoose';
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  type AuditAction,
  type AuditEntityType,
} from '@raithupaladairy/shared';

export interface IFinancialAuditLog {
  entityType: AuditEntityType;
  entityId: Types.ObjectId;
  action: AuditAction;
  actorId: Types.ObjectId;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
  createdAt: Date;
}

const financialAuditLogSchema = new mongoose.Schema<IFinancialAuditLog>(
  {
    entityType: { type: String, enum: AUDIT_ENTITY_TYPES, required: true },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    reason: { type: String, default: null, maxlength: 300 },
  },
  {
    collection: 'financial_audit_logs',
    timestamps: { createdAt: true, updatedAt: false },
  },
);

financialAuditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
financialAuditLogSchema.index({ createdAt: -1 });

export const FinancialAuditLogModel: Model<IFinancialAuditLog> =
  mongoose.models.FinancialAuditLog ||
  mongoose.model<IFinancialAuditLog>('FinancialAuditLog', financialAuditLogSchema);
