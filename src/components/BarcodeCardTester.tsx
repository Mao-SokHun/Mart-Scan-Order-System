import React, { useState, useMemo, useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';
import { Product } from '../types';
import { normalizeBarcode, isCode128Encodable } from '../utils/barcode';
import { exportBarcodesPdf } from '../utils/barcodePdf';
import { ScanBarcode, Zap, Search, X, Maximize2, Copy, Check, ChevronDown, Clock, ArrowDownAZ, FileDown, RefreshCw } from 'lucide-react';

interface BarcodeCardTesterProps {
  products: Product[];
  onSimulateScan: (barcode: string) => void;
  onClose?: () => void;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

/**
 * Real ISO-15417 Code 128 SVG Barcode Renderer using JsBarcode.
 * Generates genuine, scanner-readable barcodes (phone cameras + USB/Bluetooth laser guns)
 * with crisp bar edges, exact start/stop symbols, modulo-103 checksum, and full quiet zones.
 */
const BarcodeSvg: React.FC<{
  code: string;
  height?: number;
  barWidth?: number;
  fontSize?: number;
  margin?: number;
  maxHeight?: number;
}> = ({ code, height = 56, barWidth, fontSize = 12, margin = 16, maxHeight }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [encodeError, setEncodeError] = useState(false);

  const safeCode = normalizeBarcode(code);
  const effectiveBarWidth = barWidth ?? (safeCode.length > 15 ? 1.7 : 2.0);
  const isEncodable = isCode128Encodable(safeCode);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !safeCode || !isEncodable) {
      setEncodeError(true);
      return;
    }

    try {
      JsBarcode(svgEl, safeCode, {
        format: 'CODE128',
        width: effectiveBarWidth,
        height,
        displayValue: true,
        font: 'monospace',
        fontOptions: 'bold',
        fontSize,
        textMargin: 5,
        background: '#ffffff',
        lineColor: '#000000',
        margin,
      });

      // Keep proportional aspect ratio and crisp non-blurred black/white bar transitions
      svgEl.removeAttribute('width');
      svgEl.removeAttribute('height');
      svgEl.setAttribute('shape-rendering', 'crispEdges');
      svgEl.style.width = '100%';
      svgEl.style.height = 'auto';
      svgEl.style.maxHeight = maxHeight ? `${maxHeight}px` : `${height + fontSize + margin * 2 + 24}px`;
      svgEl.style.display = 'block';
      setEncodeError(false);
    } catch (err) {
      console.warn('JsBarcode encode error for:', safeCode, err);
      setEncodeError(true);
    }
  }, [safeCode, isEncodable, height, effectiveBarWidth, fontSize, margin, maxHeight]);

  return (
    <div className="flex flex-col items-center justify-center bg-white px-2.5 py-2 rounded-xl border border-slate-200 shadow-inner overflow-hidden">
      {encodeError ? (
        <div className="py-3 text-center">
          <span className="font-mono text-xs font-bold text-slate-800 block">{safeCode || 'N/A'}</span>
          {safeCode && !isEncodable && (
            <span className="text-[10px] text-rose-600 block mt-0.5">
              Barcode មានតួអក្សរពិសេស (Code128 មិនគាំទ្រ)
            </span>
          )}
        </div>
      ) : (
        <svg ref={svgRef} className="w-full h-auto select-none" />
      )}
    </div>
  );
};

