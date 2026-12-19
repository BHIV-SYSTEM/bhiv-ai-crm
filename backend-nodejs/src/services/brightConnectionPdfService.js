import '../utils/ensurePolyfills.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js');

const BOILERPLATE_PREFIXES = [
  'list of outstanding due',
  'bills receivable',
  'outstanding receivables',
  'receivable report',
  'total customers:',
  'total amount:',
  'group:',
  'created by https://bizanalyst.in',
  'synthetic demo data',
  'fictional demo data',
  'powered by tally',
];

const IGNORE_SUMMARY_REGEX =
  /^(grand\s*total|sub\s*total|total|page\s+\d+|carried\s+over|brought\s+forward|b\/f|c\/f|continued|end\s+of\s+report)\b/i;

const CONTACT_OR_META_LINE_REGEX =
  /^(gstin|cin|pan|tan|msme|email|e-mail|web|http|www\.|tel|phone|mob|mobile|ph:|fax|regards|sent\s+through|for\s+[a-z])/i;

function parseAmount(raw) {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!text) return null;

  // Reject dates / phone numbers / alphanumeric IDs immediately
  if (/[a-zA-Z]{4,}/.test(text.replace(/\b(?:rs|inr|dr|cr)\b/gi, ''))) return null;
  if (/^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(text)) return null;

  const isNegativeParens = /^\(.*\)$/.test(text);
  const isCredit = /\bcr\b/i.test(text);

  let cleaned = text
    .replace(/[₹$€£]/g, '')
    .replace(/\b(?:rs|inr)\.?\s*/gi, '')
    .replace(/\b(?:dr|cr)\b/gi, '')
    .replace(/\/-$/g, '')
    .replace(/[(),\s]/g, '')
    .trim();

  if (!cleaned || cleaned === '-' || cleaned === '.') return null;

  // Reject 10+ digit integer-only strings (almost always phone numbers / barcodes)
  if (/^\d{10,}$/.test(cleaned)) return null;

  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;

  let signed = num;
  if (isNegativeParens || isCredit) signed = -Math.abs(num);
  return Math.round(signed * 100) / 100;
}

