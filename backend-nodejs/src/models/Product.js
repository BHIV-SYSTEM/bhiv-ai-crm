import mongoose from 'mongoose';
import { DEFAULT_TENANT_ID } from '../config/constants.js';

const productSchema = new mongoose.Schema({
  tenant_id: {
    type: String,
    default: DEFAULT_TENANT_ID,
    index: true,
    trim: true
  },
  name: {
    type: String,
    required: [true, 'Product name is required'],
    trim: true
  },
  sku: {
    type: String,
    required: [true, 'SKU is required'],
    uppercase: true,
    trim: true
  },
  description: {
    type: String,
    trim: true
  },
  category: {
    type: String,
    trim: true
  },
  costPrice: {
    type: Number,
    required: [true, 'Cost price is required'],
    min: [0, 'Cost price cannot be negative']
  },
  sellingPrice: {
    type: Number,
    required: [true, 'Selling price is required'],
    min: [0, 'Selling price cannot be negative']
  },
  stockQuantity: {
    type: Number,
    required: [true, 'Stock quantity is required'],
    min: [0, 'Stock quantity cannot be negative'],
    default: 0
  },
  reservedQuantity: {
    type: Number,
    min: [0, 'Reserved quantity cannot be negative'],
    default: 0
  },
  godownStocks: [{
    godownId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Godown',
      required: true
    },
    godownName: {
      type: String,
      required: true,
      trim: true
    },
    godownCode: {
      type: String,
      default: '',
      uppercase: true,
      trim: true
    },
    quantity: {
      type: Number,
      required: true,
      min: [0, 'Godown quantity cannot be negative'],
      default: 0
    },
    reservedQuantity: {
      type: Number,
      min: [0, 'Godown reserved quantity cannot be negative'],
      default: 0
    }
  }],
  minThreshold: {
    type: Number,
    required: [true, 'Minimum threshold is required'],
    min: [0, 'Minimum threshold cannot be negative'],
    default: 10
  },
  unit: {
    type: String,
    default: 'pieces',
    trim: true
  },
  supplier: {
    name: { type: String, trim: true },
    email: { type: String, trim: true },
    phone: { type: String, trim: true },
    address: { type: String, trim: true }
  },
  isActive: {
    type: Boolean,
    default: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }
}, {
  timestamps: true
});

// Index for efficient queries
productSchema.index({ tenant_id: 1, sku: 1 }, { unique: true });
productSchema.index({ name: 'text', description: 'text' });
productSchema.index({ stockQuantity: 1, minThreshold: 1 });

// Virtual for available (unreserved) stock
productSchema.virtual('availableQuantity').get(function() {
  return Math.max(0, Number(this.stockQuantity || 0) - Number(this.reservedQuantity || 0));
});

// Keep aggregate stockQuantity/reservedQuantity aligned with godownStocks when modified
productSchema.pre('save', function(next) {
  if (Array.isArray(this.godownStocks) && this.godownStocks.length > 0 && this.isModified('godownStocks')) {
    this.stockQuantity = this.godownStocks.reduce((sum, g) => sum + Math.max(0, Number(g.quantity || 0)), 0);
    this.reservedQuantity = this.godownStocks.reduce((sum, g) => sum + Math.max(0, Number(g.reservedQuantity || 0)), 0);
  }
  next();
});

// Virtual for low stock status
productSchema.virtual('isLowStock').get(function() {
  return this.stockQuantity < this.minThreshold;
});

// Virtual for profit margin
productSchema.virtual('profitMargin').get(function() {
  if (this.costPrice === 0) return 0;
  return ((this.sellingPrice - this.costPrice) / this.costPrice * 100).toFixed(2);
});

productSchema.set('toJSON', { virtuals: true });
productSchema.set('toObject', { virtuals: true });

const Product = mongoose.model('Product', productSchema);

export default Product;
