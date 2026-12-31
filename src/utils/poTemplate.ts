import { RestockItem } from '../types';

export interface POTemplateOptions {
  poNumber?: string;
  martName?: string;
  martAddress?: string;
  martPhone?: string;
  supplierFilter?: string;
  taxText?: string;
  negativeQty?: boolean;
  showProductName?: boolean;
  highlightTemplateCells?: boolean;
}

export interface POTemplateLine {
  vendorDisplay: string;
  vendorName: string;
  productCode: string;
  itemCode?: string;
  barcode: string;
  productName: string;
  khmerName?: string;
  unit: string;
  quantity: number;
  taxes: string;
  isFirstInVendorGroup: boolean;
}

export const DEFAULT_PO_TAX_TEXT = 'Purchase VAT 10% (Excluded in price)';

const extractVendorName = (supplierName?: string): string => {
  const raw = (supplierName || '').trim();
  if (!raw) return 'ទូទៅ (General Supplier)';
  const match = raw.match(/^(.*?)\s*\[(.*?)\]$/);
  if (match && match[1].trim()) {
    return match[1].trim();
  }
  return raw;
};

/**
 * Filter, sort by vendor, and group order lines matching the exact Odoo PO template:
 * - Column A (Vendor) shows the vendor name on the FIRST line of each vendor group, then blank below
 * - Column B (Order Lines/Product/Name) holds the item barcode / reference code
 * - Column C (Order Lines/Quantity) holds the quantity
 * - Column D (Order Lines/Taxes) holds the tax description
 */
export const buildPOTemplateLines = (
  items: RestockItem[],
  options: POTemplateOptions = {}
): POTemplateLine[] => {
  const {
    supplierFilter = 'all',
    taxText = DEFAULT_PO_TAX_TEXT,
    negativeQty = false,
  } = options;

  const filteredBySupplier =
    supplierFilter && supplierFilter !== 'all'
      ? items.filter(
          (i) =>
            (i.product?.supplierName || 'ទូទៅ (General Supplier)').trim() ===
            supplierFilter.trim()
        )
      : items;

  const orderable = filteredBySupplier.filter((i) => (i.orderQuantity || 0) > 0);
  const sourceItems = orderable.length > 0 ? orderable : filteredBySupplier;

  if (sourceItems.length === 0) return [];

  // Sort contiguously by vendor name while preserving relative item order within each vendor
  const withVendor = sourceItems.map((item, index) => ({
    item,
    index,
    vendorName: extractVendorName(item.product?.supplierName),
  }));

  withVendor.sort((a, b) => {
    const cmp = a.vendorName.localeCompare(b.vendorName);
    return cmp !== 0 ? cmp : a.index - b.index;
  });

  let lastVendor: string | null = null;
  const cleanTax = taxText.trim();

  return withVendor.map(({ item, vendorName }) => {
    const isFirstInVendorGroup = lastVendor !== vendorName;
    lastVendor = vendorName;
    const rawQty = Math.max(0, Number(item.orderQuantity || 0));
    const quantity = negativeQty && rawQty > 0 ? -rawQty : rawQty;
    const cleanItemCode = String(item.product?.itemCode || '').trim() || undefined;
    const cleanBarcode = String(item.product?.barcode || '').trim();

    return {
      vendorDisplay: isFirstInVendorGroup ? vendorName : '',
      vendorName,
      productCode: cleanItemCode || cleanBarcode,
      itemCode: cleanItemCode,
      barcode: cleanBarcode,
      productName: String(item.product?.name || '').trim(),
      khmerName: item.product?.khmerName || undefined,
      unit: item.product?.unit || 'Units',
      quantity,
      taxes: cleanTax,
      isFirstInVendorGroup,
    };
  });
};

export const base64ToUint8Array = (base64: string): Uint8Array => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

/**
 * Pure TypeScript PDF 1.4 binary packager for A4 JPEG pages (595.28 x 841.89 pt).
 * Supports multi-page output, exact byte-offset xref table, and zero external dependencies.
 */