function parseIntVal(raw) {
  if (raw == null) return null;
  const cleaned = String(raw).replace(/[,days\s]/gi, '').trim();
  if (!cleaned || !/^-?\d+$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? Math.trunc(num) : null;
}

function isDateToken(str) {
  const s = (str || '').trim();
  if (!s) return false;
  return (
    /^\d{1,2}\s+[A-Za-z]{3,9}(?:\s+\d{2,4})?$/.test(s) ||
    /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(s) ||
    /^\d{1,2}[-/.][A-Za-z]{3,9}[-/.]\d{2,4}$/.test(s) ||
    /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(s) ||
    /^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{2,4}$/.test(s)
  );
}

export function groupPageItemsIntoLines(items) {
  const cleanItems = (items || [])
    .map((it) => ({
      str: String(it.str || '').trim(),
      x: Number(it.transform?.[4] ?? it.x ?? 0),
      y: Number(it.transform?.[5] ?? it.y ?? 0),
      width: Number(it.width ?? 0),
    }))
    .filter((it) => it.str.length > 0);

  // Sort top-to-bottom (y descending), then left-to-right (x ascending)
  cleanItems.sort((a, b) => (Math.abs(b.y - a.y) > 4 ? b.y - a.y : a.x - b.x));

  const lines = [];
  for (const item of cleanItems) {
    const lastLine = lines[lines.length - 1];
    if (lastLine && Math.abs(lastLine.y - item.y) <= 4) {
      lastLine.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = line.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
  }
  return lines;
}

function splitBizAnalystColumns(lineItems) {
  const cols = { date: [], ref: [], amount: [], dueOn: [], overdue: [] };
  for (const it of lineItems) {
    if (it.x < 115) cols.date.push(it.str);
    else if (it.x < 245) cols.ref.push(it.str);
    else if (it.x < 385) cols.amount.push(it.str);
    else if (it.x < 480) cols.dueOn.push(it.str);
    else cols.overdue.push(it.str);
  }
  return {
    date: cols.date.join(' ').trim(),
    ref: cols.ref.join(' ').trim(),
    amount: cols.amount.join(' ').trim(),
    dueOn: cols.dueOn.join(' ').trim(),
    overdue: cols.overdue.join(' ').trim(),
  };
}

function extractGlobalMetadata(pagesLines, fileName) {
  let totalCustomersReported = null;
  let totalAmountReported = null;
  let group = null;
  let companyName = 'Bright Connections';
  let gstin = null;
  let email = null;
  const addressLines = [];

  const totalPages = pagesLines.length;

  pagesLines.forEach((lines, pageIdx) => {
    const p = pageIdx + 1;
    let inRegards = false;

    for (const line of lines) {
      const text = line.text;
      const low = text.toLowerCase();

      if (p === 1) {
        if (low.startsWith('total customers:')) {
          totalCustomersReported = parseIntVal(text.split(':')[1]);
          continue;
        }
        if (low.startsWith('total amount:')) {
          totalAmountReported = parseAmount(text.split(':')[1]);
          continue;
        }
        if (low.startsWith('group:')) {
          group = text.split(':').slice(1).join(':').trim();
          continue;
        }
        if (!gstin && /\b\d{2}[A-Z]{5}\d{4}[A-Z]\d[A-Z\d]{2}\b/i.test(text)) {
          const m = text.match(/\b(\d{2}[A-Z]{5}\d{4}[A-Z]\d[A-Z\d]{2})\b/i);
          if (m) gstin = m[1].toUpperCase();
        }
      }

      if (p === totalPages && low.startsWith('regards,')) {
        inRegards = true;
        continue;
      }
      if (inRegards) {
        if (low.startsWith('sent through')) {
          inRegards = false;
          continue;
        }
        if (low.startsWith('gstin')) {
          gstin = text.split(':').slice(1).join(':').trim();
        } else if (low.startsWith('e-mail') || low.startsWith('email')) {
          email = text.split(':').slice(1).join(':').trim();
        } else if (text) {
          addressLines.push(text);
        }
      }
    }
  });

  if (addressLines.length > 0) {
    companyName = addressLines[0];
  } else if (pagesLines[0]?.length > 0) {
    // Try capturing first clean company header if not boilerplate
    const firstNonBoiler = pagesLines[0].find(
      (l) =>
        l.text.length >= 3 &&
        l.text.length <= 80 &&
        !BOILERPLATE_PREFIXES.some((p) => l.text.toLowerCase().startsWith(p)) &&
        !CONTACT_OR_META_LINE_REGEX.test(l.text) &&
        !/\d{4,}/.test(l.text)
    );
    if (firstNonBoiler && /pvt|ltd|llp|enterprise|traders|corp|company|inc|connections/i.test(firstNonBoiler.text)) {
      companyName = firstNonBoiler.text;
    }
  }

  return {
    totalCustomersReported,
    totalAmountReported,
    group,
    companyName,
    gstin,
    email,
    address: addressLines.slice(1).join(', '),
    sourceFile: fileName,
  };
}

/**
 * STAGE 1: Exact BizAnalyst "List of outstanding due" column parser.
 * Preserved unchanged for 100% backward compatibility with BizAnalyst exports.
 */
function parseStage1BizAnalystExact(pagesLines) {
  const customers = [];
  let currentCustomer = null;
  let pendingNameParts = [];
  let grandTotalRow = null;
  const totalPages = pagesLines.length;

  pagesLines.forEach((lines, pageIdx) => {
    const p = pageIdx + 1;
    let inRegards = false;
    let expectHeaderWrap = false;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const text = line.text;
      const low = text.toLowerCase();

      if (p === 1 && (low.startsWith('total customers:') || low.startsWith('total amount:') || low.startsWith('group:'))) {
        continue;
      }
      if (BOILERPLATE_PREFIXES.some((pfx) => low.startsWith(pfx))) continue;

      if (p === totalPages && low.startsWith('regards,')) {
        inRegards = true;
        continue;
      }
      if (inRegards) {
        if (low.startsWith('sent through')) inRegards = false;
        continue;
      }

      if (
        (low === 'pending overdue' || low === 'amount by days' || low === 'by days') &&
        line.items.every((it) => it.x >= 280)
      ) {
        expectHeaderWrap = false;
        continue;
      }
      if (expectHeaderWrap) {
        expectHeaderWrap = false;
        if (low.includes('amount') && low.includes('by days')) continue;
      }

      const cols = splitBizAnalystColumns(line.items);
      if (cols.date.toLowerCase() === 'date' && cols.ref.toLowerCase().includes('ref')) {
        expectHeaderWrap = true;
        if (pendingNameParts.length > 0) {
          if (currentCustomer) customers.push(currentCustomer);
          const cleanedParts =
            pendingNameParts.length >= 2 &&
            /-\s*navi mumbai$/i.test(pendingNameParts[pendingNameParts.length - 1])
              ? pendingNameParts.slice(0, -1)
              : pendingNameParts;
          currentCustomer = {
            customer_name: cleanedParts.join(' ').replace(/\s+/g, ' ').trim(),
            entries: [],
            total: null,
            closed: false,
          };
          pendingNameParts = [];
        }
        continue;
      }

      if (
        p === totalPages &&
        (!currentCustomer || currentCustomer.closed) &&
        line.items.length === 2 &&
        line.items[0].str.toLowerCase() === 'total' &&
        line.items[0].x >= 180 &&
        parseAmount(line.items[1].str) !== null
      ) {
        grandTotalRow = parseAmount(line.items[1].str);
        continue;
      }

      if (cols.ref.toLowerCase() === 'total' && parseAmount(cols.amount) !== null) {
        if (!currentCustomer && pendingNameParts.length > 0) {
          currentCustomer = {
            customer_name: pendingNameParts.join(' ').replace(/\s+/g, ' ').trim(),
            entries: [],
            total: null,
            closed: false,
          };
          pendingNameParts = [];
        }
        if (currentCustomer) {
          currentCustomer.total = parseAmount(cols.amount);
          currentCustomer.closed = true;
        }
        continue;
      }

      const parsedAmt = parseAmount(cols.amount);
      const isDataRow =
        parsedAmt !== null &&
        (isDateToken(cols.date) ||
          cols.ref.toLowerCase() === 'on account' ||
          isDateToken(cols.dueOn) ||
          cols.overdue !== '');

      if (isDataRow) {
        if (!currentCustomer || (currentCustomer.closed && pendingNameParts.length > 0)) {
          if (currentCustomer) customers.push(currentCustomer);
          currentCustomer = {
            customer_name: pendingNameParts.length > 0 ? pendingNameParts.join(' ').trim() : 'UNKNOWN_CUSTOMER',
            entries: [],
            total: null,
            closed: false,
          };
          pendingNameParts = [];
        }

        currentCustomer.entries.push({
          date: cols.date || null,
          ref_no: cols.ref || (cols.date ? '' : 'On Account'),
          pending_amount: parsedAmt,
          due_on: cols.dueOn || null,
          overdue_by_days: parseIntVal(cols.overdue),
        });
        continue;
      }

      pendingNameParts.push(text);
    }
  });

  if (currentCustomer) customers.push(currentCustomer);

  // Guard: require at least 1 real named customer (so non-BizAnalyst PDFs fall through cleanly to Stage 2/3)
  const valid = customers.filter(
    (c) => c.customer_name && c.customer_name !== 'UNKNOWN_CUSTOMER' && (c.entries.length > 0 || c.total !== null)
  );
  if (valid.length === 0) return null;

  return { customers: valid, grandTotalRow };
}

function classifyHeaderToken(tokenStr) {
  const s = tokenStr.toLowerCase().trim();
  if (!s) return null;
  if (/^(sr\.?|s\.?no|sl\.?no|#)$/.test(s)) return 'ignore_sr';
  if (/\b(party|customer|dealer|ledger|particulars?|debtor|account\s*name|client|shop)\b/.test(s)) return 'party';
  if (/\b(due\s*on|due\s*date)\b/.test(s)) return 'dueOn';
  if (/\b(overdue|ageing|aging|days)\b/.test(s)) return 'overdue';
  if (/\b(opening)\b/.test(s)) return 'ignore_opening';
  if (/\b(pending|closing|outstanding|receivable|balance|net\s*amt|due\s*amt|amount|amt)\b/.test(s)) return 'amount';
  if (/\b(date|bill\s*dt|vch\s*dt|dt)\b/.test(s)) return 'date';
  if (/\b(ref|bill\s*no|invoice|vch|voucher|doc\s*no)\b/.test(s)) return 'ref';
  if (/\b(city|area|location|region|place)\b/.test(s)) return 'area';
  return null;
}

function detectDynamicHeaderSchema(line) {
  if (!line?.items || line.items.length < 2) return null;

  // Group very close x-items within 18px (e.g. "Party" + "Name", "Pending" + "Amount")
  const merged = [];
  for (const it of line.items) {
    const prev = merged[merged.length - 1];
    if (prev && it.x - (prev.x + Math.max(prev.width || prev.str.length * 5, 18)) <= 16) {
      prev.str = `${prev.str} ${it.str}`.trim();
      prev.endX = Math.max(prev.endX, it.x + (it.width || it.str.length * 5));
      prev.centerX = (prev.x + prev.endX) / 2;
    } else {
      const endX = it.x + (it.width || it.str.length * 5);
      merged.push({ str: it.str, x: it.x, endX, centerX: (it.x + endX) / 2 });
    }
  }

  const columns = [];
  const usedRoles = new Set();
  for (const cell of merged) {
    const role = classifyHeaderToken(cell.str);
    if (!role) continue;
    // If multiple amount columns appear (e.g. Opening vs Pending), prefer Pending/Closing/Balance
    if (role === 'amount' && usedRoles.has('amount')) {
      const isStronger = /\b(pending|closing|outstanding|receivable)\b/i.test(cell.str);
      if (!isStronger) continue;
      const idx = columns.findIndex((c) => c.role === 'amount');
      if (idx >= 0) columns[idx] = { role, centerX: cell.centerX, label: cell.str };
      continue;
    }
    usedRoles.add(role);
    columns.push({ role, centerX: cell.centerX, label: cell.str });
  }

  const hasAmount = columns.some((c) => c.role === 'amount');
  const hasEntityOrDate = columns.some((c) => ['party', 'date', 'ref'].includes(c.role));
  if (!hasAmount || !hasEntityOrDate || columns.length < 2) return null;

  columns.sort((a, b) => a.centerX - b.centerX);
  return columns;
}

function mapLineToDynamicSchema(lineItems, schema) {
  const buckets = {};
  for (const col of schema) buckets[col.role] = [];

  for (const it of lineItems) {
    const itemCenter = it.x + (it.width ? it.width / 2 : 0);
    let bestCol = schema[0];
    let bestDist = Infinity;
    for (const col of schema) {
      const d = Math.abs(itemCenter - col.centerX);
      if (d < bestDist) {
        bestDist = d;
        bestCol = col;
      }
    }
    buckets[bestCol.role].push(it.str);
  }

  const out = {};
  for (const [k, arr] of Object.entries(buckets)) {
    out[k] = arr.join(' ').replace(/\s+/g, ' ').trim();
  }
  return out;
}

/**
 * STAGE 2: Dynamic Header-Aware ERP Table Parser.
 * Works with Tally Prime (Bills Receivable / Party Summary), Busy, Marg, Zoho, and Excel-to-PDF reports.
 */
function parseStage2DynamicTables(pagesLines) {
  let activeSchema = null;
  const customerMap = new Map();
  let currentGroupParty = null;
  let pendingPartyLabel = '';
  let grandTotalRow = null;

  const ensureCustomer = (rawName, area = '') => {
    const cleanName = String(rawName || '').replace(/\s+/g, ' ').trim();
    if (!cleanName || cleanName.length < 2) return null;
    if (IGNORE_SUMMARY_REGEX.test(cleanName) || CONTACT_OR_META_LINE_REGEX.test(cleanName)) return null;
    const key = cleanName.toLowerCase();
    if (!customerMap.has(key)) {
      customerMap.set(key, {
        customer_name: cleanName,
        area: area || '',
        entries: [],
        total: null,
      });
    }
    return customerMap.get(key);
  };

  for (const lines of pagesLines) {
    let inRegards = false;

    for (const line of lines) {
      const text = line.text;
      const low = text.toLowerCase();

      if (BOILERPLATE_PREFIXES.some((pfx) => low.startsWith(pfx))) continue;
      if (low.startsWith('regards,')) {
        inRegards = true;
        continue;
      }
      if (inRegards) {
        if (low.startsWith('sent through')) inRegards = false;
        continue;
      }

      // Check if this line defines or refreshes the table column schema
      const detected = detectDynamicHeaderSchema(line);
      if (detected) {
        activeSchema = detected;
        if (pendingPartyLabel && !detected.some((c) => c.role === 'party')) {
          currentGroupParty = pendingPartyLabel;
          pendingPartyLabel = '';
        }
        continue;
      }

      if (!activeSchema) {
        // Track potential party title line just before first header
        if (
          text.length >= 3 &&
          text.length <= 90 &&
          /[a-zA-Z]{2,}/.test(text) &&
          !CONTACT_OR_META_LINE_REGEX.test(text) &&
          !IGNORE_SUMMARY_REGEX.test(text) &&
          parseAmount(text) === null
        ) {
          pendingPartyLabel = text;
        }
        continue;
      }

      const row = mapLineToDynamicSchema(line.items, activeSchema);
      const amt = parseAmount(row.amount);

      // Handle Grand Total / Customer Total rows
      if (IGNORE_SUMMARY_REGEX.test(row.party || row.ref || row.date || text)) {
        if (/grand\s*total/i.test(text) && amt !== null) {
          grandTotalRow = amt;
        } else if (
          /^total\b/i.test(row.ref || row.date || '') &&
          currentGroupParty &&
          amt !== null
        ) {
          const cust = ensureCustomer(currentGroupParty);
          if (cust) cust.total = amt;
          currentGroupParty = null;
        }
        continue;
      }

      const hasPartyColumn = activeSchema.some((c) => c.role === 'party');

      if (hasPartyColumn) {
        if (row.party && amt !== null && /[a-zA-Z]{2,}/.test(row.party)) {
          const cust = ensureCustomer(row.party, row.area || '');
          if (cust) {
            cust.entries.push({
              date: isDateToken(row.date) ? row.date : row.date || null,
              ref_no: row.ref || (isDateToken(row.date) ? '' : 'Ledger Balance'),
              pending_amount: amt,
              due_on: row.dueOn || null,
              overdue_by_days: parseIntVal(row.overdue),
            });
          }
          continue;
        }
      } else if (amt !== null && (isDateToken(row.date) || row.ref || isDateToken(row.dueOn) || row.overdue)) {
        const partyName = currentGroupParty || pendingPartyLabel;
        if (partyName) {
          const cust = ensureCustomer(partyName);
          if (cust) {
            cust.entries.push({
              date: row.date || null,
              ref_no: row.ref || 'On Account',
              pending_amount: amt,
              due_on: row.dueOn || null,
              overdue_by_days: parseIntVal(row.overdue),
            });
          }
        }
        continue;
      }

      // Single text line acting as next party group header (for grouped bill tables without party column)
      if (!hasPartyColumn && amt === null && /[a-zA-Z]{2,}/.test(text) && !CONTACT_OR_META_LINE_REGEX.test(text)) {
        currentGroupParty = text;
        pendingPartyLabel = text;
      }
    }
  }

  const list = Array.from(customerMap.values()).filter((c) => c.entries.length > 0 || c.total !== null);
  if (list.length === 0) return null;
  return { customers: list, grandTotalRow };
}

/**
 * STAGE 3: Generic Headerless / Free-Form Text Fallback.
 * Extracts "Party Name ... Amount" or "Party Title + Date/Ref/Amount" lines from unstructured PDFs.
 */
function parseStage3GenericLines(pagesLines) {
  const customerMap = new Map();
  let lastPartyTitle = null;

  const ensureCustomer = (rawName) => {
    const clean = String(rawName || '')
      .replace(/^\d+[\.)\]]\s*/, '') // strip leading serial "1. " or "2) "
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || clean.length < 3 || !/[a-zA-Z]{2,}/.test(clean)) return null;
    if (IGNORE_SUMMARY_REGEX.test(clean) || CONTACT_OR_META_LINE_REGEX.test(clean)) return null;
    if (/\b(party\s*name|customer\s*name|particulars|date\s+ref|bill\s*no|invoice\s*no|opening|closing\s*balance)\b/i.test(clean)) {
      return null;
    }
    const key = clean.toLowerCase();
    if (!customerMap.has(key)) {
      customerMap.set(key, { customer_name: clean, entries: [], total: null });
    }
    return customerMap.get(key);
  };

  for (const lines of pagesLines) {
    for (const line of lines) {
      const text = line.text;
      const low = text.toLowerCase();
      if (!text || BOILERPLATE_PREFIXES.some((p) => low.startsWith(p))) continue;
      if (CONTACT_OR_META_LINE_REGEX.test(text)) continue;

      if (IGNORE_SUMMARY_REGEX.test(text)) continue;

      const items = line.items || [];
      if (items.length >= 2) {
        const lastItem = items[items.length - 1];
        const secondLast = items[items.length - 2];

        // Check if rightmost token is a numeric amount (optionally preceded by currency / Dr / Cr)
        let amt = parseAmount(lastItem.str);
        let consumedRight = 1;
        if (amt === null && /^(dr|cr|\/-)$/i.test(lastItem.str)) {
          amt = parseAmount(`${secondLast.str} ${lastItem.str}`);
          consumedRight = 2;
        }

        if (amt !== null) {
          const leftTokens = items.slice(0, items.length - consumedRight).map((i) => i.str);
          const leftText = leftTokens.join(' ').trim();

          // Check if left text starts with a date (dated invoice row under previous party heading)
          const firstTok = leftTokens[0] || '';
          const firstThreeTok = leftTokens.slice(0, 3).join(' ');
          const rowDate = isDateToken(firstThreeTok)
            ? firstThreeTok
            : isDateToken(firstTok)
              ? firstTok
              : null;

          if (rowDate && lastPartyTitle) {
            const cust = ensureCustomer(lastPartyTitle);
            if (cust) {
              const refStr = leftText.slice(rowDate.length).trim() || 'Invoice';
              cust.entries.push({
                date: rowDate,
                ref_no: refStr,
                pending_amount: amt,
                due_on: null,
                overdue_by_days: null,
              });
              continue;
            }
          }

          // Otherwise treat leftText as "Party Name" if it contains letters and isn't a standalone number/date
          if (/[a-zA-Z]{3,}/.test(leftText) && !isDateToken(leftText)) {
            const cust = ensureCustomer(leftText);
            if (cust) {
              lastPartyTitle = cust.customer_name;
              cust.entries.push({
                date: null,
                ref_no: 'Closing Balance',
                pending_amount: amt,
                due_on: null,
                overdue_by_days: null,
              });
              continue;
            }
          }
        }
      }

      // Single text-only line that could be a party heading
      if (
        text.length >= 3 &&
        text.length <= 80 &&
        /[a-zA-Z]{3,}/.test(text) &&
        parseAmount(text) === null &&
        !isDateToken(text)
      ) {
        lastPartyTitle = text;
      }
    }
  }

  const list = Array.from(customerMap.values()).filter((c) => c.entries.length > 0);
  return list.length > 0 ? { customers: list, grandTotalRow: null } : null;
}

