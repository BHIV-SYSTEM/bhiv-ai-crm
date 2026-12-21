import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Company from '../models/Company.js';
import { HTTP_STATUS, USER_ROLES } from '../config/constants.js';

const isDbConnectivityError = (err) => {
  const name = err?.name || '';
  const msg = String(err?.message || '');
  return (
    name === 'MongooseError' ||
    name === 'MongoNetworkError' ||
    name === 'MongoServerSelectionError' ||
    name === 'MongoNotConnectedError' ||
    name === 'MongoTopologyClosedError' ||
    /buffering timed out|not connected|topology was destroyed|client must be connected/i.test(msg)
  );
};

export const protect = async (req, res, next) => {
  try {
    let token;

    // Get token from header
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.slice(7).trim();
    }

    if (!token) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: 'Not authorized to access this route'
      });
    }

    if (!process.env.JWT_SECRET) {
      return res.status(503).json({
        success: false,
        message: 'Authentication service is not configured.'
      });
    }

    // Fail closed when database is unavailable — never fabricate fallback identities.
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Authentication database is unavailable.'
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: 'Invalid token'
      });
    }

    if (!decoded?.id || !mongoose.isValidObjectId(decoded.id)) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: 'Invalid token'
      });
    }

    let user;
    try {
      user = await User.findById(decoded.id).select('-password');
    } catch (dbErr) {
      if (mongoose.connection.readyState !== 1 || isDbConnectivityError(dbErr)) {
        return res.status(503).json({
          success: false,
          message: 'Authentication database is unavailable.'
        });
      }
      throw dbErr;
    }

    if (!user || user.isDeleted === true || Boolean(user.deletedAt)) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json({
        success: false,
        message: 'Not authorized to access this route'
      });
    }

    if (!user.isActive) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: 'User account is deactivated'
      });
    }

    // Enforce valid & active company tenant for non-super-admin users
    if (user.role !== USER_ROLES.SUPER_ADMIN) {
      const tenantId = typeof user.tenant_id === 'string' ? user.tenant_id.trim() : '';
      if (!tenantId) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'A valid tenant assignment is required.'
        });
      }

      let company;
      try {
        company = await Company.findOne({ tenant_id: tenantId })
          .select(
            'name code tenant_id isActive enabledModules tenantPolicies rolePermissionMatrix ownerUserId defaultCheckInRadiusMeters maxCheckInRadiusMeters minCheckInRadiusMeters geofenceConfigVersion'
          )
          .lean();
      } catch (dbErr) {
        if (mongoose.connection.readyState !== 1 || isDbConnectivityError(dbErr)) {
          return res.status(503).json({
            success: false,
            message: 'Authentication database is unavailable.'
          });
        }
        throw dbErr;
      }

      if (!company) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: 'Invalid or unregistered tenant workspace.'
        });
      }

      if (!company.isActive) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: `Company workspace "${company.name}" is currently suspended. Contact Super Admin.`
        });
      }

      req.company = company;
    }

    req.user = user;
    next();
  } catch {
    return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: 'Authentication error'
    });
  }
};

// Generate JWT Token
export const generateToken = (userId) => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured');
  }
  return jwt.sign(
    { id: userId },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
};
