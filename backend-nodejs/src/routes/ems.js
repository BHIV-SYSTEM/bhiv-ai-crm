import express from 'express';
import mongoose from 'mongoose';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager, isAdmin } from '../middleware/authorize.js';
import emailService from '../services/emailService.js';
import Product from '../models/Product.js';
import Supplier from '../models/Supplier.js';
import RestockRequest from '../models/RestockRequest.js';
import Order from '../models/Order.js';
import EmailLog from '../models/EmailLog.js';
import { tenantFilter, resolveRequestTenantId } from '../utils/tenantScope.js';

const router = express.Router();

// All routes require authentication and admin/manager role
router.use(protect);
router.use(isAdminOrManager);

const resolveScopedTenantOrReject = (req, res) => {
  const tenantId = resolveRequestTenantId(req, { allowAllForSuperAdmin: false });
  if (!tenantId) {
    res.status(403).json({
      success: false,
      message: 'A valid tenant assignment is required.'
    });
    return null;
  }
  return tenantId;
};

const verifyTenantSupplier = async ({ tenantId, supplierId, supplierEmail, product }) => {
  if (supplierId !== undefined && supplierId !== null && supplierId !== '') {
    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      return { ok: false, status: 400, message: 'Invalid supplier ID' };
    }
    const supplier = await Supplier.findOne({ _id: supplierId, tenant_id: tenantId });
    if (!supplier) {
      return { ok: false, status: 404, message: 'Supplier not found' };
    }
    return { ok: true, supplier };
  }

  if (supplierEmail) {
    const normalizedEmail = String(supplierEmail).toLowerCase().trim();
    const ownSupplier = await Supplier.findOne({ email: normalizedEmail, tenant_id: tenantId });
    if (ownSupplier) {
      return { ok: true, supplier: ownSupplier };
    }
    const productSupplierEmail = product?.supplier?.email
      ? String(product.supplier.email).toLowerCase().trim()
      : '';
    if (product && productSupplierEmail === normalizedEmail) {
      return { ok: true, supplier: null };
    }
    const foreignSupplier = await Supplier.findOne(
      { email: normalizedEmail, tenant_id: { $ne: tenantId } },
      '_id'
    );
    if (foreignSupplier) {
      return { ok: false, status: 403, message: 'Supplier belongs to another company' };
    }
  }

  return { ok: true, supplier: null };
};

// @route   POST /api/ems/send-to-supplier
// @desc    Send email to a specific supplier
// @access  Admin/Manager
router.post('/send-to-supplier', async (req, res) => {
  try {
    const tenantId = resolveScopedTenantOrReject(req, res);
    if (!tenantId) return;

    const { supplierId, supplierEmail, supplierName, subject, message, emailType } = req.body;

    const supplierCheck = await verifyTenantSupplier({ tenantId, supplierId, supplierEmail });
    if (!supplierCheck.ok) {
      return res.status(supplierCheck.status).json({
        success: false,
        message: supplierCheck.message
      });
    }

    const targetEmail = supplierCheck.supplier?.email || supplierEmail;
    const targetName = supplierCheck.supplier?.name || supplierName || 'Valued Supplier';

    if (!targetEmail || !subject || !message) {
      return res.status(400).json({ 
        success: false, 
        message: 'Supplier email, subject, and message are required' 
      });
    }

    const result = await emailService.sendSupplierEmail({
      to: targetEmail,
      supplierName: targetName,
      subject,
      message,
      emailType: emailType || 'general'
    });

    // Log email to DB for real-time tracking
    await EmailLog.create({
      tenant_id: tenantId,
      recipient: targetEmail,
      subject,
      emailType: emailType || 'supplier',
      status: result.success ? 'sent' : 'failed',
      messageId: result.messageId,
      error: result.message
    });

    res.json({
      success: result.success,
      message: result.success ? 'Email sent successfully' : 'Failed to send email',
      messageId: result.messageId
    });
  } catch (error) {
    console.error('Error sending supplier email:', error);
    res.status(500).json({ 
      success: false, 
      message: error.message || 'Failed to send email' 
    });
  }
});

