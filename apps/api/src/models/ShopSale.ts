import mongoose, { type Model, type Types } from 'mongoose';
import {
  MILK_SESSIONS,
  SHOP_PAYMENT_METHODS,
  type MilkSession,
  type ShopPaymentMethod,
} from '@raithupaladairy/shared';

export interface IShopSale {
  date: string;
  month: string;
  session: MilkSession;
  quantityMl: number;
  pricePaisePerLitre: number;
  amountPaise: number;
  paymentMethod: ShopPaymentMethod;
  recordedBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const shopSaleSchema = new mongoose.Schema<IShopSale>(
  {
    date: { type: String, required: true },
    month: { type: String, required: true },
    session: { type: String, enum: MILK_SESSIONS, required: true },
    quantityMl: { type: Number, required: true, min: 1 },
    pricePaisePerLitre: { type: Number, required: true, min: 1 },
    amountPaise: { type: Number, required: true, min: 0 },
    paymentMethod: { type: String, enum: SHOP_PAYMENT_METHODS, required: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'shop_sales',
    timestamps: true,
  },
);

shopSaleSchema.index({ month: 1, date: -1, createdAt: -1 });
shopSaleSchema.index({ date: 1, session: 1 });

export const ShopSaleModel: Model<IShopSale> =
  mongoose.models.ShopSale || mongoose.model<IShopSale>('ShopSale', shopSaleSchema);
