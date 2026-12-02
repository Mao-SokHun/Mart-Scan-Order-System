import { Product } from '../types';

const KHMER_DIGITS: Record<string, string> = {
  '០': '0',
  '១': '1',
  '២': '2',
  '៣': '3',
  '៤': '4',
  '៥': '5',
  '៦': '6',
  '៧': '7',
  '៨': '8',
  '៩': '9',
};

/**
 * Canonical barcode sanitizer used consistently across Excel import,
 * camera scanner, USB barcode gun, manual entry, UI rendering, and lookup.
 */
export const normalizeBarcode = (raw: unknown): string => {
  if (raw === null || raw === undefined) return '';
  let str = String(raw);

  // Convert Khmer numerals (០-៩) to ASCII digits (0-9)
  str = str.replace(/[០-៩]/g, (ch) => KHMER_DIGITS[ch] ?? ch);

  // Convert full-width ASCII variants (e.g. IME artifacts) to standard ASCII
  str = str.replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );

  // Normalize Unicode dashes (en-dash, em-dash, minus) to ASCII hyphen-minus
  str = str.replace(/[\u2010-\u2015\u2212]/g, '-');

  // Remove invisible control chars, zero-width chars, and replace NBSP with regular space
  str = str
    .replace(/\u00A0/g, ' ')
    .replace(/[\x00-\x1F\x7F-\x9F\u200B-\u200D\uFEFF]/g, '')
    .trim();

  // Strip trailing ".0" produced by Excel/spreadsheet float serialization
  if (str.endsWith('.0')) {
    str = str.slice(0, -2).trim();
  }

  return str;
};

/**
 * Returns true if the barcode can be cleanly encoded as ISO-15417 Code 128
 * (printable 7-bit ASCII characters without empty string).
 */
export const isCode128Encodable = (raw: unknown): boolean => {
  const clean = normalizeBarcode(raw);
  if (!clean) return false;
  return /^[\x20-\x7E]+$/.test(clean);
};

/**
 * Smart product catalog lookup by barcode:
 * 1) Case-insensitive normalized exact match
 * 2) Universal numeric UPC-A / EAN-13 / GTIN-14 leading-zero fallback
 */
export const findMatchingProductByBarcode = (
  list: Product[],
  rawBarcode: string
): Product | undefined => {
  const clean = normalizeBarcode(rawBarcode).toLowerCase();
  if (!clean) return undefined;

  const exact = list.find(
    (p) => normalizeBarcode(p.barcode).toLowerCase() === clean
  );
  if (exact) return exact;

  if (/^\d+$/.test(clean)) {
    const strippedClean = clean.replace(/^0+/, '');
    if (strippedClean.length >= 6) {
      return list.find((p) => {
        const pCode = normalizeBarcode(p.barcode).toLowerCase();
        return /^\d+$/.test(pCode) && pCode.replace(/^0+/, '') === strippedClean;
      });
    }
  }

  return undefined;
};