// @route   POST /api/ems/restock-alert
// @desc    Send restock alert to supplier
// @access  Admin/Manager
router.post('/restock-alert', async (req, res) => {
  try {
    const tenantId = resolveScopedTenantOrReject(req, res);
    if (!tenantId) return;

    const { productId, supplierId, productName, quantity, currentStock, supplierEmail, message } = req.body;

    let product = null;
    if (productId !== undefined && productId !== null && productId !== '') {
      if (!mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid product ID'
        });
      }
      product = await Product.findOne({ _id: productId, tenant_id: tenantId });
      if (!product) {
        return res.status(404).json({
          success: false,
          message: 'Product not found'
        });
      }
    }

    const supplierCheck = await verifyTenantSupplier({ tenantId, supplierId, supplierEmail, product });
    if (!supplierCheck.ok) {
      return res.status(supplierCheck.status).json({
        success: false,
        message: supplierCheck.message
      });
    }

    const recipientEmail = supplierCheck.supplier?.email || supplierEmail || product?.supplier?.email;
    if (!recipientEmail) {
      return res.status(400).json({ 
        success: false, 
        message: 'Supplier email is required' 
      });
    }

    const restockRequest = {
      currentStock: currentStock ?? product?.stockQuantity ?? 0,
      threshold: product?.minThreshold || 10,
      requestedQuantity: quantity || 20,
      supplierEmail: recipientEmail,
      message: message || 'Urgent restock request'
    };

    const targetProduct = product || {
      name: productName || 'Requested Product',
      sku: productId || 'PROD-ALERT',
      unit: 'units'
    };

    const result = await emailService.sendRestockEmail(targetProduct, restockRequest);

    // Log email to DB for real-time tracking
    await EmailLog.create({
      tenant_id: tenantId,
      recipient: recipientEmail,
      subject: `🔔 Urgent: Restock Request for ${targetProduct.name}`,
      emailType: 'restock',
      status: result.success ? 'sent' : 'failed',
      messageId: result.messageId,
      error: result.message
    });

    res.json({
      success: result.success,
      message: result.success ? 'Restock alert sent successfully' : 'Failed to send restock alert',
      messageId: result.messageId
    });
  } catch (error) {
    console.error('Error sending restock alert:', error);
    res.status(500).json({ 
      success: false, 
      message: error.message || 'Failed to send restock alert' 
    });
  }
});

// @route   POST /api/ems/purchase-order
// @desc    Send purchase order to supplier
// @access  Admin/Manager
router.post('/purchase-order', async (req, res) => {
  try {
    const tenantId = resolveScopedTenantOrReject(req, res);
    if (!tenantId) return;

    const { supplierId, supplierEmail, supplierName, items, orderNumber, deliveryDate } = req.body;

    const supplierCheck = await verifyTenantSupplier({ tenantId, supplierId, supplierEmail });
    if (!supplierCheck.ok) {
      return res.status(supplierCheck.status).json({
        success: false,
        message: supplierCheck.message
      });
    }

    const targetEmail = supplierCheck.supplier?.email || supplierEmail;
    const targetName = supplierCheck.supplier?.name || supplierName || 'Valued Supplier';

    if (!targetEmail || !items || items.length === 0) {
      return res.status(400).json({ 
        success: false, 
        message: 'Supplier email and items are required' 
      });
    }

    const poNum = orderNumber || `PO-${Date.now()}`;
    const result = await emailService.sendPurchaseOrderEmail({
      supplierEmail: targetEmail,
      supplierName: targetName,
      items,
      orderNumber: poNum,
      deliveryDate: deliveryDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    });

    await EmailLog.create({
      tenant_id: tenantId,
      recipient: targetEmail,
      subject: `Purchase Order #${poNum}`,
      emailType: 'purchase',
      status: result.success ? 'sent' : 'failed',
      messageId: result.messageId,
      error: result.message
    });

    res.json({
      success: result.success,
      message: result.success ? 'Purchase order sent successfully' : 'Failed to send purchase order',
      messageId: result.messageId
    });
  } catch (error) {
    console.error('Error sending purchase order:', error);
    res.status(500).json({ 
      success: false, 
      message: error.message || 'Failed to send purchase order' 
    });
  }
});

// @route   POST /api/ems/shipment-notification
// @desc    Send shipment notification
// @access  Admin/Manager
router.post('/shipment-notification', async (req, res) => {
  try {
    const tenantId = resolveScopedTenantOrReject(req, res);
    if (!tenantId) return;

    const { recipientEmail, trackingNumber, estimatedDelivery } = req.body;

    const result = await emailService.sendShipmentNotification({
      to: recipientEmail,
      trackingNumber,
      estimatedDelivery
    });

    await EmailLog.create({
      tenant_id: tenantId,
      recipient: recipientEmail,
      subject: '📦 Your Order Has Been Shipped',
      emailType: 'shipment',
      status: result.success ? 'sent' : 'failed',
      messageId: result.messageId,
      error: result.message
    });

    res.json({
      success: result.success,
      message: result.success ? 'Shipment notification sent' : 'Failed to send notification',
      messageId: result.messageId
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: error.message 
    });
  }
});