function buildCanonicalReceivableLedger({ customers, grandTotalRow, meta, fileName, pageCount, strategy }) {
  const dateMatch = fileName.match(/(\d{1,2}[-_\s]+[A-Za-z0-9]+[-_\s]+\d{2,4})/);
  const reportDate = dateMatch ? dateMatch[1].replace(/_/g, ' ') : null;
  const stem = fileName.replace(/\.(pdf|csv|txt)$/i, '').replace(/\s+/g, '_');
  const reportId = `RCV-BC-${stem}`;
  const nowIso = new Date().toISOString();

  let computedGrandTotal = 0;
  const mismatches = [];
  const canonicalCustomers = [];

  customers.forEach((cust, idx) => {
    const entriesSum =
      Math.round(cust.entries.reduce((acc, e) => acc + (e.pending_amount || 0), 0) * 100) / 100;
    const totalPending =
      cust.total !== null && cust.total !== undefined
        ? Math.round(cust.total * 100) / 100
        : entriesSum;

    if (cust.total !== null && cust.total !== undefined && Math.abs(totalPending - entriesSum) > 0.05) {
      mismatches.push({
        customer_name: cust.customer_name,
        reported_total: totalPending,
        computed_sum: entriesSum,
      });
    }

    const overdueVals = cust.entries
      .map((e) => e.overdue_by_days)
      .filter((v) => v !== null && v !== undefined);
    const maxOverdue = overdueVals.length > 0 ? Math.max(...overdueVals) : 0;
    computedGrandTotal = Math.round((computedGrandTotal + totalPending) * 100) / 100;

    const custId = `CUST-BC-${String(idx + 1).padStart(3, '0')}`;
    canonicalCustomers.push({
      mdu_type: 'receivable_customer_ledger',
      tenant_id: 'tenant_bright_connection',
      customer_id: custId,
      customer_name: cust.customer_name,
      ...(cust.area ? { area: cust.area } : {}),
      group: meta.group || 'ARUN CHALKE',
      total_pending_amount: totalPending,
      invoice_count: cust.entries.length,
      max_overdue_days: maxOverdue,
      entries: cust.entries,
      canonical_version: '1.0',
      transformed_at: nowIso,
      source_context: {
        source_system: strategy === 'csv_tabular' ? 'tally_csv_import' : 'tally_bizanalyst_pdf',
        parse_strategy: strategy,
        connected_company_id: 'bc_bright_connection_001',
        connected_company_name: meta.companyName,
        store_id: custId,
        store_name: cust.customer_name,
        location_identifier: cust.area || 'Mumbai',
        store_context_available: true,
        source_entity: 'receivable_customer_ledger',
        source_record_id: custId,
        source_timestamp: reportDate,
        received_at: nowIso,
        group: meta.group || 'ARUN CHALKE',
      },
    });
  });

  const reportedGrand = grandTotalRow ?? meta.totalAmountReported ?? computedGrandTotal;

  const metadata = {
    report_title: 'List of outstanding due.',
    company_name: meta.companyName,
    address: meta.address,
    location: 'Mumbai 400104',
    gstin: meta.gstin,
    email: meta.email,
    group: meta.group || 'ARUN CHALKE',
    source_app: strategy === 'csv_tabular' ? 'Tally / Excel CSV Export' : 'Tally / BizAnalyst PDF',
    parse_strategy: strategy,
    total_customers_reported: meta.totalCustomersReported ?? canonicalCustomers.length,
    total_amount_reported: meta.totalAmountReported ?? reportedGrand,
    source_file: fileName,
    page_count: pageCount,
    report_date: reportDate,
  };

  return {
    mdu_type: 'receivable_ledger',
    tenant_id: 'tenant_bright_connection',
    report_id: reportId,
    metadata,
    total_customers: canonicalCustomers.length,
    total_amount: computedGrandTotal,
    customers: canonicalCustomers,
    canonical_version: '1.0',
    transformed_at: nowIso,
    source_context: {
      source_system: strategy === 'csv_tabular' ? 'tally_csv_import' : 'tally_bizanalyst_pdf',
      parse_strategy: strategy,
      connected_company_id: 'bc_bright_connection_001',
      connected_company_name: meta.companyName,
      store_id: null,
      store_name: meta.companyName,
      location_identifier: 'Mumbai 400104',
      store_context_available: false,
      source_entity: 'receivable_ledger',
      source_record_id: reportId,
      source_timestamp: reportDate,
      received_at: nowIso,
      gstin: meta.gstin,
      group: meta.group || 'ARUN CHALKE',
    },
    validation: {
      customer_count_matches_header:
        canonicalCustomers.length === (meta.totalCustomersReported ?? canonicalCustomers.length),
      reported_customers: meta.totalCustomersReported ?? canonicalCustomers.length,
      parsed_customers: canonicalCustomers.length,
      grand_total_matches_header: Math.abs(computedGrandTotal - Number(reportedGrand)) <= 0.05,
      reported_grand_total: Number(reportedGrand),
      computed_grand_total: computedGrandTotal,
      customer_total_mismatches: mismatches,
    },
  };
}

