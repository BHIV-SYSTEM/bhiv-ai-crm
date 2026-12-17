import mongoose from 'mongoose';
import { ORDER_STATUS, ORDER_ALLOCATION_STATUS, DEFAULT_TENANT_ID } from '../config/constants.js';

const orderSchema = new mongoose.Schema({
  tenant_id: {
    type: String,
    default: DEFAULT_TENANT_ID,
    index: true,
    trim: true
  },
  orderNumber: {
    type: String,
    unique: true,
    required: true
  },
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  dealerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Dealer',
    default: null,
    index: true
  },
  salesmanId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    index: true
  },
  godownId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Godown',
    default: null
  },
  // The seller (delivery partner) this parcel is assigned to. Admin assigns a
  // parcel to a seller; only that seller can then see and dispatch it. Null
  // means unassigned (visible to admin/manager, invisible to every seller).
  assignedSeller: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  items: [{
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true
    },
    productName: { type: String, required: true },
    sku: { type: String, required: true },
    quantity: {
      type: Number,
      required: true,
      min: [1, 'Quantity must be at least 1']
    },
    requestedQuantity: {
      type: Number,
      min: [1, 'Requested quantity must be at least 1']
    },
    allocatedQuantity: {
      type: Number,
      min: [0, 'Allocated quantity cannot be negative'],
      default: 0
    },
    backorderQuantity: {
      type: Number,
      min: [0, 'Backorder quantity cannot be negative'],
      default: 0
    },
    godownId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Godown',
      default: null
    },
    godownName: {
      type: String,
      default: ''
    },
    price: {
      type: Number,
      required: true,
      min: [0, 'Price cannot be negative']
    },
    total: {
      type: Number,
      required: true
    }
  }],
  totalAmount: {
    type: Number,
    required: true,
    min: [0, 'Total amount cannot be negative']
  },
  allocatedAmount: {
    type: Number,
    min: [0, 'Allocated amount cannot be negative'],
    default: 0
  },
  allocationStatus: {
    type: String,
    enum: Object.values(ORDER_ALLOCATION_STATUS),
    default: ORDER_ALLOCATION_STATUS.FULLY_ALLOCATED
  },
  allocationNote: {
    type: String,
    default: '',
    trim: true
  },
  allocationRuleUsed: {
    type: String,
    default: 'FCFS'
  },
  restockRequestIds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RestockRequest'
  }],
  status: {
    type: String,
    enum: Object.values(ORDER_STATUS),
    default: ORDER_STATUS.PLACED
  },
  tracking: {
    placedAt: {
      type: Date,
      default: Date.now
    },
    dispatchedAt: {
      type: Date
    },
    dispatchedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    deliveredAt: {
      type: Date
    },
    confirmedByCustomer: {
      type: Boolean,
      default: false
    }
  },
  notes: {
    type: String,
    trim: true
  },
  shippingAddress: {
    shopName: String,
    address: String,
    phone: String
  }
}, {
  timestamps: true
});

// Generate order number before validation so `required: true` passes
orderSchema.pre('validate', function(next) {
  if (!this.orderNumber) {
    const uniqueSuffix = new mongoose.Types.ObjectId().toString().slice(-6).toUpperCase();
    this.orderNumber = `ORD-${Date.now()}-${uniqueSuffix}`;
  }
  next();
});

// Index for efficient queries
orderSchema.index({ customerId: 1, createdAt: -1 });
orderSchema.index({ status: 1 });
const Order = mongoose.model('Order', orderSchema);

export default Order;
