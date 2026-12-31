import JsBarcode from 'jsbarcode';
import { Product } from '../types';
import { isCode128Encodable, normalizeBarcode } from './barcode';
import { base64ToUint8Array, buildPdfFromJpegPages } from './poTemplate';

export interface BarcodePdfOptions {
  title?: string;
  subtitle?: string;
  columns?: 2 | 3;
}

export interface BarcodePdfResult {
  success: boolean;
  filename: string;
  pageCount: number;
  exportedCount: number;
  skippedCount: number;
}

const wrapTextLines = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] => {
  const clean = (text || '').trim();
  if (!clean) return [];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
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
  return lines;
};

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
};

/**
 * Generates and downloads a crisp multi-page A4 PDF sheet containing real Code 128 barcodes
 * for every product so staff can scan from screen or printed paper with phone cameras or USB guns.
 */
export const exportBarcodesPdf = async (
  products: Product[],
  options: BarcodePdfOptions = {}
): Promise<BarcodePdfResult> => {
  if (!products || products.length === 0) {
    return { success: false, filename: '', pageCount: 0, exportedCount: 0, skippedCount: 0 };
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {}
  }

  const columns: 2 | 3 = options.columns === 2 ? 2 : 3;
  const rowsPerPage = columns === 2 ? 5 : 6;
  const perPage = columns * rowsPerPage;

  // High-DPI 200 DPI A4 dimensions so black/white Code128 bars remain razor sharp
  const W = 1654;
  const H = 2339;
  const MARGIN_X = 64;
  const TOP_Y = 56;
  const FOOTER_H = 58;
  const GAP_X = columns === 2 ? 28 : 22;
  const GAP_Y = columns === 2 ? 24 : 20;

  const FONT_MAIN = "'Kantumruy Pro', 'Inter', system-ui, -apple-system, sans-serif";
  const FONT_MONO = "'Consolas', 'Courier New', monospace";

  const titleText = options.title || 'សន្លឹក Barcode ទំនិញសម្រាប់ស្កេន (Code 128 Scan Sheet)';
  const totalPages = Math.ceil(products.length / perPage);

  const reusableBarcodeCanvas = document.createElement('canvas');
  const jpegPages: Array<{ jpegBytes: Uint8Array; width: number; height: number }> = [];
  let skippedCount = 0;

  const dateStr = (() => {
    try {
      return new Date().toLocaleDateString('en-GB');
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  })();

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = W;
    pageCanvas.height = H;
    const ctx = pageCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Page header
    let gridStartY = TOP_Y;
    if (pageIdx === 0) {
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 28px ${FONT_MAIN}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(titleText, MARGIN_X, TOP_Y);

      ctx.font = `500 17px ${FONT_MAIN}`;
      ctx.fillStyle = '#475569';
      const subText =
        options.subtitle ||
        `សរុប ${products.length} មុខទំនិញ  •  ប្រើកាមេរ៉ាទូរស័ព្ទ ឬកាំភ្លើង Scan មកបាញ់លើ Barcode ណាមួយ`;
      ctx.fillText(subText, MARGIN_X, TOP_Y + 38);

      ctx.textAlign = 'right';
      ctx.font = `600 16px ${FONT_MONO}`;
      ctx.fillStyle = '#334155';
      ctx.fillText(`Date: ${dateStr}`, W - MARGIN_X, TOP_Y + 8);

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, TOP_Y + 74);
      ctx.lineTo(W - MARGIN_X, TOP_Y + 74);
      ctx.stroke();

      gridStartY = TOP_Y + 92;
    } else {
      ctx.fillStyle = '#334155';
      ctx.font = `600 18px ${FONT_MAIN}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${titleText} (ទំព័រ ${pageIdx + 1}/${totalPages})`, MARGIN_X, TOP_Y);
      gridStartY = TOP_Y + 36;
    }

    const availW = W - MARGIN_X * 2;
    const availH = H - gridStartY - FOOTER_H;
    const cardW = Math.floor((availW - GAP_X * (columns - 1)) / columns);
    const cardH = Math.floor((availH - GAP_Y * (rowsPerPage - 1)) / rowsPerPage);

    const sliceStart = pageIdx * perPage;
    const pageItems = products.slice(sliceStart, sliceStart + perPage);

    pageItems.forEach((prod, localIdx) => {
      const globalIdx = sliceStart + localIdx + 1;
      const col = localIdx % columns;
      const row = Math.floor(localIdx / columns);
      const x = MARGIN_X + col * (cardW + GAP_X);
      const y = gridStartY + row * (cardH + GAP_Y);

      // Card container
      drawRoundedRect(ctx, x, y, cardW, cardH, 16);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      const pad = 16;
      const innerX = x + pad;
      const innerW = cardW - pad * 2;
      let curY = y + 14;

      // Top badge row: #index + Item Code (when distinct) + unit
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.font = `700 15px ${FONT_MONO}`;
      ctx.fillStyle = '#64748b';
      const idxLabel = `#${globalIdx}`;
      ctx.fillText(idxLabel, innerX, curY);

      if (prod.itemCode) {
        const idxWidth = ctx.measureText(idxLabel).width + 10;
        const itemLabel = `Item: ${prod.itemCode}`;
        ctx.font = `700 14px ${FONT_MONO}`;
        const pillW = Math.min(innerW - idxWidth - 70, ctx.measureText(itemLabel).width + 14);
        drawRoundedRect(ctx, innerX + idxWidth, curY - 2, pillW, 22, 6);
        ctx.fillStyle = '#e0e7ff';
        ctx.fill();
        ctx.fillStyle = '#3730a3';
        ctx.fillText(itemLabel, innerX + idxWidth + 7, curY + 1, pillW - 14);
      }

      if (prod.unit) {
        ctx.textAlign = 'right';
        ctx.font = `600 14px ${FONT_MAIN}`;
        ctx.fillStyle = '#475569';
        ctx.fillText(prod.unit.slice(0, 14), x + cardW - pad, curY);
      }

      curY += 26;

      // English Name (up to 2 lines)
      ctx.textAlign = 'left';
      ctx.font = `700 ${columns === 2 ? 20 : 17}px ${FONT_MAIN}`;
      ctx.fillStyle = '#0f172a';
      const lineStep = columns === 2 ? 24 : 21;
      const nameLines = wrapTextLines(ctx, prod.name || 'Unnamed Product', innerW).slice(0, 2);
      nameLines.forEach((line, i) => {
        ctx.fillText(line, innerX, curY + i * lineStep);
      });
      curY += Math.max(1, nameLines.length) * lineStep + 2;

      // Khmer Name (1 concise line)
      if (prod.khmerName) {
        ctx.font = `500 ${columns === 2 ? 17 : 15}px ${FONT_MAIN}`;
        ctx.fillStyle = '#475569';
        const khLine = wrapTextLines(ctx, prod.khmerName, innerW)[0] || '';
        ctx.fillText(khLine, innerX, curY);
        curY += columns === 2 ? 24 : 20;
      }

      // Reserve bottom metadata row height
      const bottomMetaH = 22;
      const boxTop = curY + 4;
      const boxH = Math.max(115, y + cardH - pad - bottomMetaH - boxTop);

      // White crisp barcode box
      drawRoundedRect(ctx, innerX, boxTop, innerW, boxH, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const safeBarcode = normalizeBarcode(prod.barcode);
      const encodable = isCode128Encodable(safeBarcode);

      if (encodable) {
        try {
          const barModuleW =
            columns === 2
              ? safeBarcode.length > 16
                ? 2.4
                : 3.2
              : safeBarcode.length > 16
              ? 2.0
              : 2.6;

          JsBarcode(reusableBarcodeCanvas, safeBarcode, {
            format: 'CODE128',
            width: barModuleW,
            height: Math.max(58, Math.min(115, boxH - 54)),
            displayValue: true,
            font: 'monospace',
            fontOptions: 'bold',
            fontSize: columns === 2 ? 22 : 19,
            textMargin: 5,
            background: '#ffffff',
            lineColor: '#000000',
            margin: 14,
          });

          const srcW = reusableBarcodeCanvas.width;
          const srcH = reusableBarcodeCanvas.height;
          const maxDrawW = innerW - 16;
          const maxDrawH = boxH - 12;
          const scale = Math.min(1, maxDrawW / srcW, maxDrawH / srcH);
          const drawW = Math.floor(srcW * scale);
          const drawH = Math.floor(srcH * scale);
          const drawX = Math.floor(innerX + (innerW - drawW) / 2);
          const drawY = Math.floor(boxTop + (boxH - drawH) / 2);

          // Disable smoothing when downscaling/placing pure black/white barcode stripes
          const prevSmoothing = ctx.imageSmoothingEnabled;
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(reusableBarcodeCanvas, drawX, drawY, drawW, drawH);
          ctx.imageSmoothingEnabled = prevSmoothing;
        } catch {
          skippedCount++;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `700 15px ${FONT_MONO}`;
          ctx.fillStyle = '#dc2626';
          ctx.fillText(safeBarcode || 'N/A', innerX + innerW / 2, boxTop + boxH / 2);
        }
      } else {
        skippedCount++;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 15px ${FONT_MONO}`;
        ctx.fillStyle = '#dc2626';
        ctx.fillText(safeBarcode || 'N/A', innerX + innerW / 2, boxTop + boxH / 2 - 10);
        ctx.font = `400 12px ${FONT_MAIN}`;
        ctx.fillStyle = '#64748b';
        ctx.fillText('Code128 មិនគាំទ្រតួអក្សរពិសេស', innerX + innerW / 2, boxTop + boxH / 2 + 14);
      }

      // Bottom card info: Supplier & Category
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = `500 12px ${FONT_MAIN}`;
      ctx.fillStyle = '#64748b';
      const footerTxt = `${prod.supplierName || 'General'}  •  ${prod.category || ''}`;
      ctx.fillText(footerTxt, innerX, y + cardH - 10, innerW);
    });

    // Page Footer
    ctx.font = `400 14px ${FONT_MAIN}`;
    ctx.fillStyle = '#64748b';
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText('Mart Scan & Order System • Code 128 Barcode Scan Sheet', MARGIN_X, H - 22);
    ctx.textAlign = 'right';
    ctx.fillText(`ទំព័រ ${pageIdx + 1} / ${totalPages}`, W - MARGIN_X, H - 22);

    const dataUrl = pageCanvas.toDataURL('image/jpeg', 0.95);
    jpegPages.push({
      jpegBytes: base64ToUint8Array(dataUrl.split(',')[1]),
      width: pageCanvas.width,
      height: pageCanvas.height,
    });

    // Free canvas memory eagerly on mobile Safari/Chrome for large 100+ item exports
    pageCanvas.width = 0;
    pageCanvas.height = 0;
  }

  reusableBarcodeCanvas.width = 0;
  reusableBarcodeCanvas.height = 0;

  const pdfBytes = buildPdfFromJpegPages(jpegPages);
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const fileDate = new Date().toISOString().split('T')[0];
  const filename = `Barcodes_Scan_Sheet_${fileDate}.pdf`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return {
    success: true,
    filename,
    pageCount: totalPages,
    exportedCount: products.length - skippedCount,
    skippedCount,
  };
};
