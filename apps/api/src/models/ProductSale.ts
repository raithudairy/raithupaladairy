import mongoose, { type Model, type Types } from 'mongoose';
import {
  PRODUCT_UNITS,
  SHOP_PAYMENT_METHODS,
  type ProductUnit,
  type ShopPaymentMethod,
} from '@raithupaladairy/shared';

export interface IProductSaleItem {
  productId: Types.ObjectId;
  productName: string;
  unit: ProductUnit;
  unitPricePaise: number;
  quantity: number;
  amountPaise: number;
}

export interface IProductSale {
  date: string;
  month: string;
  paymentMethod: ShopPaymentMethod;
  items: IProductSaleItem[];
  totalAmountPaise: number;
  recordedBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const productSaleItemSchema = new mongoose.Schema<IProductSaleItem>(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    unit: { type: String, enum: PRODUCT_UNITS, required: true },
    unitPricePaise: { type: Number, required: true, min: 1 },
    quantity: { type: Number, required: true, min: 0.0001 },
    amountPaise: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const productSaleSchema = new mongoose.Schema<IProductSale>(
  {
    date: { type: String, required: true },
    month: { type: String, required: true },
    paymentMethod: { type: String, enum: SHOP_PAYMENT_METHODS, required: true },
    items: { type: [productSaleItemSchema], required: true },
    totalAmountPaise: { type: Number, required: true, min: 1 },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'product_sales',
    timestamps: true,
  },
);

productSaleSchema.index({ month: 1, date: -1, createdAt: -1 });
productSaleSchema.index({ date: 1 });

export const ProductSaleModel: Model<IProductSale> =
  mongoose.models.ProductSale ||
  mongoose.model<IProductSale>('ProductSale', productSaleSchema);
