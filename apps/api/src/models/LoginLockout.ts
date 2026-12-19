import mongoose, { type Model } from 'mongoose';

export interface ILoginLockout {
  phone: string;
  ip: string;
  failedCount: number;
  lockedUntil: Date | null;
  expiresAt: Date;
}

const loginLockoutSchema = new mongoose.Schema<ILoginLockout>(
  {
    phone: { type: String, required: true },
    ip: { type: String, required: true },
    failedCount: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  {
    collection: 'login_lockouts',
    timestamps: false,
  },
);

loginLockoutSchema.index({ phone: 1, ip: 1 }, { unique: true });
loginLockoutSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const LoginLockoutModel: Model<ILoginLockout> =
  mongoose.models.LoginLockout ||
  mongoose.model<ILoginLockout>('LoginLockout', loginLockoutSchema);