export const buildPdfFromJpegPages = (
  pages: Array<{ jpegBytes: Uint8Array; width: number; height: number }>
): Uint8Array => {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let currentOffset = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    currentOffset += bytes.length;
  };

  const pushStr = (str: string) => {
    pushBytes(encoder.encode(str));
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const offsets: number[] = [0]; // object 0 unused
  const catalogObjNum = 1;
  const pagesObjNum = 2;

  const pageObjNums: number[] = [];
  let nextObjNum = 3;

  const pageRecords = pages.map((page) => {
    const pageObj = nextObjNum++;
    const contentObj = nextObjNum++;
    const imageObj = nextObjNum++;
    pageObjNums.push(pageObj);
    return { page, pageObj, contentObj, imageObj };
  });

  // Object 1: Catalog
  offsets[catalogObjNum] = currentOffset;
  pushStr(`${catalogObjNum} 0 obj\n<< /Type /Catalog /Pages ${pagesObjNum} 0 R >>\nendobj\n`);

  // Object 2: Pages
  offsets[pagesObjNum] = currentOffset;
  const kidsRef = pageObjNums.map((n) => `${n} 0 R`).join(' ');
  pushStr(
    `${pagesObjNum} 0 obj\n<< /Type /Pages /Kids [ ${kidsRef} ] /Count ${pages.length} >>\nendobj\n`
  );

  // A4 dimensions in PDF points
  const a4W = '595.28';
  const a4H = '841.89';

  for (const rec of pageRecords) {
    const streamCmd = `q ${a4W} 0 0 ${a4H} 0 0 cm /Im0 Do Q`;

    offsets[rec.pageObj] = currentOffset;
    pushStr(
      `${rec.pageObj} 0 obj\n` +
        `<< /Type /Page /Parent ${pagesObjNum} 0 R /MediaBox [0 0 ${a4W} ${a4H}] ` +
        `/Resources << /XObject << /Im0 ${rec.imageObj} 0 R >> >> /Contents ${rec.contentObj} 0 R >>\n` +
        `endobj\n`
    );

    offsets[rec.contentObj] = currentOffset;
    pushStr(
      `${rec.contentObj} 0 obj\n<< /Length ${streamCmd.length} >>\nstream\n${streamCmd}\nendstream\nendobj\n`
    );

    offsets[rec.imageObj] = currentOffset;
    pushStr(
      `${rec.imageObj} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${rec.page.width} /Height ${rec.page.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${rec.page.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(rec.page.jpegBytes);
    pushStr('\nendstream\nendobj\n');
  }

  const xrefOffset = currentOffset;
  const totalObjects = nextObjNum;
  pushStr(`xref\n0 ${totalObjects}\n`);
  pushStr('0000000000 65535 f \r\n');
  for (let i = 1; i < totalObjects; i++) {
    const off = String(offsets[i]).padStart(10, '0');
    pushStr(`${off} 00000 n \r\n`);
  }

  pushStr(
    `trailer\n<< /Size ${totalObjects} /Root ${catalogObjNum} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    merged.set(c, pos);
    pos += c.length;
  }
  return merged;
};

const wrapCanvasText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] => {
  const clean = (text || '').trim();
  if (!clean) return [''];

  const paragraphs = clean.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/);
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // Handle single very long token (e.g. unbroken SKU or Khmer phrase)
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
};

/**
 * Generates and downloads a multi-page A4 PDF Purchase Order directly in the browser
 * matching the Vendor | Order Lines/Product/Name | Order Lines/Quantity | Order Lines/Taxes template.
 */
