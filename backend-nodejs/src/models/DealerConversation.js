import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const discussedItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true, trim: true },
    sku: { type: String, default: '', trim: true },
    quantity: { type: Number, required: true, min: 1 },
    price: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const dealerConversationSchema = new mongoose.Schema(
  {
    tenant_id: {
      type: String,
      default: DEFAULT_TENANT_ID,
      index: true,
      trim: true,
    },
    dealerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Dealer',
      required: true,
      index: true,
    },
    shopId: {
      type: String,
      default: '',
      trim: true,
      index: true,
    },
    visitId: {
      type: String,
      default: '',
      trim: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
    },
    senderRole: {
      type: String,
      required: true,
      trim: true,
    },
    messageType: {
      type: String,
      enum: ['CHAT', 'VISIT_NOTE', 'FOLLOW_UP', 'ORDER_CREATED'],
      default: 'CHAT',
    },
    body: {
      type: String,
      required: [true, 'Message body is required'],
      trim: true,
      maxlength: 3000,
    },
    discussedItems: {
      type: [discussedItemSchema],
      default: [],
    },
    linkedOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
    linkedOrderNumber: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

dealerConversationSchema.index({ tenant_id: 1, dealerId: 1, createdAt: 1 });

const DealerConversation =
  mongoose.models.DealerConversation ||
  mongoose.model('DealerConversation', dealerConversationSchema);

export default DealerConversation;

