import mongoose, { type Model, type Types } from 'mongoose';
import { PRODUCT_UNITS, type ProductUnit } from '@raithupaladairy/shared';

export interface IProduct {
  name: string;
  unit: ProductUnit;
  pricePaisePerUnit: number;
  isActive: boolean;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new mongoose.Schema<IProduct>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    unit: { type: String, enum: PRODUCT_UNITS, required: true },
    pricePaisePerUnit: { type: Number, required: true, min: 1 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'products',
    timestamps: true,
  },
);

productSchema.index({ isActive: -1, name: 1 });

export const ProductModel: Model<IProduct> =
  mongoose.models.Product || mongoose.model<IProduct>('Product', productSchema);