export const BarcodeCardTester: React.FC<BarcodeCardTesterProps> = ({
  products,
  onSimulateScan,
  onClose,
  onShowToast,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortMode, setSortMode] = useState<'recent' | 'alpha'>('recent');
  const [zoomedProduct, setZoomedProduct] = useState<Product | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(12);
  const [copiedBarcode, setCopiedBarcode] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = normalizeBarcode(searchTerm).toLowerCase();
    const list = !q
      ? [...products]
      : products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.khmerName && p.khmerName.toLowerCase().includes(q)) ||
            (p.itemCode && normalizeBarcode(p.itemCode).toLowerCase().includes(q)) ||
            normalizeBarcode(p.barcode).toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q)
        );

    if (sortMode === 'recent') {
      list.sort((a, b) => {
        const ta = new Date(a.updatedAt || a.createdAt || 0).getTime() || 0;
        const tb = new Date(b.updatedAt || b.createdAt || 0).getTime() || 0;
        if (tb !== ta) return tb - ta;
        return (a.name || '').localeCompare(b.name || '');
      });
    } else {
      list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }

    return list;
  }, [products, searchTerm, sortMode]);

  const displayProducts = useMemo(() => {
    return filteredProducts.slice(0, visibleLimit);
  }, [filteredProducts, visibleLimit]);

  const handleCopyBarcode = (e: React.MouseEvent, code: string) => {
    e.stopPropagation();
    const clean = normalizeBarcode(code);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(clean);
      }
    } catch {}
    setCopiedBarcode(code);
    setTimeout(() => setCopiedBarcode(null), 1200);
  };

  const handleExportPdf = async () => {
    if (filteredProducts.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const res = await exportBarcodesPdf(filteredProducts, {
        subtitle: searchTerm
          ? `តម្រង "${searchTerm}" (${filteredProducts.length} មុខ)  •  ស្កេនតាមកាមេរ៉ា ឬកាំភ្លើង Scan`
          : undefined,
      });
      if (res.success && onShowToast) {
        onShowToast(
          `បានទាញយក PDF Barcode "${res.filename}" (${res.exportedCount} មុខ • ${res.pageCount} ទំព័រ) រួចរាល់!`,
          'success'
        );
      }
    } catch (err: any) {
      console.error('Export barcodes PDF error:', err);
      if (onShowToast) {
        onShowToast(`មិនអាចបង្កើត PDF Barcode បានទេ: ${err?.message || 'Error'}`, 'error');
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  useEffect(() => {
    setVisibleLimit(12);
  }, [searchTerm, sortMode]);

  useEffect(() => {
    if (!zoomedProduct) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomedProduct(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [zoomedProduct]);

  return (
    <div className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-3xl p-4 sm:p-6 shadow-xl border border-slate-800 mb-6 relative animate-in fade-in duration-150">
      {/* Header and Close */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-blue-500/20 text-blue-400 rounded-xl shrink-0">
            <ScanBarcode className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-sm sm:text-base flex flex-wrap items-center gap-2">
              <span>សន្លឹកតេស្ត Barcode លើអេក្រង់ (Real Code128 Barcode)</span>
              <span className="text-[10px] bg-emerald-500/30 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-400/30 font-semibold">
                ទំនិញពិត {products.length} មុខ
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              បង្កើតតាមលេខ Barcode របស់ទំនិញនីមួយៗ (រួមទាំងទំនិញទើប Import) — ចុចពង្រីកធំដើម្បីបាញ់កាមេរ៉ាកាន់តែងាយ
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-end lg:self-auto">
          {/* Sort toggle: recently imported/updated vs alphabetical */}
          <button
            type="button"
            onClick={() => setSortMode(prev => (prev === 'recent' ? 'alpha' : 'recent'))}
            className="px-2.5 py-1.5 bg-slate-800/90 hover:bg-slate-700 border border-slate-700 rounded-xl text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 transition"
            title="ប្តូរលំដាប់បង្ហាញទំនិញ"
          >
            {sortMode === 'recent' ? (
              <>
                <Clock className="w-3.5 h-3.5 text-emerald-400" />
                <span>ទើប Import / កែថ្មី</span>
              </>
            ) : (
              <>
                <ArrowDownAZ className="w-3.5 h-3.5 text-blue-400" />
                <span>តាមឈ្មោះ (A-Z)</span>
              </>
            )}
          </button>

          {/* Quick Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ស្វែងរកឈ្មោះ ឬ Barcode..."
              className="pl-8 pr-7 py-1.5 bg-slate-800/80 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-400 w-44 sm:w-52"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={filteredProducts.length === 0 || isExportingPdf}
            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-[11px] font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95"
            title="Export Barcode ទាំងអស់ជាឯកសារ PDF (A4) សម្រាប់ព្រីន ឬស្កេន"
          >
            {isExportingPdf ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            <span>{isExportingPdf ? 'កំពុងបង្កើត PDF...' : `Export Barcode PDF (${filteredProducts.length})`}</span>
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="បិទសន្លឹកតេស្ត"
              className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl border border-slate-700 transition"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Barcode cards grid: spacious 3-col desktop & smooth snap-scrolling mobile cards */}
      <div className="flex sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5 overflow-x-auto snap-x snap-mandatory pb-2 sm:pb-0">
        {displayProducts.length === 0 ? (
          <div className="col-span-full py-8 text-center text-xs text-slate-400 w-full">
            រកមិនឃើញទំនិញ «{searchTerm}» ទេ
          </div>
        ) : (
          displayProducts.map((prod) => (
            <div
              key={prod.id}
              className="w-[275px] sm:w-auto snap-start bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 rounded-2xl p-3 flex flex-col justify-between transition group shrink-0 sm:shrink"
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-1.5">
                  <span className="text-[10px] text-slate-400 truncate font-medium">
                    {prod.unit}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {(prod.currentStock ?? 0) <= 0 ? (
                      <span className="text-[9px] bg-rose-500/20 text-rose-300 px-1.5 py-0.5 rounded font-bold">
                        អស់ស្តុក
                      </span>
                    ) : (
                      <span className="text-[9px] bg-slate-700 text-slate-300 px-1.5 py-0.5 rounded">
                        សល់ {prod.currentStock ?? 0}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setZoomedProduct(prod)}
                      className="p-1 rounded-md bg-slate-700/80 hover:bg-blue-600 text-slate-300 hover:text-white transition"
                      title="ពង្រីក Barcode ឱ្យធំច្បាស់សម្រាប់ទូរស័ព្ទស្កេន"
                    >
                      <Maximize2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <p className="font-semibold text-xs text-white truncate group-hover:text-blue-300 transition">
                  {prod.name}
                </p>
                {prod.khmerName && (
                  <p className="text-[10px] text-slate-400 truncate mb-0.5">
                    {prod.khmerName}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  {prod.itemCode && prod.itemCode !== prod.barcode && (
                    <span className="font-mono text-[9px] font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 px-1.5 py-0.5 rounded">
                      Item Code: {prod.itemCode}
                    </span>
                  )}
                  <span className="text-[9px] text-slate-500 truncate">
                    {prod.category}
                  </span>
                </div>

                {/* Unobstructed Clickable Real Code 128 Barcode with full white quiet zones */}
                <button
                  type="button"
                  onClick={() => setZoomedProduct(prod)}
                  className="w-full my-2 block cursor-zoom-in text-left focus:outline-none"
                  title="ចុចដើម្បីពង្រីក Barcode ឱ្យធំច្បាស់សម្រាប់ទូរស័ព្ទស្កេន"
                >
                  <BarcodeSvg code={prod.barcode} height={56} fontSize={12} margin={16} />
                </button>
              </div>

              <div className="flex items-center gap-1.5 mt-1.5">
                <button
                  type="button"
                  onClick={() => onSimulateScan(normalizeBarcode(prod.barcode))}
                  className="flex-1 py-1.5 bg-blue-600/30 hover:bg-blue-600 text-blue-200 hover:text-white rounded-xl text-[11px] font-semibold border border-blue-500/40 hover:border-blue-500 flex items-center justify-center gap-1 transition active:scale-95"
                  title="តេស្តស្កេនចូលតារាងផ្ទាល់"
                >
                  <Zap className="w-3 h-3" />
                  <span>តេស្ត Scan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZoomedProduct(prod)}
                  className="px-2.5 py-1.5 bg-slate-700/80 hover:bg-slate-600 text-slate-200 hover:text-white rounded-xl text-[11px] font-semibold border border-slate-600 flex items-center gap-1 transition active:scale-95"
                  title="ពង្រីកធំសម្រាប់ស្កេន"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>ពង្រីក</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => handleCopyBarcode(e, prod.barcode)}
                  className={`p-1.5 rounded-xl border text-[11px] transition active:scale-95 ${
                    copiedBarcode === prod.barcode
                      ? 'bg-emerald-500 text-white border-emerald-400'
                      : 'bg-slate-700/80 hover:bg-slate-700 text-slate-300 hover:text-white border-slate-600'
                  }`}
                  title="ចម្លង Barcode (Copy)"
                >
                  {copiedBarcode === prod.barcode ? (
                    <Check className="w-3.5 h-3.5 text-white" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Load More Button if filtered list exceeds visible limit */}
      {filteredProducts.length > visibleLimit && (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => setVisibleLimit((prev) => prev + 12)}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-semibold border border-slate-700 transition active:scale-95 inline-flex items-center gap-1.5 shadow"
          >
            <ChevronDown className="w-3.5 h-3.5" />
            <span>បង្ហាញបន្ថែម 12 មុខទៀត (នៅសល់ {filteredProducts.length - visibleLimit} មុខ)</span>
          </button>
        </div>
      )}

      {/* Full-Screen High-Contrast Zoomed Barcode Lightbox for Phone Scanning */}
      {zoomedProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => setZoomedProduct(null)}
        >
          <div
            className="w-full max-w-xl bg-white text-slate-900 rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="font-bold text-base text-slate-900 truncate">{zoomedProduct.name}</h4>
                {zoomedProduct.khmerName && (
                  <p className="text-xs text-slate-500 truncate">{zoomedProduct.khmerName}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setZoomedProduct(null)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 sm:p-4 bg-slate-50 rounded-2xl border border-slate-200">
              <BarcodeSvg
                code={zoomedProduct.barcode}
                height={100}
                barWidth={normalizeBarcode(zoomedProduct.barcode).length > 18 ? 2.0 : 2.5}
                fontSize={16}
                margin={22}
                maxHeight={220}
              />
            </div>

            <p className="text-center text-xs text-slate-500">
              បើកកាមេរ៉ាទូរស័ព្ទ ឬកាំភ្លើង Scan មកបាញ់លើ Barcode ធំនេះដើម្បីស្កេនភ្លាមៗ
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomedProduct(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
              >
                បិទ
              </button>
              <button
                type="button"
                onClick={() => {
                  onSimulateScan(normalizeBarcode(zoomedProduct.barcode));
                  setZoomedProduct(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>តេស្ត Scan ចូលតារាង</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