export const exportPOTemplatePdf = async (
  items: RestockItem[],
  options: POTemplateOptions = {}
): Promise<{ success: boolean; filename: string; pageCount: number }> => {
  const lines = buildPOTemplateLines(items, options);
  if (lines.length === 0) {
    return { success: false, filename: '', pageCount: 0 };
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {}
  }

  const W = 1240; // ~150 DPI A4 width
  const H = 1754; // ~150 DPI A4 height
  const MARGIN_X = 64;
  const CONTENT_W = W - MARGIN_X * 2; // 1112
  const BOTTOM_SAFE_Y = H - 88;
  const HEADER_BAR_H = 44;

  // 4-column exact template proportions summing to CONTENT_W (1112)
  const colWidths = [320, 292, 165, 335];
  const colX = [
    MARGIN_X,
    MARGIN_X + colWidths[0],
    MARGIN_X + colWidths[0] + colWidths[1],
    MARGIN_X + colWidths[0] + colWidths[1] + colWidths[2],
  ];

  const {
    poNumber = `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
    martName = 'MART KHMER EXPRESS',
    martAddress = '',
    martPhone = '',
    supplierFilter = 'all',
    showProductName = false,
    highlightTemplateCells = true,
  } = options;

  const FONT_MAIN = "'Kantumruy Pro', 'Inter', system-ui, -apple-system, sans-serif";
  const FONT_MONO = "'Consolas', 'Courier New', monospace";

  const canvases: HTMLCanvasElement[] = [];

  const createPageCanvas = (): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    return { canvas, ctx };
  };

  const drawTableHeaders = (ctx: CanvasRenderingContext2D, y: number): number => {
    const headers = [
      'Vendor',
      'Order Lines/Product/Name',
      'Order Lines/Quantity',
      'Order Lines/Taxes',
    ];
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(MARGIN_X, y, CONTENT_W, HEADER_BAR_H);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(MARGIN_X, y, CONTENT_W, HEADER_BAR_H);

    ctx.font = `700 17px ${FONT_MAIN}`;
    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'middle';

    headers.forEach((h, idx) => {
      if (idx > 0) {
        ctx.beginPath();
        ctx.moveTo(colX[idx], y);
        ctx.lineTo(colX[idx], y + HEADER_BAR_H);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.textAlign = idx === 2 ? 'center' : 'left';
      const tx = idx === 2 ? colX[idx] + colWidths[idx] / 2 : colX[idx] + 12;
      ctx.fillText(h, tx, y + HEADER_BAR_H / 2);
    });

    return y + HEADER_BAR_H;
  };

  const drawDocumentBanner = (ctx: CanvasRenderingContext2D, isFirstPage: boolean): number => {
    let y = 58;
    if (isFirstPage) {
      // Top Store Header + PO Badge
      ctx.font = `700 28px ${FONT_MAIN}`;
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(martName || 'MART KHMER EXPRESS', MARGIN_X, y);

      // PO Pill on top right
      const badgeW = 240;
      const badgeH = 38;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(W - MARGIN_X - badgeW, y, badgeW, badgeH);
      ctx.font = `700 16px ${FONT_MAIN}`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('PURCHASE ORDER', W - MARGIN_X - badgeW / 2, y + badgeH / 2);

      y += 38;
      ctx.font = `400 15px ${FONT_MAIN}`;
      ctx.fillStyle = '#475569';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      if (martAddress) {
        ctx.fillText(`អាសយដ្ឋាន: ${martAddress}`, MARGIN_X, y);
        y += 22;
      }
      if (martPhone) {
        ctx.fillText(`ទូរស័ព្ទ: ${martPhone}`, MARGIN_X, y);
        y += 22;
      }

      // PO number & date on right
      ctx.textAlign = 'right';
      ctx.font = `700 16px ${FONT_MONO}`;
      ctx.fillStyle = '#1e293b';
      ctx.fillText(poNumber, W - MARGIN_X, 102);

      let dateStr = '';
      try {
        dateStr = new Date().toLocaleDateString('en-GB');
      } catch {
        dateStr = new Date().toISOString().slice(0, 10);
      }
      ctx.font = `400 15px ${FONT_MAIN}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText(`Date: ${dateStr}`, W - MARGIN_X, 126);

      y = Math.max(y + 10, 158);

      // Divider rule
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, y);
      ctx.lineTo(W - MARGIN_X, y);
      ctx.stroke();

      y += 16;

      // Summary Info Strip
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(MARGIN_X, y, CONTENT_W, 56);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(MARGIN_X, y, CONTENT_W, 56);

      const vendorLabel =
        supplierFilter && supplierFilter !== 'all'
          ? supplierFilter
          : `${new Set(lines.map((l) => l.vendorName)).size} Vendors (${lines.length} Lines)`;
      const totalQtySum = lines.reduce((sum, l) => sum + l.quantity, 0);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 14px ${FONT_MAIN}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText('VENDOR / SUPPLIER:', MARGIN_X + 16, y + 18);
      ctx.font = `700 17px ${FONT_MAIN}`;
      ctx.fillStyle = '#0f172a';
      ctx.fillText(vendorLabel.slice(0, 56), MARGIN_X + 16, y + 40);

      ctx.textAlign = 'right';
      ctx.font = `600 14px ${FONT_MAIN}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText('TOTAL ITEMS / QTY:', W - MARGIN_X - 16, y + 18);
      ctx.font = `700 17px ${FONT_MAIN}`;
      ctx.fillStyle = '#1d4ed8';
      ctx.fillText(`${lines.length} មុខ  |  ${totalQtySum} ឯកតា`, W - MARGIN_X - 16, y + 40);

      y += 72;
    } else {
      ctx.font = `700 16px ${FONT_MAIN}`;
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${martName} — Purchase Order (${poNumber})`, MARGIN_X, y);
      y += 32;
    }

    return drawTableHeaders(ctx, y);
  };

  let { canvas: curCanvas, ctx: curCtx } = createPageCanvas();
  canvases.push(curCanvas);
  let curY = drawDocumentBanner(curCtx, true);

  for (const row of lines) {
    curCtx.font = `600 16px ${FONT_MAIN}`;
    const vendorLines = row.vendorDisplay
      ? wrapCanvasText(curCtx, row.vendorDisplay, colWidths[0] - 24)
      : [''];

    curCtx.font = `700 16px ${FONT_MONO}`;
    const codeLines = wrapCanvasText(curCtx, row.productCode, colWidths[1] - 24);

    let nameSubLines: string[] = [];
    if (showProductName && row.productName) {
      curCtx.font = `400 13px ${FONT_MAIN}`;
      const label = row.khmerName
        ? `${row.productName} (${row.khmerName})`
        : row.productName;
      nameSubLines = wrapCanvasText(curCtx, label, colWidths[1] - 24).slice(0, 2);
    }

    curCtx.font = `500 15px ${FONT_MAIN}`;
    const taxLines = wrapCanvasText(curCtx, row.taxes, colWidths[3] - 24);

    const codeHeight = codeLines.length * 22 + (nameSubLines.length > 0 ? nameSubLines.length * 18 + 4 : 0);
    const maxTextH = Math.max(
      vendorLines.length * 22,
      codeHeight,
      24,
      taxLines.length * 21
    );
    const rowH = Math.max(42, maxTextH + 20);

    if (curY + rowH > BOTTOM_SAFE_Y) {
      const next = createPageCanvas();
      curCanvas = next.canvas;
      curCtx = next.ctx;
      canvases.push(curCanvas);
      curY = drawDocumentBanner(curCtx, false);
    }

    // Highlight fills matching attached Excel template (#FEF2CB on first vendor row, #FFFF00 on Qty & Taxes)
    if (highlightTemplateCells) {
      if (row.isFirstInVendorGroup && row.vendorDisplay) {
        curCtx.fillStyle = '#FEF2CB';
        curCtx.fillRect(colX[0], curY, colWidths[0], rowH);
      }
      curCtx.fillStyle = '#FFFF00';
      curCtx.fillRect(colX[2], curY, colWidths[2], rowH);
      curCtx.fillRect(colX[3], curY, colWidths[3], rowH);
    }

    // Row outer border & column dividers
    curCtx.strokeStyle = '#cbd5e1';
    curCtx.lineWidth = 1;
    curCtx.strokeRect(MARGIN_X, curY, CONTENT_W, rowH);
    for (let c = 1; c < 4; c++) {
      curCtx.beginPath();
      curCtx.moveTo(colX[c], curY);
      curCtx.lineTo(colX[c], curY + rowH);
      curCtx.stroke();
    }

    // Emphasize horizontal divider at start of a new Vendor group
    if (row.isFirstInVendorGroup) {
      curCtx.strokeStyle = '#94a3b8';
      curCtx.lineWidth = 1.4;
      curCtx.beginPath();
      curCtx.moveTo(MARGIN_X, curY);
      curCtx.lineTo(W - MARGIN_X, curY);
      curCtx.stroke();
    }

    curCtx.textBaseline = 'top';

    // Col A: Vendor
    if (row.vendorDisplay) {
      curCtx.font = `700 16px ${FONT_MAIN}`;
      curCtx.fillStyle = '#0f172a';
      curCtx.textAlign = 'left';
      const vy = curY + Math.max(10, (rowH - vendorLines.length * 22) / 2);
      vendorLines.forEach((vl, i) => {
        curCtx.fillText(vl, colX[0] + 12, vy + i * 22);
      });
    }

    // Col B: Order Lines/Product/Name
    curCtx.textAlign = 'left';
    const bStartY = curY + Math.max(10, (rowH - codeHeight) / 2);
    curCtx.font = `700 16px ${FONT_MONO}`;
    curCtx.fillStyle = '#0f172a';
    codeLines.forEach((cl, i) => {
      curCtx.fillText(cl, colX[1] + 12, bStartY + i * 22);
    });
    if (nameSubLines.length > 0) {
      curCtx.font = `400 13px ${FONT_MAIN}`;
      curCtx.fillStyle = '#475569';
      const subY = bStartY + codeLines.length * 22 + 3;
      nameSubLines.forEach((nl, i) => {
        curCtx.fillText(nl, colX[1] + 12, subY + i * 18);
      });
    }

    // Col C: Order Lines/Quantity
    curCtx.font = `700 17px ${FONT_MAIN}`;
    curCtx.fillStyle = row.quantity < 0 ? '#b91c1c' : '#0f172a';
    curCtx.textAlign = 'center';
    curCtx.textBaseline = 'middle';
    curCtx.fillText(String(row.quantity), colX[2] + colWidths[2] / 2, curY + rowH / 2);

    // Col D: Order Lines/Taxes
    curCtx.font = `500 15px ${FONT_MAIN}`;
    curCtx.fillStyle = '#0f172a';
    curCtx.textAlign = 'left';
    curCtx.textBaseline = 'top';
    const ty = curY + Math.max(10, (rowH - taxLines.length * 21) / 2);
    taxLines.forEach((tl, i) => {
      curCtx.fillText(tl, colX[3] + 12, ty + i * 21);
    });

    curY += rowH;
  }

  // Grand total footer bar
  const totalQty = lines.reduce((sum, l) => sum + l.quantity, 0);
  if (curY + 48 > BOTTOM_SAFE_Y) {
    const next = createPageCanvas();
    curCanvas = next.canvas;
    curCtx = next.ctx;
    canvases.push(curCanvas);
    curY = 72;
  }

  curCtx.fillStyle = '#f1f5f9';
  curCtx.fillRect(MARGIN_X, curY, CONTENT_W, 44);
  curCtx.strokeStyle = '#0f172a';
  curCtx.lineWidth = 1.6;
  curCtx.strokeRect(MARGIN_X, curY, CONTENT_W, 44);

  curCtx.font = `700 16px ${FONT_MAIN}`;
  curCtx.fillStyle = '#0f172a';
  curCtx.textAlign = 'right';
  curCtx.textBaseline = 'middle';
  curCtx.fillText(`សរុបរួម (${lines.length} មុខទំនិញ):`, colX[2] - 14, curY + 22);

  curCtx.fillStyle = '#1d4ed8';
  curCtx.textAlign = 'center';
  curCtx.fillText(String(totalQty), colX[2] + colWidths[2] / 2, curY + 22);

  curY += 68;

  // Signature block on final page
  if (curY + 120 > BOTTOM_SAFE_Y) {
    const next = createPageCanvas();
    curCanvas = next.canvas;
    curCtx = next.ctx;
    canvases.push(curCanvas);
    curY = 96;
  }

  const sigLabels = [
    'អ្នករៀបចំបញ្ជី (Prepared By)',
    'អ្នកត្រួតពិនិត្យ (Manager)',
    'អ្នកផ្គត់ផ្គង់ទទួល (Supplier)',
  ];
  const sigW = (CONTENT_W - 80) / 3;
  sigLabels.forEach((label, idx) => {
    const sx = MARGIN_X + idx * (sigW + 40);
    curCtx.strokeStyle = '#94a3b8';
    curCtx.lineWidth = 1.2;
    curCtx.beginPath();
    curCtx.moveTo(sx, curY + 54);
    curCtx.lineTo(sx + sigW, curY + 54);
    curCtx.stroke();

    curCtx.font = `600 15px ${FONT_MAIN}`;
    curCtx.fillStyle = '#1e293b';
    curCtx.textAlign = 'center';
    curCtx.textBaseline = 'top';
    curCtx.fillText(label, sx + sigW / 2, curY + 64);

    curCtx.font = `400 13px ${FONT_MAIN}`;
    curCtx.fillStyle = '#64748b';
    curCtx.fillText('ហត្ថលេខា និងកាលបរិច្ឆេទ', sx + sigW / 2, curY + 86);
  });

  // Stamp footer + page numbers onto every page, then encode as JPEG
  const totalPages = canvases.length;
  const jpegPages = canvases.map((cv, idx) => {
    const ctx = cv.getContext('2d')!;
    ctx.font = `400 13px ${FONT_MAIN}`;
    ctx.fillStyle = '#94a3b8';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText(`Mart Scan & Order System • ${poNumber}`, MARGIN_X, H - 36);
    ctx.textAlign = 'right';
    ctx.fillText(`ទំព័រ ${idx + 1} / ${totalPages}`, W - MARGIN_X, H - 36);

    const dataUrl = cv.toDataURL('image/jpeg', 0.94);
    const jpegBytes = base64ToUint8Array(dataUrl.split(',')[1]);
    return { jpegBytes, width: cv.width, height: cv.height };
  });

  const pdfBytes = buildPdfFromJpegPages(jpegPages);
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });

  const dateStr = new Date().toISOString().split('T')[0];
  const vendorPart =
    supplierFilter && supplierFilter !== 'all'
      ? `_${supplierFilter.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 24)}`
      : '';
  const filename = `PO_Template${vendorPart}_${dateStr}.pdf`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return { success: true, filename, pageCount: totalPages };
};
