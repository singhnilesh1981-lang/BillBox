// Pure Code 128B barcode encoder and unique SKU generator (zero external dependencies)

const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

export interface BarcodeBar {
  x: number;
  width: number;
}

export interface EncodedBarcode {
  bars: BarcodeBar[];
  totalWidth: number;
  value: string;
}

/**
 * Encodes an ASCII string into Code 128B bars (with quiet zones of 10 modules on each side).
 * Unsupported characters outside ASCII 32..126 are stripped/normalized cleanly.
 */
export function encodeCode128B(rawValue: string): EncodedBarcode | null {
  const normalized = rawValue
    .trim()
    .split('')
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code <= 126;
    })
    .join('');

  if (!normalized) return null;

  const START_B = 104;
  const STOP = 106;

  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < normalized.length; i++) {
    const val = normalized.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP);

  const quietZone = 8;
  let cursor = quietZone;
  const bars: BarcodeBar[] = [];

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let j = 0; j < pattern.length; j++) {
      const width = Number(pattern[j]);
      if (j % 2 === 0) {
        bars.push({ x: cursor, width });
      }
      cursor += width;
    }
  }

  return {
    bars,
    totalWidth: cursor + quietZone,
    value: normalized,
  };
}

export function hasValidSku(sku: string | undefined | null): boolean {
  return Boolean(sku && sku.trim().length > 0);
}

/**
 * Generates a unique uppercase SKU derived from product category (e.g. GRO-1001)
 * that never collides with any existing SKU in `existingSkus`.
 * Mutates `existingSkus` to reserve the generated SKU for batch operations.
 */
export function generateUniqueSku(category: string, existingSkus: Set<string>): string {
  const letters = category
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3);
  const prefix = (letters.length >= 2 ? letters : 'SKU').padEnd(3, 'X').slice(0, 3);

  // First try clean 3-4 digit sequential numbers starting at 101
  for (let num = 101; num <= 9999; num++) {
    const candidate = `${prefix}-${num}`;
    if (!existingSkus.has(candidate)) {
      existingSkus.add(candidate);
      return candidate;
    }
  }

  // Fallback with random alphanumeric suffix if dense
  while (true) {
    const rand = Math.floor(100000 + Math.random() * 900000);
    const candidate = `${prefix}-${rand}`;
    if (!existingSkus.has(candidate)) {
      existingSkus.add(candidate);
      return candidate;
    }
  }
}
