import mongoose, { type Model, type Types } from 'mongoose';
import {
  DELIVERY_COLLECTION_STATUSES,
  SHOP_PAYMENT_METHODS,
  type DeliveryCollectionStatus,
  type ShopPaymentMethod,
} from '@raithupaladairy/shared';

export interface IDeliveryCollection {
  deliveryPersonId: Types.ObjectId;
  customerId: Types.ObjectId;
  amountPaise: number;
  method: ShopPaymentMethod;
  paidOn: string;
  month: string;
  note: string | null;
  status: DeliveryCollectionStatus;
  settledAt: Date | null;
  settledBy: Types.ObjectId | null;
  customerPaymentId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const deliveryCollectionSchema = new mongoose.Schema<IDeliveryCollection>(
  {
    deliveryPersonId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amountPaise: { type: Number, required: true, min: 1 },
    method: { type: String, enum: SHOP_PAYMENT_METHODS, required: true },
    paidOn: { type: String, required: true },
    month: { type: String, required: true },
    note: { type: String, default: null, trim: true, maxlength: 300 },
    status: { type: String, enum: DELIVERY_COLLECTION_STATUSES, default: 'pending', required: true },
    settledAt: { type: Date, default: null },
    settledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    customerPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'CustomerPayment', default: null },
  },
  {
    collection: 'delivery_collections',
    timestamps: true,
  },
);

deliveryCollectionSchema.index({ deliveryPersonId: 1, status: 1, createdAt: -1 });
deliveryCollectionSchema.index({ month: 1, status: 1 });

export const DeliveryCollectionModel: Model<IDeliveryCollection> =
  mongoose.models.DeliveryCollection ||
  mongoose.model<IDeliveryCollection>('DeliveryCollection', deliveryCollectionSchema);
