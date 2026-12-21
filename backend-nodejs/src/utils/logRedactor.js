const SENSITIVE_KEY_PATTERN =
  /^(password|pass|token|jwt|secret|authorization|apikey|api_key|cookie|set-cookie|gstin|gstnumber|phone|email|address|accountnumber|amount|totalamount)$/i;

/**
 * Redacts query string parameters from URLs before writing HTTP access logs.
 */
export function redactUrlQuery(url = '') {
  const str = String(url || '');
  const qIndex = str.indexOf('?');
  if (qIndex === -1) return str;
  return `${str.slice(0, qIndex)}?[REDACTED]`;
}

/**
 * Returns a redacted shallow copy of an object or Error summary suitable for logs.
 */
export function redactLogObject(input, depth = 0) {
  if (input === null || input === undefined) return input;
  if (depth > 3) return '[TRUNCATED]';
  if (typeof input === 'string') {
    return input
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
      .replace(/mongodb(?:\+srv)?:\/\/[^\s"']+/gi, 'mongodb://[REDACTED]');
  }
  if (typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.slice(0, 10).map((item) => redactLogObject(item, depth + 1));
  }

  const out = {};
  for (const [key, val] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactLogObject(val, depth + 1);
    }
  }
  return out;
}

export function safeErrorSummary(err) {
  if (!err) return { message: 'Unknown error' };
  return {
    name: err.name || 'Error',
    code: err.code || undefined,
    statusCode: err.statusCode || err.status || undefined,
    message: redactLogObject(err.message || 'Unexpected error'),
  };
}

export default {
  redactUrlQuery,
  redactLogObject,
  safeErrorSummary,
};
