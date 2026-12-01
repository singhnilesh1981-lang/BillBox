import { Product } from '../types/shop';

export interface ParsedCsvProductInput {
  rowNumber: number;
  sku: string;
  name: string;
  category: string;
  purchasePrice: number;
  sellingPrice: number;
  stock: number;
  lowStockThreshold: number;
}

export interface CsvProductPreviewRow {
  rowNumber: number;
  status: 'new' | 'update' | 'error';
  error?: string;
  existingProduct?: Product;
  data: ParsedCsvProductInput;
}

function parseCsvRows(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  row.push(field.trim());
  if (row.some((c) => c !== '')) {
    rows.push(row);
  }

  return rows;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findColumnIndex(headers: string[], aliases: string[]): number {
  const normalizedHeaders = headers.map(normalizeHeader);
  for (const alias of aliases) {
    const idx = normalizedHeaders.indexOf(alias);
    if (idx !== -1) return idx;
  }
  return -1;
}

function parseNumberCell(raw: string): number | null {
  const cleaned = raw.replace(/[₹$,\s]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function parseProductsCsv(
  csvText: string,
  existingProducts: Product[],
  defaultThreshold: number
): {
  fatalError?: string;
  rows: CsvProductPreviewRow[];
} {
  const rawRows = parseCsvRows(csvText);
  if (rawRows.length === 0) {
    return { fatalError: 'The uploaded CSV file is empty.', rows: [] };
  }
  if (rawRows.length < 2) {
    return {
      fatalError: 'CSV must include a header row and at least one product row.',
      rows: [],
    };
  }

  const headers = rawRows[0];
  const skuIdx = findColumnIndex(headers, ['sku', 'skucode', 'barcode', 'itemcode', 'code']);
  const nameIdx = findColumnIndex(headers, ['itemname', 'productname', 'name', 'title', 'item']);
  const categoryIdx = findColumnIndex(headers, ['category', 'group', 'dept', 'department']);
  const purchaseIdx = findColumnIndex(headers, [
    'purchaseprice',
    'costprice',
    'cost',
    'buyprice',
    'buyingprice',
    'unitcost',
  ]);
  const sellingIdx = findColumnIndex(headers, [
    'sellingprice',
    'saleprice',
    'price',
    'mrp',
    'rate',
    'sellingrate',
  ]);
  const stockIdx = findColumnIndex(headers, [
    'stock',
    'availablequantity',
    'availableqty',
    'quantity',
    'qty',
    'openingstock',
  ]);
  const thresholdIdx = findColumnIndex(headers, [
    'lowstockthreshold',
    'minstock',
    'minimumstock',
    'minthreshold',
    'lowstockalert',
    'reorderlevel',
  ]);

  if (skuIdx === -1 || nameIdx === -1) {
    return {
      fatalError:
        'Missing required CSV columns. Header must include at least "SKU" and "Item Name" (plus Selling Price, Purchase Price, Stock, Category).',
      rows: [],
    };
  }

  if (sellingIdx === -1) {
    return {
      fatalError: 'Missing required CSV column "Selling Price" (or "Price" / "Rate").',
      rows: [],
    };
  }

  const existingBySku = new Map<string, Product>();
  for (const p of existingProducts) {
    existingBySku.set(p.sku.trim().toUpperCase(), p);
  }

  const seenSkusInCsv = new Set<string>();
  const previewRows: CsvProductPreviewRow[] = [];

  for (let r = 1; r < rawRows.length; r++) {
    const cells = rawRows[r];
    const rowNumber = r + 1;

    const rawSku = (cells[skuIdx] ?? '').trim().toUpperCase().slice(0, 60);
    const rawName = (cells[nameIdx] ?? '').trim().slice(0, 140);
    const existing = rawSku ? existingBySku.get(rawSku) : undefined;

    const rawCategory = categoryIdx !== -1 ? (cells[categoryIdx] ?? '').trim().slice(0, 80) : '';
    const category = rawCategory || existing?.category || 'General';

    const purchaseParsed = purchaseIdx !== -1 ? parseNumberCell(cells[purchaseIdx] ?? '') : null;
    const sellingParsed = parseNumberCell(cells[sellingIdx] ?? '');
    const stockParsed = stockIdx !== -1 ? parseNumberCell(cells[stockIdx] ?? '') : null;
    const thresholdParsed =
      thresholdIdx !== -1 ? parseNumberCell(cells[thresholdIdx] ?? '') : null;

    const purchasePrice =
      purchaseParsed !== null ? purchaseParsed : existing ? existing.purchasePrice : 0;
    const sellingPrice = sellingParsed !== null ? sellingParsed : existing ? existing.sellingPrice : NaN;
    const stock = stockParsed !== null ? Math.round(stockParsed) : existing ? existing.stock : 0;
    const lowStockThreshold =
      thresholdParsed !== null
        ? Math.max(0, Math.round(thresholdParsed))
        : existing
        ? existing.lowStockThreshold
        : Math.max(0, defaultThreshold);

    const parsedData: ParsedCsvProductInput = {
      rowNumber,
      sku: rawSku,
      name: rawName || existing?.name || '',
      category,
      purchasePrice: Math.round(purchasePrice * 100) / 100,
      sellingPrice: Number.isNaN(sellingPrice) ? 0 : Math.round(sellingPrice * 100) / 100,
      stock,
      lowStockThreshold,
    };

    if (!rawSku) {
      previewRows.push({
        rowNumber,
        status: 'error',
        error: 'SKU is required.',
        data: parsedData,
      });
      continue;
    }

    if (seenSkusInCsv.has(rawSku)) {
      previewRows.push({
        rowNumber,
        status: 'error',
        error: `Duplicate SKU "${rawSku}" in this CSV file.`,
        data: parsedData,
      });
      continue;
    }
    seenSkusInCsv.add(rawSku);

    if (!parsedData.name) {
      previewRows.push({
        rowNumber,
        status: 'error',
        error: 'Item Name is required for new products.',
        data: parsedData,
      });
      continue;
    }

    if (Number.isNaN(sellingPrice) || sellingPrice < 0 || purchasePrice < 0) {
      previewRows.push({
        rowNumber,
        status: 'error',
        error: 'Purchase and Selling prices must be valid non-negative numbers.',
        data: parsedData,
      });
      continue;
    }

    if (stockParsed !== null && (!Number.isInteger(stockParsed) || stockParsed < 0)) {
      previewRows.push({
        rowNumber,
        status: 'error',
        error: 'Stock must be a whole number (0 or greater).',
        data: parsedData,
      });
      continue;
    }

    previewRows.push({
      rowNumber,
      status: existing ? 'update' : 'new',
      existingProduct: existing,
      data: parsedData,
    });
  }

  return { rows: previewRows };
}

function escapeCsvCell(val: string | number): string {
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildSampleProductsCsv(): string {
  const header = [
    'SKU',
    'Item Name',
    'Category',
    'Purchase Price',
    'Selling Price',
    'Stock',
    'Low Stock Threshold',
  ];
  const sampleRows = [
    ['GRC-201', 'Tata Sampann Toor Dal (1 kg)', 'Groceries', 135, 165, 40, 10],
    ['BEV-202', 'Red Label Natural Care Tea (500 g)', 'Beverages', 240, 285, 25, 8],
  ];
  return [header, ...sampleRows].map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}

export function buildProductsExportCsv(products: Product[]): string {
  const header = [
    'SKU',
    'Item Name',
    'Category',
    'Purchase Price',
    'Selling Price',
    'Stock',
    'Low Stock Threshold',
  ];
  const rows = products.map((p) => [
    p.sku,
    p.name,
    p.category,
    p.purchasePrice,
    p.sellingPrice,
    p.stock,
    p.lowStockThreshold,
  ]);
  return [header, ...rows].map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}
