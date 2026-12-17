import express from 'express';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import RestockRequest from '../models/RestockRequest.js';
import FieldAgentTask from '../models/FieldAgentTask.js';
import SalesmanVisit from '../models/SalesmanVisit.js';
import { protect } from '../middleware/auth.js';
import { isAdminOrManager, denyPortalRoles } from '../middleware/authorize.js';
import { HTTP_STATUS, ORDER_STATUS, USER_ROLES, RESTOCK_STATUS, isBuyerRole } from '../config/constants.js';
import { tenantFilter } from '../utils/tenantScope.js';

const router = express.Router();

// All routes require authentication
router.use(protect);
// Staff-only: company-wide stats/activity/charts are not customer data
router.use(denyPortalRoles);

// @route   GET /api/dashboard/stats
// @desc    Get dashboard statistics
// @access  Private
router.get('/stats', async (req, res) => {
  try {
    const stats = {};
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });
    const isStaff = [USER_ROLES.SUPER_ADMIN, USER_ROLES.ADMIN, USER_ROLES.MANAGER].includes(req.user.role);

    // User statistics (Super Admin / Admin / Manager only)
    if (isStaff) {
      const userScope = { ...tFilter, role: { $ne: USER_ROLES.SUPER_ADMIN } };
      const totalUsers = await User.countDocuments(userScope);
      const activeCustomers = await User.countDocuments({
        ...tFilter,
        role: { $in: [USER_ROLES.CUSTOMER, USER_ROLES.DEALER] },
        isActive: true
      });

      stats.users = {
        total: totalUsers,
        activeCustomers,
        adminCount: await User.countDocuments({ ...tFilter, role: USER_ROLES.ADMIN }),
        managerCount: await User.countDocuments({ ...tFilter, role: USER_ROLES.MANAGER }),
        customerCount: await User.countDocuments({ ...tFilter, role: USER_ROLES.CUSTOMER }),
        dealerCount: await User.countDocuments({ ...tFilter, role: USER_ROLES.DEALER })
      };
    }

    // Product statistics
    const totalProducts = await Product.countDocuments({ ...tFilter, isActive: true });
    const lowStockProducts = await Product.countDocuments({
      ...tFilter,
      $expr: { $lt: ['$stockQuantity', '$minThreshold'] },
      isActive: true
    });
    const outOfStock = await Product.countDocuments({ ...tFilter, stockQuantity: 0, isActive: true });

    stats.products = {
      total: totalProducts,
      lowStock: lowStockProducts,
      outOfStock
    };

    // Order statistics
    let orderQuery = { ...tFilter };
    if (isBuyerRole(req.user.role)) {
      orderQuery.customerId = req.user._id;
    }

    const totalOrders = await Order.countDocuments(orderQuery);
    const placedOrders = await Order.countDocuments({ ...orderQuery, status: ORDER_STATUS.PLACED });
    const dispatchedOrders = await Order.countDocuments({ ...orderQuery, status: ORDER_STATUS.DISPATCHED });
    const deliveredOrders = await Order.countDocuments({ ...orderQuery, status: ORDER_STATUS.DELIVERED });

    stats.orders = {
      total: totalOrders,
      placed: placedOrders,
      dispatched: dispatchedOrders,
      delivered: deliveredOrders
    };

    // Revenue statistics (Admin/Manager only)
    if (isStaff) {
      const deliveredOrdersList = await Order.find({ ...tFilter, status: ORDER_STATUS.DELIVERED });
      const totalRevenue = deliveredOrdersList.reduce((sum, order) => sum + order.totalAmount, 0);

      const products = await Product.find({ ...tFilter, isActive: true });
      const totalInventoryValue = products.reduce((sum, p) => sum + (p.costPrice * p.stockQuantity), 0);

      stats.revenue = {
        total: totalRevenue.toFixed(2),
        inventoryValue: totalInventoryValue.toFixed(2)
      };

      // Restock statistics
      const pendingRestocks = await RestockRequest.countDocuments({
        ...tFilter,
        status: { $in: [RESTOCK_STATUS.PENDING, RESTOCK_STATUS.EMAIL_SENT] }
      });

      stats.restock = {
        pending: pendingRestocks
      };
    }

    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  }
});

// @route   GET /api/dashboard/recent-activity
// @desc    Get recent activity
// @access  Private
router.get('/recent-activity', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });
    const isStaff = [USER_ROLES.SUPER_ADMIN, USER_ROLES.ADMIN, USER_ROLES.MANAGER].includes(req.user.role);

    let orderQuery = { ...tFilter };
    if (isBuyerRole(req.user.role)) {
      orderQuery.customerId = req.user._id;
    }

    const recentOrders = await Order.find(orderQuery)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('customerId', 'name email shopDetails')
      .populate('items.productId', 'name sku');

    let lowStockProducts = [];
    if (isStaff) {
      lowStockProducts = await Product.find({
        ...tFilter,
        $expr: { $lt: ['$stockQuantity', '$minThreshold'] },
        isActive: true
      })
        .sort({ stockQuantity: 1 })
        .limit(limit);
    }

    res.json({
      success: true,
      data: {
        recentOrders,
        lowStockProducts
      }
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  }
});

