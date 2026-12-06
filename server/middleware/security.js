const rateLimit = require('express-rate-limit');

/**
 * Escape special regex characters to prevent ReDoS / regex injection in MongoDB $regex queries.
 */
const escapeRegex = (str = '') => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Strip dangerous XSS payloads (script tags, event handlers, javascript: URIs) from strings
 * while preserving legitimate academic/mathematical text.
 */
const sanitizeString = (val) => {
  if (typeof val !== 'string') return val;
  return val
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/<\s*iframe[^>]*>[\s\S]*?<\s*\/\s*iframe\s*>/gi, '')
    .replace(/\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/\0/g, '');
};

/**
 * Recursively sanitize an object/array against NoSQL operator injection ($-prefixed keys,
 * dotted keys, __proto__/constructor/prototype pollution) and XSS payloads.
 */
const sanitizeObject = (obj, depth = 0) => {
  if (depth > 12 || obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return sanitizeString(obj);
  if (Array.isArray(obj)) return obj.map((item) => sanitizeObject(item, depth + 1));
  if (typeof obj !== 'object') return obj;

  const clean = {};
  for (const [key, value] of Object.entries(obj)) {
    if (
      key.startsWith('$') ||
      key.includes('.') ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype'
    ) {
      continue;
    }
    clean[key] = sanitizeObject(value, depth + 1);
  }
  return clean;
};

/**
 * Express middleware to sanitize req.body, req.query, and req.params.
 */
const sanitizeRequest = (req, _res, next) => {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeObject(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeObject(req.params);
  }
  next();
};

/**
 * General API rate limiter to prevent API abuse and DoS.
 */
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests from this IP. Please try again later.' },
});

module.exports = {
  escapeRegex,
  sanitizeString,
  sanitizeObject,
  sanitizeRequest,
  apiLimiter,
};
