import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const godownSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    name: {
      type: String,
      required: [true, 'Godown name is required'],
      trim: true,
    },
    code: {
      type: String,
      required: [true, 'Godown code is required'],
      uppercase: true,
      trim: true,
    },
    address: { type: String, default: '', trim: true },
    city: { type: String, default: '', trim: true },
    state: { type: String, default: '', trim: true },
    managerName: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

godownSchema.index({ tenant_id: 1, code: 1 }, { unique: true });

const Godown = mongoose.models.Godown || mongoose.model('Godown', godownSchema);

export default Godown;

