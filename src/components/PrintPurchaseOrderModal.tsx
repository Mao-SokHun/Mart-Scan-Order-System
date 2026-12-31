import React, { useState, useMemo, useEffect } from 'react';
import { RestockItem } from '../types';
import { CustomSelect, SelectOption } from './ui/CustomSelect';
import { exportPOTemplateExcel } from '../utils/export';
import {
  buildPOTemplateLines,
  exportPOTemplatePdf,
  DEFAULT_PO_TAX_TEXT,
} from '../utils/poTemplate';
import { X, Printer, FileDown, FileSpreadsheet, FileText, RefreshCw } from 'lucide-react';

interface PrintPurchaseOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: RestockItem[];
  defaultSupplier?: string;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const TAX_PRESET_OPTIONS: SelectOption<string>[] = [
  {
    value: 'Purchase VAT 10% (Excluded in price)',
    label: 'Purchase VAT 10% (Excluded in price)',
  },
  {
    value: 'Purchase VAT 10% (Included in price)',
    label: 'Purchase VAT 10% (Included in price)',
  },
  {
    value: 'Tax Exempt (0%)',
    label: 'Tax Exempt (0%)',
  },
  {
    value: '',
    label: 'ទទេ (No Tax Text)',
  },
  {
    value: '__custom__',
    label: 'វាយអក្សរពន្ធផ្ទាល់ខ្លួន (Custom)...',
  },
];