// @route   GET /api/dashboard/alerts
// @desc    Get system alerts
// @access  Private/Admin/Manager
router.get('/alerts', isAdminOrManager, async (req, res) => {
  try {
    const alerts = [];
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });
    const tIdFilter = tenantFilter(req, { field: 'tenantId', allowAllForSuperAdmin: true });

    // Low stock alerts
    const lowStockProducts = await Product.find({
      ...tFilter,
      $expr: { $lt: ['$stockQuantity', '$minThreshold'] },
      isActive: true
    }).limit(20);

    lowStockProducts.forEach(product => {
      alerts.push({
        type: 'low_stock',
        severity: product.stockQuantity === 0 ? 'critical' : 'warning',
        message: `${product.name} (${product.sku}) - Stock: ${product.stockQuantity} ${product.unit}`,
        productId: product._id,
        timestamp: new Date()
      });
    });

    // Pending restock requests
    const pendingRestocks = await RestockRequest.find({
      ...tFilter,
      status: { $in: [RESTOCK_STATUS.PENDING, RESTOCK_STATUS.EMAIL_SENT] }
    })
      .populate('productId', 'name sku')
      .limit(20);

    pendingRestocks.forEach(request => {
      alerts.push({
        type: 'restock_pending',
        severity: 'info',
        message: `Pending restock for ${request.productName} - ${request.requestedQuantity} units`,
        requestId: request._id,
        timestamp: request.createdAt
      });
    });

    // Pending orders
    const pendingOrders = await Order.countDocuments({ ...tFilter, status: ORDER_STATUS.PLACED });
    if (pendingOrders > 0) {
      alerts.push({
        type: 'pending_orders',
        severity: 'info',
        message: `${pendingOrders} order(s) waiting to be dispatched`,
        count: pendingOrders,
        timestamp: new Date()
      });
    }

    // Field Agent Proof & Arrival Alerts for Manager/Admin operational review
    const pendingTasks = await FieldAgentTask.find({
      ...tIdFilter,
      $or: [
        { state: { $in: ['PROOF_SUBMITTED', 'REVIEW_REQUIRED'] } },
        { 'proof.reviewState': 'REVIEW_REQUIRED' },
        { state: 'ARRIVED' }
      ]
    })
      .populate('assignedAgentId', 'name email')
      .sort({ updatedAt: -1 })
      .limit(30);

    pendingTasks.forEach(task => {
      const isProof = task.state === 'PROOF_SUBMITTED' || task.proof?.reviewState === 'REVIEW_REQUIRED';
      const agentName = task.assignedAgentId?.name || 'Field Agent';

      if (isProof) {
        alerts.push({
          id: `fa_proof_${task.taskId}`,
          type: 'field_proof',
          severity: 'critical',
          title: `Storefront Proof Submitted: ${task.store?.name || 'Retail Store'}`,
          message: `${agentName} uploaded storefront signboard photo proof for ${task.store?.name || task.taskId}. Review and approval required.`,
          taskId: task.taskId,
          storeId: task.store?.storeId,
          storeName: task.store?.name,
          targetUrl: `/field-reviews?taskId=${task.taskId}`,
          timestamp: task.proof?.submittedAt || task.updatedAt || new Date()
        });
      } else if (task.state === 'ARRIVED') {
        alerts.push({
          id: `fa_arrived_${task.taskId}`,
          type: 'field_arrived',
          severity: 'warning',
          title: `Field Agent Arrived: ${task.store?.name || 'Retail Store'}`,
          message: `${agentName} reached 50m geofence for ${task.store?.name || task.taskId}.`,
          taskId: task.taskId,
          storeId: task.store?.storeId,
          storeName: task.store?.name,
          targetUrl: `/field-reviews?taskId=${task.taskId}`,
          timestamp: task.arrivalEvidence?.evaluatedAt || task.updatedAt || new Date()
        });
      }
    });

    // Recent Field Task Determinations (Verified or Rejected in last 24h)
    const recentResolved = await FieldAgentTask.find({
      ...tIdFilter,
      state: { $in: ['VERIFIED', 'REJECTED'] },
      updatedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
    })
      .populate('assignedAgentId', 'name email')
      .sort({ updatedAt: -1 })
      .limit(10);

    recentResolved.forEach(task => {
      const isVerified = task.state === 'VERIFIED';
      alerts.push({
        id: `fa_resolved_${task.taskId}`,
        type: isVerified ? 'field_verified' : 'field_rejected',
        severity: isVerified ? 'info' : 'warning',
        title: `Storefront Proof ${isVerified ? 'Verified ✓' : 'Rejected ✗'}: ${task.store?.name}`,
        message: `Task ${task.taskId} for ${task.store?.name} was marked ${task.state}.`,
        taskId: task.taskId,
        storeId: task.store?.storeId,
        storeName: task.store?.name,
        targetUrl: `/field-reviews?taskId=${task.taskId}`,
        timestamp: task.updatedAt || new Date()
      });
    });

    // Recent Salesman Check-ins, Photos, Payments, and Order Notes (last 24h)
    const recentVisits = await SalesmanVisit.find({
      ...tIdFilter,
      updatedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
    })
      .populate('salesmanId', 'name email')
      .sort({ updatedAt: -1 })
      .limit(25);

    recentVisits.forEach(visit => {
      const salesmanName = visit.salesmanId?.name || 'Salesman';
      const shopName = visit.shopSnapshot?.name || visit.shopId;

      alerts.push({
        id: `sm_checkin_${visit.visitId}`,
        type: 'salesman_checkin',
        severity: 'info',
        title: `Salesman Check-In: ${shopName}`,
        message: `${salesmanName} checked in at ${shopName} (${Math.round(visit.checkIn?.distanceMeters || 0)}m away).`,
        targetUrl: `/salesman-tracking?visitId=${encodeURIComponent(visit.visitId)}`,
        timestamp: visit.checkIn?.checkedInAt || visit.createdAt || new Date(),
      });

      (visit.photos || []).forEach(photo => {
        alerts.push({
          id: `sm_photo_${photo.proofId}`,
          type: 'salesman_photo',
          severity: 'info',
          title: `Shop Photo Sent: ${shopName}`,
          message: `${salesmanName} uploaded a shop photo for ${shopName}.`,
          targetUrl: `/salesman-tracking?visitId=${encodeURIComponent(visit.visitId)}`,
          timestamp: photo.uploadedAt || visit.updatedAt || new Date(),
        });
      });

      (visit.payments || []).forEach(payment => {
        alerts.push({
          id: `sm_pay_${payment.paymentId}`,
          type: 'salesman_payment',
          severity: 'warning',
          title: `Payment ₹${Number(payment.amount || 0).toLocaleString('en-IN')} (${payment.mode})`,
          message: `${salesmanName} recorded payment at ${shopName}.`,
          targetUrl: `/salesman-tracking?visitId=${encodeURIComponent(visit.visitId)}&tab=payments`,
          timestamp: payment.recordedAt || visit.updatedAt || new Date(),
        });
      });

      (visit.orderNotes || []).forEach(note => {
        alerts.push({
          id: `sm_order_${note.orderNoteId}`,
          type: 'salesman_order',
          severity: note.status === 'NEW' ? 'critical' : 'info',
          title: `Order Note: ${shopName}`,
          message: `${salesmanName}: ${note.noteText.slice(0, 80)}`,
          targetUrl: `/salesman-tracking?visitId=${encodeURIComponent(visit.visitId)}&tab=orders`,
          timestamp: note.createdAt || visit.updatedAt || new Date(),
        });
      });
    });

    // Sort by severity and timestamp
    alerts.sort((a, b) => {
      const severityOrder = { critical: 0, warning: 1, info: 2 };
      const sevA = severityOrder[a.severity] ?? 3;
      const sevB = severityOrder[b.severity] ?? 3;
      if (sevA !== sevB) return sevA - sevB;
      return new Date(b.timestamp) - new Date(a.timestamp);
    });

    res.json({
      success: true,
      data: { alerts }
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: error.message
    });
  }
});

