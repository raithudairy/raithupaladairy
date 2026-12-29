import mongoose, { type Document, type Model, type Types } from 'mongoose';
import {
  CUSTOMER_TYPES,
  DELIVERY_SCHEDULES,
  LANGUAGES,
  USER_ROLES,
  type CustomerType,
  type DeliverySchedule,
  type PreferredLanguage,
  type UserRole,
} from '@raithupaladairy/shared';

export interface IUser {
  name: string;
  phone: string;
  email: string | null;
  emailVerified: boolean;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  deactivatedAt: Date | null;
  deactivatedBy: Types.ObjectId | null;
  deactivationReason: string | null;
  mustChangePassword: boolean;
  preferredLanguage: PreferredLanguage;
  deliverySchedule: DeliverySchedule | null;
  customerCode: string | null;
  customerType: CustomerType;
  customPricePaisePerLitre: number | null;
  tokenVersion: number;
  failedLoginCount: number;
  lockedUntil: Date | null;
  createdBy: Types.ObjectId | null;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = IUser & Document<Types.ObjectId>;

const userSchema = new mongoose.Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, required: true, trim: true },
    email: { type: String, default: null, lowercase: true, trim: true },
    emailVerified: { type: Boolean, default: false },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: USER_ROLES, required: true },
    isActive: { type: Boolean, default: true },
    deactivatedAt: { type: Date, default: null },
    deactivatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deactivationReason: { type: String, default: null, trim: true, maxlength: 300 },
    mustChangePassword: { type: Boolean, default: false },
    preferredLanguage: { type: String, enum: LANGUAGES, default: 'en' },
    deliverySchedule: {
      type: String,
      enum: [...DELIVERY_SCHEDULES, null],
      default: null,
    },
    customerCode: {
      type: String,
      default: null,
      trim: true,
      uppercase: true,
      maxlength: 20,
    },
    customerType: {
      type: String,
      enum: CUSTOMER_TYPES,
      default: 'regular',
    },
    customPricePaisePerLitre: {
      type: Number,
      default: null,
      min: 100,
      max: 50000,
    },
    tokenVersion: { type: Number, default: 0 },
    failedLoginCount: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'users',
    timestamps: true,
  },
);

userSchema.index({ phone: 1 }, { unique: true });
userSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: 'string' } } },
);
userSchema.index({ role: 1, isActive: 1, name: 1 });
userSchema.index({ role: 1, isActive: 1, deliverySchedule: 1, name: 1 });
userSchema.index(
  { customerCode: 1 },
  { unique: true, partialFilterExpression: { customerCode: { $type: 'string' } } },
);

export const UserModel: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>('User', userSchema);
