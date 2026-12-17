import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { USER_ROLES } from '../config/constants.js';

const userSchema = new mongoose.Schema({
  role: {
    type: String,
    enum: Object.values(USER_ROLES),
    required: true,
    default: USER_ROLES.CUSTOMER
  },
  tenant_id: {
    type: String,
    default: 'tenant_sampada_001',
    trim: true
  },
  name: {
    type: String,
    required: [true, 'Name is required'],
    trim: true
  },
  email: {
    type: String,
    required: [true, 'Email is required'],
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email']
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters'],
    select: false
  },
  shopDetails: {
    shopName: { type: String, trim: true },
    address: { type: String, trim: true },
    phone: { type: String, trim: true },
    gstNumber: { type: String, trim: true }
  },
  assignedAreas: {
    type: [String],
    default: []
  },
  territoryLocation: {
    label: { type: String, trim: true, default: '' },
    lat: { type: Number },
    lng: { type: Number },
    radiusKm: { type: Number, default: 5 }
  },
  checkInRadiusMeters: {
    type: Number,
    default: null,
    min: 10,
    max: 50000
  },
  dealerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Dealer',
    default: null
  },
  departmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Department',
    default: null,
    index: true
  },
  teamId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Team',
    default: null,
    index: true
  },
  reportsTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  jobTitle: {
    type: String,
    trim: true,
    default: ''
  },
  customPermissions: [{
    capability: { type: String, required: true, trim: true },
    actions: [{ type: String, trim: true }]
  }],
  delegatedAuthorities: {
    type: [String],
    default: []
  },
  dutyStatus: {
    isOnDuty: { type: Boolean, default: true },
    lastDutyChangeAt: { type: Date },
    lastDutyAction: { type: String, enum: ['ON_DUTY', 'OFF_DUTY', ''], default: '' },
    liveLocation: {
      lat: { type: Number },
      lng: { type: Number },
      accuracyMeters: { type: Number },
      areaLabel: { type: String, trim: true, default: '' },
      updatedAt: { type: Date }
    },
    lastOffDutyLocation: {
      lat: { type: Number },
      lng: { type: Number },
      areaLabel: { type: String, trim: true, default: '' },
      offDutyAt: { type: Date }
    },
    lastOnDutyLocation: {
      lat: { type: Number },
      lng: { type: Number },
      areaLabel: { type: String, trim: true, default: '' },
      onDutyAt: { type: Date }
    }
  },
  isActive: {
    type: Boolean,
    default: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  lastLogin: {
    type: Date
  }
}, {
  timestamps: true
});

// Hash password before saving
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();
  
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Method to compare passwords
userSchema.methods.comparePassword = async function(candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

// Method to get public profile (without sensitive data)
userSchema.methods.toPublicJSON = function() {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

const User = mongoose.model('User', userSchema);

export default User;