export const PrintPurchaseOrderModal: React.FC<PrintPurchaseOrderModalProps> = ({
  isOpen,
  onClose,
  items,
  defaultSupplier = 'all',
  onShowToast,
}) => {
  const [viewMode, setViewMode] = useState<'template' | 'classic'>('template');
  const [selectedSupplier, setSelectedSupplier] = useState<string>(defaultSupplier || 'all');
  const [taxPreset, setTaxPreset] = useState<string>(DEFAULT_PO_TAX_TEXT);
  const [customTaxText, setCustomTaxText] = useState<string>(DEFAULT_PO_TAX_TEXT);
  const [negativeQty, setNegativeQty] = useState<boolean>(false);
  const [showProductName, setShowProductName] = useState<boolean>(false);
  const [highlightTemplateCells, setHighlightTemplateCells] = useState<boolean>(true);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  const [martName, setMartName] = useState(() => {
    try {
      return localStorage.getItem('mart_po_store_name') || 'MART KHMER EXPRESS';
    } catch {
      return 'MART KHMER EXPRESS';
    }
  });
  const [martPhone, setMartPhone] = useState(() => {
    try {
      return localStorage.getItem('mart_po_store_phone') || '012 888 999 / 098 777 666';
    } catch {
      return '012 888 999 / 098 777 666';
    }
  });
  const [martAddress, setMartAddress] = useState(() => {
    try {
      return localStorage.getItem('mart_po_store_address') || 'រាជធានីភ្នំពេញ, កម្ពុជា';
    } catch {
      return 'រាជធានីភ្នំពេញ, កម្ពុជា';
    }
  });

  const handleMartNameChange = (val: string) => {
    setMartName(val);
    try { localStorage.setItem('mart_po_store_name', val); } catch {}
  };
  const handleMartPhoneChange = (val: string) => {
    setMartPhone(val);
    try { localStorage.setItem('mart_po_store_phone', val); } catch {}
  };
  const handleMartAddressChange = (val: string) => {
    setMartAddress(val);
    try { localStorage.setItem('mart_po_store_address', val); } catch {}
  };

  const [poNumber] = useState(
    () =>
      `PO-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}${String(
        new Date().getDate()
      ).padStart(2, '0')}-${Math.floor(100 + Math.random() * 900)}`
  );

  const effectiveTaxText = taxPreset === '__custom__' ? customTaxText : taxPreset;

  const orderableItems = useMemo(() => items.filter((i) => (i.orderQuantity || 0) > 0), [items]);
  const displayItems = orderableItems.length > 0 ? orderableItems : items;

  const suppliers = useMemo(
    () =>
      Array.from(
        new Set(displayItems.map((i) => (i.product.supplierName || 'ទូទៅ (General Supplier)').trim()))
      ).filter(Boolean),
    [displayItems]
  );

  useEffect(() => {
    if (isOpen) {
      setSelectedSupplier(defaultSupplier || 'all');
    }
  }, [isOpen, defaultSupplier]);

  const supplierOptions = useMemo<SelectOption<string>[]>(() => {
    return [
      { value: 'all', label: 'អ្នកផ្គត់ផ្គង់ទាំងអស់', badge: displayItems.length },
      ...suppliers.map((s) => ({
        value: s,
        label: s,
        badge: displayItems.filter(
          (i) => (i.product.supplierName || 'ទូទៅ (General Supplier)').trim() === s
        ).length,
      })),
    ];
  }, [suppliers, displayItems]);

  const filteredItems = useMemo(
    () =>
      selectedSupplier === 'all'
        ? displayItems
        : displayItems.filter(
            (i) =>
              (i.product.supplierName || 'ទូទៅ (General Supplier)').trim() === selectedSupplier
          ),
    [selectedSupplier, displayItems]
  );

  const templateLines = useMemo(
    () =>
      buildPOTemplateLines(filteredItems, {
        supplierFilter: selectedSupplier,
        taxText: effectiveTaxText,
        negativeQty,
      }),
    [filteredItems, selectedSupplier, effectiveTaxText, negativeQty]
  );

  const totalQty = useMemo(
    () => filteredItems.reduce((acc, curr) => acc + (curr.orderQuantity || 0), 0),
    [filteredItems]
  );

  const signedTotalQty = useMemo(
    () => templateLines.reduce((acc, curr) => acc + curr.quantity, 0),
    [templateLines]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleExportPdf = async () => {
    if (filteredItems.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const res = await exportPOTemplatePdf(filteredItems, {
        poNumber,
        martName,
        martAddress,
        martPhone,
        supplierFilter: selectedSupplier,
        taxText: effectiveTaxText,
        negativeQty,
        showProductName,
        highlightTemplateCells,
      });
      if (res.success && onShowToast) {
        onShowToast(`បានទាញយក PDF "${res.filename}" (${res.pageCount} ទំព័រ) រួចរាល់!`, 'success');
      }
    } catch (err: any) {
      console.error('Export PDF failed:', err);
      if (onShowToast) {
        onShowToast(`មិនអាចទាញយក PDF បានទេ: ${err?.message || 'Error'}`, 'error');
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportExcelTemplate = () => {
    if (filteredItems.length === 0) return;
    const ok = exportPOTemplateExcel(filteredItems, {
      supplierFilter: selectedSupplier,
      taxText: effectiveTaxText,
      negativeQty,
      highlightTemplateCells,
    });
    if (ok && onShowToast) {
      onShowToast('បានទាញយកឯកសារ Excel តាមទម្រង់ PO Template រួចរាល់!', 'success');
    }
  };

  const handlePrint = () => {
    const prevTitle = document.title;
    const dateStr = new Date().toISOString().split('T')[0];
    document.title = `PO_Template_${dateStr}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-black/70 backdrop-blur-xs print:static print:block print:p-0 print:bg-white print:overflow-visible animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl max-h-[94dvh] flex flex-col bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-visible sm:my-auto print:border-none print:shadow-none print:rounded-none print:static print:max-w-none print:max-h-none print:w-full print:overflow-visible"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header toolbar (Hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 sm:py-3.5 bg-slate-900 text-white shrink-0 rounded-t-3xl print:hidden">
          <div className="flex items-center gap-2">
            <FileDown className="w-5 h-5 text-rose-400 shrink-0" />
            <div>
              <h3 className="font-bold text-sm">Export Purchase Order (PDF &amp; Excel Template)</h3>
              <p className="text-[10px] text-slate-400">
                ទម្រង់ Vendor | Order Lines/Product/Name | Order Lines/Quantity | Order Lines/Taxes
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter by supplier */}
            <CustomSelect<string>
              value={selectedSupplier}
              onChange={setSelectedSupplier}
              options={supplierOptions}
              variant="dark"
              size="sm"
              searchable={suppliers.length > 5}
              searchPlaceholder="ស្វែងរកអ្នកផ្គត់ផ្គង់..."
              buttonClassName="bg-slate-800 border-slate-700 text-slate-200"
            />

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={filteredItems.length === 0 || isExportingPdf}
              className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95"
              title="ទាញយកឯកសារ .pdf ដោយផ្ទាល់តាមទម្រង់ Template"
            >
              {isExportingPdf ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>{isExportingPdf ? 'កំពុងបង្កើត PDF...' : 'Export PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcelTemplate}
              disabled={filteredItems.length === 0}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm transition active:scale-95"
              title="ទាញយកឯកសារ Excel តាមទម្រង់ Odoo PO Template"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel Template</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={filteredItems.length === 0}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm transition active:scale-95"
              title="បោះពុម្ពតាមម៉ាស៊ីនព្រីន ឬ Save Vector PDF"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white rounded-xl transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Template Configuration & Mode Switcher Strip (Hidden when printing) */}
        <div className="px-4 sm:px-6 py-2.5 sm:py-3 bg-slate-50 border-b border-slate-200 flex flex-col gap-2 shrink-0 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Layout tabs */}
            <div className="inline-flex p-0.5 rounded-xl bg-slate-200/80 border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('template')}
                className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  viewMode === 'template'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5 text-rose-600" />
                <span>PO តាម Template (Odoo / PDF)</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('classic')}
                className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  viewMode === 'classic'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Printer className="w-3.5 h-3.5 text-blue-600" />
                <span>ទម្រង់វិក្កយបត្រ Mart</span>
              </button>
            </div>

            {orderableItems.length === 0 && items.length > 0 && (
              <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                ⚠️ ទំនិញទាំងអស់មានចំនួន = 0 (សូមបញ្ចូល Qty ក្នុងតារាងជាមុន)
              </span>
            )}
          </div>

          {viewMode === 'template' && (
            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
              <div className="flex items-center gap-1.5 min-w-[260px] flex-1 sm:flex-initial">
                <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                  Order Lines/Taxes:
                </span>
                <CustomSelect<string>
                  value={taxPreset}
                  onChange={setTaxPreset}
                  options={TAX_PRESET_OPTIONS}
                  size="sm"
                  buttonClassName="bg-white border-slate-200 font-medium"
                />
              </div>

              {taxPreset === '__custom__' && (
                <input
                  type="text"
                  value={customTaxText}
                  onChange={(e) => setCustomTaxText(e.target.value)}
                  placeholder="វាយឈ្មោះពន្ធ..."
                  className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs focus:ring-1 focus:ring-blue-500 w-56"
                />
              )}

              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={highlightTemplateCells}
                  onChange={(e) => setHighlightTemplateCells(e.target.checked)}
                  className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300"
                />
                <span>ពណ៌ Highlight (ក្រែម/លឿង)</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={showProductName}
                  onChange={(e) => setShowProductName(e.target.checked)}
                  className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300"
                />
                <span>បង្ហាញឈ្មោះទំនិញក្រោមកូដ</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={negativeQty}
                  onChange={(e) => setNegativeQty(e.target.checked)}
                  className="w-3.5 h-3.5 rounded text-rose-600 border-slate-300"
                />
                <span>ចំនួនដក (-Qty)</span>
              </label>
            </div>
          )}
        </div>

        {/* Printable Document Area */}
        <div className="p-4 sm:p-8 lg:p-10 font-khmer text-slate-800 bg-white flex-1 overflow-y-auto overscroll-contain sm:rounded-b-3xl print:overflow-visible">
          {/* Invoice Header */}
          <div className="flex flex-col sm:flex-row justify-between items-start gap-3 border-b-2 border-slate-800 pb-4 sm:pb-5 mb-4 sm:mb-5">
            <div className="flex-1 w-full sm:mr-4">
              <input
                type="text"
                value={martName}
                onChange={(e) => handleMartNameChange(e.target.value)}
                className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 border-b border-transparent hover:border-slate-300 focus:border-blue-500 focus:outline-none bg-transparent w-full"
                title="ចុចដើម្បីកែឈ្មោះហាង"
              />
              <div className="flex items-center gap-1 text-xs text-slate-500 mt-1">
                <span className="shrink-0">អាសយដ្ឋាន:</span>
                <input
                  type="text"
                  value={martAddress}
                  onChange={(e) => handleMartAddressChange(e.target.value)}
                  className="border-b border-transparent hover:border-slate-300 focus:border-blue-500 focus:outline-none bg-transparent text-slate-600 flex-1"
                  title="ចុចដើម្បីកែអាសយដ្ឋាន"
                />
              </div>
              <div className="flex items-center gap-1 text-xs text-slate-500">
                <span className="shrink-0">ទូរស័ព្ទ:</span>
                <input
                  type="text"
                  value={martPhone}
                  onChange={(e) => handleMartPhoneChange(e.target.value)}
                  className="border-b border-transparent hover:border-slate-300 focus:border-blue-500 focus:outline-none bg-transparent text-slate-600 flex-1"
                  title="ចុចដើម្បីកែលេខទូរស័ព្ទ"
                />
              </div>
            </div>

            <div className="text-left sm:text-right shrink-0 w-full sm:w-auto flex sm:block items-center justify-between">
              <span className="inline-block bg-slate-900 text-white px-3 py-1 rounded text-xs font-bold uppercase tracking-widest sm:mb-1.5">
                Purchase Order
              </span>
              <div>
                <p className="font-mono text-xs font-bold text-slate-700">{poNumber}</p>
                <p className="text-xs text-slate-500">
                  កាលបរិច្ឆេទ: {new Date().toLocaleDateString('km-KH')}
                </p>
              </div>
            </div>
          </div>

          {/* Supplier Summary Info */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 mb-5 text-xs grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <div>
              <span className="text-slate-400 font-semibold block uppercase text-[10px]">
                ផ្ញើជូនអ្នកផ្គត់ផ្គង់ (Vendor / Supplier)
              </span>
              <p className="font-bold text-slate-800 text-sm mt-0.5">
                {selectedSupplier === 'all'
                  ? `អ្នកផ្គត់ផ្គង់ចម្រុះ (${new Set(templateLines.map((l) => l.vendorName)).size} Vendors)`
                  : selectedSupplier}
              </p>
            </div>
            <div className="text-right">
              <span className="text-slate-400 font-semibold block uppercase text-[10px]">
                សរុបបញ្ជីកុម្ម៉ង់
              </span>
              <p className="font-bold text-blue-700 text-sm mt-0.5">
                {filteredItems.length} មុខទំនិញ • {viewMode === 'template' ? signedTotalQty : totalQty} ឯកតា
              </p>
            </div>
          </div>

          {/* TABLE RENDERING: Template Mode vs Classic Mode */}
          {viewMode === 'template' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse mb-6 border border-slate-300">
                <thead>
                  <tr className="bg-slate-100 border-b-2 border-slate-800 text-[11px] font-bold text-slate-900">
                    <th className="py-2.5 px-3 border-r border-slate-300 w-[28%]">Vendor</th>
                    <th className="py-2.5 px-3 border-r border-slate-300 w-[27%]">
                      Order Lines/Product/Name
                    </th>
                    <th className="py-2.5 px-3 border-r border-slate-300 text-center w-[15%]">
                      Order Lines/Quantity
                    </th>
                    <th className="py-2.5 px-3 w-[30%]">Order Lines/Taxes</th>
                  </tr>
                </thead>
                <tbody>
                  {templateLines.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-slate-400 italic">
                        <p className="font-semibold text-slate-600 mb-1">
                          មិនទាន់មានទំនិញក្នុងតារាងសម្រាប់ Export PDF ទេ
                        </p>
                        <p className="text-[11px] text-slate-400">
                          សូមស្កេនទំនិញ ឬបញ្ចូលចំនួនកុម្ម៉ង់ក្នុងតារាងជាមុនសិន
                        </p>
                      </td>
                    </tr>
                  ) : (
                    templateLines.map((row, idx) => (
                      <tr
                        key={`${row.productCode}-${idx}`}
                        className={`print:break-inside-avoid border-b border-slate-300 ${
                          row.isFirstInVendorGroup ? 'border-t border-slate-400' : ''
                        }`}
                      >
                        <td
                          className="py-2 px-3 font-semibold text-slate-900 border-r border-slate-300 align-middle"
                          style={
                            highlightTemplateCells && row.isFirstInVendorGroup && row.vendorDisplay
                              ? { backgroundColor: '#FEF2CB' }
                              : undefined
                          }
                        >
                          {row.vendorDisplay}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-300 align-middle">
                          <span className="font-mono font-bold text-slate-900">
                            {row.productCode}
                          </span>
                          {showProductName && row.productName && (
                            <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                              {row.productName}
                              {row.khmerName ? ` (${row.khmerName})` : ''}
                            </p>
                          )}
                        </td>
                        <td
                          className={`py-2 px-3 text-center font-bold border-r border-slate-300 align-middle ${
                            row.quantity < 0 ? 'text-rose-700' : 'text-slate-900'
                          }`}
                          style={highlightTemplateCells ? { backgroundColor: '#FFFF00' } : undefined}
                        >
                          {row.quantity}
                        </td>
                        <td
                          className="py-2 px-3 text-slate-900 align-middle"
                          style={highlightTemplateCells ? { backgroundColor: '#FFFF00' } : undefined}
                        >
                          {row.taxes}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {templateLines.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-800 font-bold text-slate-900">
                      <td colSpan={2} className="py-2.5 px-3 text-right border-r border-slate-300">
                        សរុបរួម ({templateLines.length} មុខទំនិញ):
                      </td>
                      <td className="py-2.5 px-3 text-center text-blue-700 text-sm border-r border-slate-300">
                        {signedTotalQty}
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-500 font-medium">
                        PO Template Ready
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          ) : (
            <table className="w-full text-xs text-left border-collapse mb-6">
              <thead>
                <tr className="border-y-2 border-slate-800 text-[11px] font-bold text-slate-900 uppercase">
                  <th className="py-2.5 px-2 text-center w-10">ល.រ</th>
                  <th className="py-2.5 px-3">Item Code</th>
                  <th className="py-2.5 px-3">លេខ Barcode</th>
                  <th className="py-2.5 px-3">ឈ្មោះទំនិញ (Description)</th>
                  <th className="py-2.5 px-3">ផ្នែក (Category)</th>
                  <th className="py-2.5 px-3 text-center">ឯកតា</th>
                  <th className="py-2.5 px-3 text-center">ចំនួនទិញ</th>
                  <th className="py-2.5 px-3">អ្នកផ្គត់ផ្គង់</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400 italic">
                      <p className="font-semibold text-slate-600 mb-1">
                        មិនទាន់មានទំនិញក្នុងតារាងសម្រាប់បោះពុម្ពទេ
                      </p>
                      <p className="text-[11px] text-slate-400">
                        សូមស្កេនទំនិញ ឬបញ្ចូលចំនួនកុម្ម៉ង់ក្នុងតារាងជាមុនសិន
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item, idx) => (
                    <tr key={item.id} className="print:break-inside-avoid">
                      <td className="py-2 px-2 text-center text-slate-500 font-mono">{idx + 1}</td>
                      <td className="py-2 px-3 font-mono text-[11px] font-semibold text-indigo-700">
                        {item.product.itemCode || <span className="text-slate-300">-</span>}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-600">
                        {item.product.barcode}
                      </td>
                      <td className="py-2 px-3">
                        <p className="font-semibold text-slate-800">{item.product.name}</p>
                        {item.product.khmerName && (
                          <p className="text-[11px] text-slate-500">{item.product.khmerName}</p>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{item.product.category}</td>
                      <td className="py-2 px-3 text-center text-slate-600">{item.product.unit}</td>
                      <td className="py-2 px-3 text-center font-bold text-blue-700 text-sm">
                        {item.orderQuantity}
                      </td>
                      <td className="py-2 px-3 text-slate-700">{item.product.supplierName}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-800 font-bold text-slate-900">
                  <td colSpan={6} className="py-3 px-3 text-right text-xs">
                    សរុបរួម ({filteredItems.length} មុខទំនិញ):
                  </td>
                  <td className="py-3 px-3 text-center text-blue-700 text-sm">{totalQty} ឯកតា</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          )}

          {/* Signature Sections */}
          <div className="grid grid-cols-3 gap-3 sm:gap-6 pt-8 sm:pt-10 mt-8 sm:mt-10 border-t border-slate-200 text-center text-[11px] sm:text-xs print:break-inside-avoid">
            <div>
              <div className="border-b border-slate-400 pb-1 mb-2"></div>
              <p className="font-semibold text-slate-800">អ្នករៀបចំបញ្ជី (Staff)</p>
              <p className="text-[10px] text-slate-400">ហត្ថលេខា និងកាលបរិច្ឆេទ</p>
            </div>
            <div>
              <div className="border-b border-slate-400 pb-1 mb-2"></div>
              <p className="font-semibold text-slate-800">អ្នកគ្រប់គ្រងស្តុក (Manager)</p>
              <p className="text-[10px] text-slate-400">ហត្ថលេខា និងកាលបរិច្ឆេទ</p>
            </div>
            <div>
              <div className="border-b border-slate-400 pb-1 mb-2"></div>
              <p className="font-semibold text-slate-800">អ្នកផ្គត់ផ្គង់ទទួល (Supplier)</p>
              <p className="text-[10px] text-slate-400">ហត្ថលេខា និងកាលបរិច្ឆេទ</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
