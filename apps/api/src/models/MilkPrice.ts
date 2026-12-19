import mongoose, { type Model, type Types } from 'mongoose';

export interface IMilkPrice {
  month: string;
  pricePaisePerLitre: number;
  setBy: Types.ObjectId;
  setAt: Date;
}

const milkPriceSchema = new mongoose.Schema<IMilkPrice>(
  {
    month: { type: String, required: true },
    pricePaisePerLitre: { type: Number, required: true, min: 1 },
    setBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    setAt: { type: Date, default: () => new Date() },
  },
  {
    collection: 'milk_prices',
    timestamps: false,
  },
);

milkPriceSchema.index({ month: 1 }, { unique: true });

export const MilkPriceModel: Model<IMilkPrice> =
  mongoose.models.MilkPrice || mongoose.model<IMilkPrice>('MilkPrice', milkPriceSchema);