/**
 * Multi-stage parser operating on pre-grouped page lines (exported for clean testing across layouts).
 */
export function parseReceivablePagesLines(pagesLines, fileName = 'Receivable.pdf') {
  const totalChars = pagesLines.reduce(
    (sum, lines) => sum + lines.reduce((ls, l) => ls + (l.text || '').replace(/\s+/g, '').length, 0),
    0
  );

  if (totalChars < 20) {
    const err = new Error(
      'This PDF contains no selectable text (likely an image scan). Please export a searchable PDF or CSV from Tally / Excel.'
    );
    err.code = 'SCANNED_PDF';
    throw err;
  }

  const meta = extractGlobalMetadata(pagesLines, fileName);

  // Stage 1: Exact BizAnalyst layout
  const stage1 = parseStage1BizAnalystExact(pagesLines);
  if (stage1 && stage1.customers.length > 0) {
    return buildCanonicalReceivableLedger({
      customers: stage1.customers,
      grandTotalRow: stage1.grandTotalRow,
      meta,
      fileName,
      pageCount: pagesLines.length,
      strategy: 'bizanalyst_exact',
    });
  }

  // Stage 2: Dynamic Header-Aware ERP table parser (Tally Prime, Busy, Marg, Zoho, Excel-to-PDF)
  const stage2 = parseStage2DynamicTables(pagesLines);
  if (stage2 && stage2.customers.length > 0) {
    return buildCanonicalReceivableLedger({
      customers: stage2.customers,
      grandTotalRow: stage2.grandTotalRow,
      meta,
      fileName,
      pageCount: pagesLines.length,
      strategy: 'dynamic_erp_table',
    });
  }

  // Stage 3: Generic headerless line-level fallback
  const stage3 = parseStage3GenericLines(pagesLines);
  if (stage3 && stage3.customers.length > 0) {
    return buildCanonicalReceivableLedger({
      customers: stage3.customers,
      grandTotalRow: stage3.grandTotalRow,
      meta,
      fileName,
      pageCount: pagesLines.length,
      strategy: 'generic_line_fallback',
    });
  }

  return buildCanonicalReceivableLedger({
    customers: [],
    grandTotalRow: null,
    meta,
    fileName,
    pageCount: pagesLines.length,
    strategy: 'none_matched',
  });
}