// @route   GET /api/ems/stats
// @desc    Get email statistics
// @access  Admin/Manager
router.get('/stats', async (req, res) => {
  try {
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const sentTodayCount = await EmailLog.countDocuments({
      ...tFilter,
      createdAt: { $gte: today },
      status: 'sent'
    });

    const totalLogs = await EmailLog.countDocuments(tFilter);
    const successfulLogs = await EmailLog.countDocuments({ ...tFilter, status: 'sent' });
    const successRate = totalLogs > 0 ? Math.round((successfulLogs / totalLogs) * 100 * 10) / 10 : 100;

    const stats = {
      emails_sent_today: sentTodayCount,
      success_rate: successRate,
      scheduled: 0,
      templates: 5
    };

    res.json(stats);
  } catch (error) {
    console.error('Error fetching email stats:', error);
    res.status(500).json({ 
      success: false, 
      message: error.message 
    });
  }
});

// @route   GET /api/ems/activity
// @desc    Get recent email activity
// @access  Admin/Manager
router.get('/activity', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });

    const logs = await EmailLog.find(tFilter)
      .sort({ createdAt: -1 })
      .limit(limit);

    const activity = logs.map(log => ({
      id: log._id,
      type: log.subject || 'Email',
      email_type: log.emailType,
      recipient: log.recipient,
      to: log.recipient,
      status: log.status,
      timestamp: log.createdAt
    }));

    res.json({ activity });
  } catch (error) {
    console.error('Error fetching email activity:', error);
    res.status(500).json({ 
      success: false, 
      message: error.message 
    });
  }
});

// @route   GET /api/ems/scheduled
// @desc    Get scheduled emails
// @access  Admin/Manager
router.get('/scheduled', async (req, res) => {
  try {
    // Return empty array for now - implement scheduling logic later
    res.json({ scheduled: [] });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: error.message 
    });
  }
});

// @route   POST /api/ems/schedule
// @desc    Schedule an email
// @access  Admin/Manager
router.post('/schedule', async (req, res) => {
  try {
    const { subject, recipients, scheduledTime, message } = req.body;

    // Implement email scheduling logic here
    res.json({ 
      success: true,
      message: 'Email scheduling not yet implemented',
      id: Date.now()
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: error.message 
    });
  }
});

// @route   GET /api/ems/templates
// @desc    Get email templates
// @access  Admin/Manager
router.get('/templates', async (req, res) => {
  try {
    const templates = [
      {
        id: 'restock',
        name: 'Restock Request',
        subject: 'Urgent: Restock Request for {{productName}}',
        description: 'Used for requesting product restock from suppliers'
      },
      {
        id: 'purchase-order',
        name: 'Purchase Order',
        subject: 'Purchase Order #{{orderNumber}}',
        description: 'Formal purchase order sent to suppliers'
      },
      {
        id: 'shipment',
        name: 'Shipment Notification',
        subject: 'Your Order Has Been Shipped',
        description: 'Notify customers about shipment'
      },
      {
        id: 'delivery-delay',
        name: 'Delivery Delay Notice',
        subject: 'Update: Delivery Delay for Order #{{orderNumber}}',
        description: 'Inform customers about delivery delays'
      },
      {
        id: 'custom',
        name: 'Custom Email',
        subject: 'Message from {{companyName}}',
        description: 'General purpose email template'
      }
    ];

    res.json(templates);
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: error.message 
    });
  }
});

// @route   GET /api/ems/settings
// @desc    Get email settings
// @access  Admin/Manager
router.get('/settings', async (req, res) => {
  try {
    const settings = {
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      user: process.env.SMTP_USER || '',
      port: parseInt(process.env.SMTP_PORT) || 587,
      sslTls: process.env.SMTP_SECURE !== 'false',
      configured: !!(process.env.SMTP_USER && process.env.SMTP_PASSWORD)
    };

    res.json(settings);
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: error.message 
    });
  }
});

// @route   PUT /api/ems/settings
// @desc    Update email settings
// @access  Admin only
router.put('/settings', isAdmin, async (req, res) => {
  try {
    // This would typically update .env file or database settings
    // For now, just return success
    res.json({ 
      success: true,
      message: 'Settings update requires server restart' 
    });
  } catch (error) {
    res.status(500).json({ 
      success: false, 
      message: error.message 
    });
  }
});

export default router;
