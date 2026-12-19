import mongoose, { type Model, type Types } from 'mongoose';
import { MILK_SESSIONS, type MilkSession } from '@raithupaladairy/shared';

export interface IFarmerSupply {
  farmerId: Types.ObjectId;
  date: string;
  month: string;
  session: MilkSession;
  quantityMl: number;
  thermometer: number;
  lactometer: number;
  pricePaisePerLitre: number;
  amountPaise: number;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const farmerSupplySchema = new mongoose.Schema<IFarmerSupply>(
  {
    farmerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true },
    month: { type: String, required: true },
    session: { type: String, enum: MILK_SESSIONS, required: true },
    quantityMl: { type: Number, required: true, min: 1 },
    thermometer: { type: Number, required: true },
    lactometer: { type: Number, required: true },
    pricePaisePerLitre: { type: Number, required: true, min: 1 },
    amountPaise: { type: Number, required: true, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    collection: 'farmer_supply',
    timestamps: true,
  },
);

farmerSupplySchema.index({ farmerId: 1, date: 1, session: 1 }, { unique: true });
farmerSupplySchema.index({ farmerId: 1, month: 1, date: 1 });

export const FarmerSupplyModel: Model<IFarmerSupply> =
  mongoose.models.FarmerSupply ||
  mongoose.model<IFarmerSupply>('FarmerSupply', farmerSupplySchema);
