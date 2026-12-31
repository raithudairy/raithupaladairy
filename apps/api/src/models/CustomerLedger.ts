import mongoose, { type Model, type Types } from 'mongoose';

export type LedgerEntryType = 'charge' | 'credit';
export type LedgerRefType =
  | 'bill'
  | 'bill_adjustment'
  | 'payment'
  | 'payment_adjustment'
  | 'payment_reversal'
  | 'opening_balance';

export interface ICustomerLedger {
  customerId: Types.ObjectId;
  type: LedgerEntryType;
  amountPaise: number;
  refType: LedgerRefType;
  refId: Types.ObjectId;
  month: string;
  note: string | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
}

const customerLedgerSchema = new mongoose.Schema<ICustomerLedger>(
  {
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['charge', 'credit'], required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    refType: {
      type: String,
      enum: [
        'bill',
        'bill_adjustment',
        'payment',
        'payment_adjustment',
        'payment_reversal',
        'opening_balance',
      ],
      required: true,
    },
    refId: { type: mongoose.Schema.Types.ObjectId, required: true },
    month: { type: String, required: true },
    note: { type: String, default: null, maxlength: 200 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  {
    collection: 'customer_ledger',
    timestamps: { createdAt: true, updatedAt: false },
  },
);

customerLedgerSchema.index({ customerId: 1, month: 1, createdAt: 1 });
customerLedgerSchema.index({ refType: 1, refId: 1 });

export const CustomerLedgerModel: Model<ICustomerLedger> =
  mongoose.models.CustomerLedger ||
  mongoose.model<ICustomerLedger>('CustomerLedger', customerLedgerSchema);