function splitCsvLine(line, delimiter) {
  const cells = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

/**
 * Parse a Tally / Excel CSV or TSV receivable export into the same Canonical MDU Receivable Ledger.
 */
export function parseReceivableCsvBuffer(buffer, fileName = 'Receivable.csv') {
  const raw = Buffer.isBuffer(buffer) ? buffer.toString('utf8') : String(buffer || '');
  const rawLines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (rawLines.length < 2) {
    return buildCanonicalReceivableLedger({
      customers: [],
      grandTotalRow: null,
      meta: { companyName: 'Bright Connections', address: '', gstin: null, email: null, group: null },
      fileName,
      pageCount: 1,
      strategy: 'csv_tabular',
    });
  }

  const delimiter = rawLines[0].includes('\t') ? '\t' : rawLines[0].includes(';') ? ';' : ',';

  // Find header row in first 10 lines
  let headerIdx = 0;
  let headers = splitCsvLine(rawLines[0], delimiter);
  for (let i = 0; i < Math.min(10, rawLines.length); i += 1) {
    const cols = splitCsvLine(rawLines[i], delimiter);
    const roles = cols.map((c) => classifyHeaderToken(c)).filter(Boolean);
    if (roles.includes('party') && roles.includes('amount')) {
      headerIdx = i;
      headers = cols;
      break;
    }
  }

  const colIndex = {};
  headers.forEach((h, idx) => {
    const role = classifyHeaderToken(h);
    if (role && colIndex[role] === undefined) colIndex[role] = idx;
  });

  // Fallback column guess if headerless 2-col CSV (Name, Amount)
  if (colIndex.party === undefined) colIndex.party = 0;
  if (colIndex.amount === undefined) colIndex.amount = headers.length > 1 ? headers.length - 1 : 1;

  const customerMap = new Map();
  for (let r = headerIdx + 1; r < rawLines.length; r += 1) {
    const cells = splitCsvLine(rawLines[r], delimiter);
    const name = String(cells[colIndex.party] || '').trim();
    const amt = parseAmount(cells[colIndex.amount]);
    if (!name || amt === null || IGNORE_SUMMARY_REGEX.test(name)) continue;

    const key = name.toLowerCase();
    if (!customerMap.has(key)) {
      customerMap.set(key, {
        customer_name: name,
        area: colIndex.area !== undefined ? cells[colIndex.area] || '' : '',
        entries: [],
        total: null,
      });
    }
    customerMap.get(key).entries.push({
      date: colIndex.date !== undefined ? cells[colIndex.date] || null : null,
      ref_no: colIndex.ref !== undefined ? cells[colIndex.ref] || 'Ledger Balance' : 'Ledger Balance',
      pending_amount: amt,
      due_on: colIndex.dueOn !== undefined ? cells[colIndex.dueOn] || null : null,
      overdue_by_days: colIndex.overdue !== undefined ? parseIntVal(cells[colIndex.overdue]) : null,
    });
  }

  return buildCanonicalReceivableLedger({
    customers: Array.from(customerMap.values()),
    grandTotalRow: null,
    meta: { companyName: 'Bright Connections', address: '', gstin: null, email: null, group: null },
    fileName,
    pageCount: 1,
    strategy: 'csv_tabular',
  });
}

/**
 * Parse ANY searchable Tally / BizAnalyst / ERP Receivable PDF Buffer in pure Node.js.
 * Uses a 3-stage adaptive waterfall:
 *   1. BizAnalyst exact layout
 *   2. Dynamic header-aware ERP table parser
 *   3. Generic line-level fallback
 */
export async function parseReceivablePdfBuffer(buffer, fileName = 'Receivable.pdf') {
  if (/\.(csv|tsv|txt)$/i.test(fileName)) {
    return parseReceivableCsvBuffer(buffer, fileName);
  }

  const uint8 = buffer instanceof Uint8Array ? new Uint8Array(buffer) : new Uint8Array(Buffer.from(buffer));
  const doc = await pdfjsLib.getDocument({ data: uint8, useSystemFonts: true, verbosity: 0 }).promise;

  const pagesLines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    pagesLines.push(groupPageItemsIntoLines(tc.items || []));
  }

  return parseReceivablePagesLines(pagesLines, fileName);
}