// @route   GET /api/dashboard/charts
// @desc    Get dashboard charts data
// @access  Private
router.get('/charts', async (req, res) => {
  try {
    const tFilter = tenantFilter(req, { allowAllForSuperAdmin: true });
    const products = await Product.find({ ...tFilter, isActive: true }).limit(10);
    const categoryCounts = {};
    products.forEach(p => {
      const cat = p.category || 'General';
      // `?? 0`: a product with 0 (or missing) stock contributes 0 — the old
      // `|| 10` silently inflated every empty product by 10 units
      categoryCounts[cat] = (categoryCounts[cat] || 0) + (p.stockQuantity ?? 0);
    });

    // Honest empty arrays when there is no category data — the old fallback
    // fabricated ['Tools','Hardware',…] with [150, 220, 180, 95] stock numbers.
    const labels = Object.keys(categoryCounts);
    const currentStock = Object.values(categoryCounts);

    res.json({
      success: true,
      data: {
        orderStatus: {
          PLACED: await Order.countDocuments({ ...tFilter, status: ORDER_STATUS.PLACED }),
          DISPATCHED: await Order.countDocuments({ ...tFilter, status: ORDER_STATUS.DISPATCHED }),
          DELIVERED: await Order.countDocuments({ ...tFilter, status: ORDER_STATUS.DELIVERED }),
          // No CANCELLED status exists in ORDER_STATUS — count the literal
          // value so the query matches nothing instead of silently counting
          // every order (undefined would be stripped from the filter).
          CANCELLED: await Order.countDocuments({ ...tFilter, status: 'CANCELLED' })
        },
        inventory: {
          labels,
          currentStock,
          minThreshold: labels.map(() => 20)
        }
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
