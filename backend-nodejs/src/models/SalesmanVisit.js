import mongoose from 'mongoose';

const coordinateSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
  },
  { _id: false }
);

const photoSchema = new mongoose.Schema(
  {
    proofId: { type: String, required: true },
    fileReference: { type: String, required: true },
    imageUrl: { type: String, required: true },
    caption: { type: String, default: '', trim: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const paymentEntrySchema = new mongoose.Schema(
  {
    paymentId: { type: String, required: true },
    amount: { type: Number, required: true, min: 0.01 },
    mode: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE'],
      default: 'CASH',
      required: true,
    },
    referenceId: { type: String, default: '', trim: true },
    invoiceRef: { type: String, default: '', trim: true },
    note: { type: String, default: '', trim: true },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const orderNoteItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    quantity: { type: String, default: '1', trim: true },
    rate: { type: Number, default: null },
  },
  { _id: false }
);

const orderNoteSchema = new mongoose.Schema(
  {
    orderNoteId: { type: String, required: true },
    noteText: { type: String, required: true, trim: true, maxlength: 2000 },
    items: { type: [orderNoteItemSchema], default: [] },
    expectedDeliveryDate: { type: String, default: '' },
    status: {
      type: String,
      enum: ['NEW', 'ACKNOWLEDGED', 'CONVERTED'],
      default: 'NEW',
    },
    adminComment: { type: String, default: '', trim: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const salesmanVisitSchema = new mongoose.Schema(
  {
    visitId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    tenantId: {
      type: String,
      default: 'tenant_bright_connection',
      index: true,
      trim: true,
    },
    salesmanId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    shopId: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    dealerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Dealer',
      default: null,
      index: true,
    },
    shopSnapshot: {
      code: { type: String, default: '' },
      name: { type: String, required: true, trim: true },
      area: { type: String, default: '' },
      address: { type: String, default: '' },
      phone: { type: String, default: '' },
      gstin: { type: String, default: '' },
      location: { type: coordinateSchema, required: true },
      initialOutstanding: { type: Number, default: 0 },
      initialOverdue: { type: Number, default: 0 },
    },
    checkIn: {
      checkedInAt: { type: Date, default: Date.now, required: true },
      salesmanLocation: { type: coordinateSchema, required: true },
      accuracyMeters: { type: Number, default: 0, min: 0 },
      distanceMeters: { type: Number, required: true, min: 0 },
      radiusMeters: { type: Number, default: 500 },
      appliedLevel: {
        type: String,
        enum: ['SALESMAN', 'DEALER', 'COMPANY', 'DEFAULT'],
        default: 'DEFAULT',
      },
      configVersion: { type: Number, default: 1 },
      cappedByCompanyRestriction: { type: Boolean, default: false },
      withinRadius: { type: Boolean, default: true },
    },
    photos: {
      type: [photoSchema],
      default: [],
    },
    payments: {
      type: [paymentEntrySchema],
      default: [],
    },
    orderNotes: {
      type: [orderNoteSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['CHECKED_IN', 'COMPLETED'],
      default: 'CHECKED_IN',
      index: true,
    },
  },
  { timestamps: true }
);

salesmanVisitSchema.index({ salesmanId: 1, createdAt: -1 });
salesmanVisitSchema.index({ shopId: 1, createdAt: -1 });

const SalesmanVisit =
  mongoose.models.SalesmanVisit ||
  mongoose.model('SalesmanVisit', salesmanVisitSchema);

export default SalesmanVisit;

