import React, { useState, useMemo } from 'react';
import { Product } from '../types';
import { CustomSelect, SelectOption } from './ui/CustomSelect';
import { ConfirmModal } from './ui/ConfirmModal';
import { exportBarcodesPdf } from '../utils/barcodePdf';
import { X, Search, Plus, Package, RefreshCw, ShoppingCart, Check, FileSpreadsheet, Trash2, Pencil, FileDown } from 'lucide-react';

interface ProductCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onOpenAddNew: () => void;
  onOpenImportExcel?: () => void;
  onAddToOrder: (product: Product) => void;
  onDeleteProduct?: (productId: string) => void;
  onEditProduct?: (product: Product) => void;
  onResetDemoData: () => void;
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const ProductCatalogModal: React.FC<ProductCatalogModalProps> = ({
  isOpen,
  onClose,
  products,
  onOpenAddNew,
  onOpenImportExcel,
  onAddToOrder,
  onDeleteProduct,
  onEditProduct,
  onResetDemoData,
  onShowToast
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(100);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const onCloseRef = React.useRef(onClose);
  onCloseRef.current = onClose;

  const categories = useMemo(() => 
    Array.from(new Set(products.map(p => (p.category || 'ផ្សេងៗ (Other)').trim()))).filter(Boolean),
    [products]
  );

  const categoryOptions = useMemo<SelectOption<string>[]>(() => {
    return [
      { value: 'all', label: 'ប្រភេទទាំងអស់', badge: products.length },
      ...categories.map(c => ({
        value: c,
        label: c,
        badge: products.filter(p => (p.category || 'ផ្សេងៗ (Other)').trim() === c).length
      }))
    ];
  }, [categories, products]);

  React.useEffect(() => {
    setVisibleLimit(100);
  }, [searchQuery, selectedCategory, isOpen]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !productToDelete) onCloseRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, productToDelete]);

  if (!isOpen) return null;

  const filtered = products.filter(p => {
    const cat = (p.category || 'ផ្សេងៗ (Other)').trim();
    const matchesCat = selectedCategory === 'all' || cat === selectedCategory;
    const cleanQ = searchQuery.toLowerCase().trim().replace(/\.0$/, '');
    if (!cleanQ) return matchesCat;

    const terms = cleanQ.split(/\s+/).filter(Boolean);
    const prodItemCode = (p.itemCode || '').toLowerCase().replace(/\.0$/, '');
    const prodBarcode = (p.barcode || '').toLowerCase().replace(/\.0$/, '');
    const prodName = (p.name || '').toLowerCase();
    const prodKhmer = (p.khmerName || '').toLowerCase();
    const prodSupplier = (p.supplierName || '').toLowerCase();
    const prodCategory = cat.toLowerCase();

    const matchesSearch = terms.every(term => 
      prodName.includes(term) ||
      prodKhmer.includes(term) ||
      prodItemCode.includes(term) ||
      prodBarcode.includes(term) ||
      prodSupplier.includes(term) ||
      prodCategory.includes(term)
    );

    return matchesCat && matchesSearch;
  });

  const handleAdd = (product: Product) => {
    onAddToOrder(product);
    setRecentlyAddedId(product.id);
    setTimeout(() => setRecentlyAddedId(null), 1000);
  };

  const handleExportCatalogBarcodes = async () => {
    if (filtered.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const catLabel = selectedCategory === 'all' ? 'គ្រប់ផ្នែក' : selectedCategory;
      const res = await exportBarcodesPdf(filtered, {
        subtitle: `ផ្នែក: ${catLabel} (${filtered.length} មុខទំនិញ)  •  ស្កេនតាមកាមេរ៉ា ឬកាំភ្លើង Scan`,
      });
      if (res.success && onShowToast) {
        onShowToast(
          `បានទាញយក PDF Barcode "${res.filename}" (${res.exportedCount} មុខ • ${res.pageCount} ទំព័រ) រួចរាល់!`,
          'success'
        );
      }
    } catch (err: any) {
      console.error('Export catalog barcodes PDF failed:', err);
      if (onShowToast) {
        onShowToast(`មិនអាចបង្កើត PDF Barcode បានទេ: ${err?.message || 'Error'}`, 'error');
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-3 bg-black/60 backdrop-blur-xs animate-fade-in"
      onClick={onClose}
    >
      <div 
        className="relative w-full max-w-6xl bg-white rounded-t-3xl sm:rounded-3xl overflow-visible shadow-2xl border border-slate-200 flex flex-col max-h-[92dvh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3.5 sm:px-6 py-3 sm:py-4 bg-slate-50 border-b border-slate-200 gap-2 shrink-0 rounded-t-3xl">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl shrink-0">
              <Package className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-800 text-xs sm:text-base truncate">បញ្ជីទំនិញ (Catalog)</h3>
              <p className="text-[11px] sm:text-xs text-slate-500 truncate">មានសរុប {products.length} មុខទំនិញ</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCatalogBarcodes}
              disabled={filtered.length === 0 || isExportingPdf}
              className="px-2.5 py-1.5 sm:px-3 sm:py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-semibold flex items-center gap-1 transition shadow-2xs active:scale-95"
              title="Export Barcode ទំនិញក្នុង Catalog ជា PDF សម្រាប់ស្កេន"
            >
              {isExportingPdf ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">{isExportingPdf ? 'កំពុងបង្កើត...' : 'Barcode PDF'}</span>
              <span className="sm:hidden">PDF</span>
            </button>
            {onOpenImportExcel && (
              <button
                onClick={onOpenImportExcel}
                className="px-2.5 py-1.5 sm:px-3 sm:py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1 transition shadow-2xs active:scale-95"
                title="នាំចូលទំនិញរាប់រយមុខពី Excel"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Import Excel</span>
              </button>
            )}
            <button
              onClick={onOpenAddNew}
              className="px-2.5 py-1.5 sm:px-3 sm:py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1 transition shadow-2xs active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">បន្ថែមទំនិញ</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 sm:p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 active:scale-95 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="p-3 sm:p-4 border-b border-slate-200 bg-white flex flex-col sm:flex-row gap-2.5 sm:gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="ស្វែងរកតាមឈ្មោះ, Item Code ឬ Barcode..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500/30 text-slate-800"
            />
          </div>

          <div className="flex items-center gap-2">
            <CustomSelect<string>
              value={selectedCategory}
              onChange={setSelectedCategory}
              options={categoryOptions}
              size="sm"
              searchable={categories.length > 5}
              searchPlaceholder="ស្វែងរកប្រភេទ..."
              className="flex-1 sm:flex-none"
              buttonClassName="bg-slate-50 border-slate-200"
            />

            <button
              onClick={onResetDemoData}
              title="ទាញយកទិន្នន័យចុងក្រោយពី Database"
              className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition shrink-0 active:scale-95"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Product Table (Desktop) & Card List (Mobile) */}
        <div className="p-3.5 sm:p-5 overflow-y-auto overscroll-contain flex-1 sm:rounded-b-3xl">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              រកមិនឃើញទំនិញទេ
            </div>
          ) : (
            <>
              {/* Mobile Cards */}
              <div className="grid grid-cols-1 gap-2.5 md:hidden">
                {filtered.slice(0, visibleLimit).map((prod) => {
                  const isAdded = recentlyAddedId === prod.id;
                  const isOutOfStock = prod.currentStock <= 0;
                  return (
                    <div
                      key={prod.id}
                      className="p-3.5 bg-slate-50/70 border border-slate-200/80 rounded-2xl flex items-center justify-between gap-3 hover:bg-white hover:border-blue-200 hover:shadow-xs transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {prod.image ? (
                          <img
                            src={prod.image}
                            alt={prod.name}
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                            className="w-12 h-12 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-slate-200 flex items-center justify-center font-bold text-slate-400 shrink-0">
                            {prod.name.charAt(0)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-xs text-slate-800 truncate">
                            {prod.name}
                          </p>
                          {prod.khmerName && (
                            <p className="text-[11px] text-slate-500 truncate">
                              {prod.khmerName}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {prod.itemCode && (
                              <span className="font-mono text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded">
                                Item Code: {prod.itemCode}
                              </span>
                            )}
                            <span className="font-mono text-[10px] bg-slate-200/80 text-slate-700 px-1.5 py-0.5 rounded">
                              Barcode: {prod.barcode}
                            </span>
                            {isOutOfStock ? (
                              <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                                អស់ស្តុក
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-500">
                                សល់ {prod.currentStock} {prod.unit}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span className="text-[11px] text-slate-500 font-medium">
                          {prod.category}
                        </span>
                        <div className="flex items-center gap-1">
                          {onEditProduct && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditProduct(prod);
                              }}
                              className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-xl transition"
                              title="កែប្រែ Item Code / Barcode / ព័ត៌មានទំនិញ"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onDeleteProduct && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setProductToDelete(prod);
                              }}
                              className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition"
                              title="លុបទំនិញចេញពី Catalog"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleAdd(prod)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 transition ${
                              isAdded
                                ? 'bg-emerald-600 text-white'
                                : 'bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200'
                            }`}
                          >
                            {isAdded ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>បានដាក់</span>
                              </>
                            ) : (
                              <>
                                <ShoppingCart className="w-3.5 h-3.5" />
                                <span>+ ទិញ</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Product Table with distinct Item Code & Barcode columns */}
              <div className="hidden md:block border border-slate-200 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs text-slate-700 border-collapse">
                  <thead className="bg-slate-100/90 sticky top-0 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-10">#</th>
                      <th className="py-2.5 px-3">Item Code</th>
                      <th className="py-2.5 px-3">Barcode</th>
                      <th className="py-2.5 px-3">ឈ្មោះទំនិញ (Product)</th>
                      <th className="py-2.5 px-3">ផ្នែក / អ្នកផ្គត់ផ្គង់</th>
                      <th className="py-2.5 px-3 text-center">ស្តុក</th>
                      <th className="py-2.5 px-3 text-right">សកម្មភាព</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filtered.slice(0, visibleLimit).map((prod, idx) => {
                      const isAdded = recentlyAddedId === prod.id;
                      const isOutOfStock = prod.currentStock <= 0;
                      return (
                        <tr key={prod.id} className="hover:bg-blue-50/40 transition">
                          <td className="py-2.5 px-3 text-center font-mono text-[11px] text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3">
                            {prod.itemCode ? (
                              <span className="font-mono text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-md inline-block">
                                {prod.itemCode}
                              </span>
                            ) : (
                              <span className="text-slate-300 text-xs">-</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-mono text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-md inline-block">
                              {prod.barcode}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {prod.image ? (
                                <img
                                  src={prod.image}
                                  alt={prod.name}
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).style.display = 'none';
                                  }}
                                  className="w-9 h-9 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center font-bold text-slate-400 shrink-0">
                                  {prod.name.charAt(0)}
                                </div>
                              )}
                              <div className="min-w-0 max-w-[260px]">
                                <p className="font-semibold text-xs text-slate-800 truncate">
                                  {prod.name}
                                </p>
                                {prod.khmerName && (
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {prod.khmerName}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 max-w-[190px]">
                            <span className="text-[11px] text-slate-700 font-medium block truncate">
                              {prod.category}
                            </span>
                            <span className="text-[10px] text-slate-400 block truncate">
                              {prod.supplierName}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {isOutOfStock ? (
                              <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                                អស់ស្តុក
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-600 font-medium">
                                {prod.currentStock} {prod.unit}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              {onEditProduct && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditProduct(prod);
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-xl transition"
                                  title="កែប្រែ Item Code / Barcode / ព័ត៌មានទំនិញ"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {onDeleteProduct && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setProductToDelete(prod);
                                  }}
                                  className="p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition"
                                  title="លុបទំនិញចេញពី Catalog"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleAdd(prod)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 transition ${
                                  isAdded
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200'
                                }`}
                              >
                                {isAdded ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>បានដាក់</span>
                                  </>
                                ) : (
                                  <>
                                    <ShoppingCart className="w-3.5 h-3.5" />
                                    <span>+ ទិញ</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {filtered.length > visibleLimit && (
            <div className="pt-3 pb-1 flex justify-center">
              <button
                type="button"
                onClick={() => setVisibleLimit(prev => prev + 100)}
                className="px-5 py-2.5 bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 rounded-xl text-xs font-bold transition active:scale-95"
              >
                បង្ហាញបន្ថែម ({filtered.length - visibleLimit} មុខទៀត)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Confirm Delete Product Modal */}
      <ConfirmModal
        isOpen={!!productToDelete}
        title="បញ្ជាក់ការលុបទំនិញពី Catalog"
        type="danger"
        message={
          productToDelete ? (
            <span>
              តើអ្នកពិតជាចង់លុបទំនិញ «<strong className="text-slate-900 font-bold">{productToDelete.name}</strong>» ចេញពី Catalog មែនទេ?
            </span>
          ) : null
        }
        submessage={
          productToDelete
            ? `${productToDelete.itemCode ? `Item Code: ${productToDelete.itemCode} | ` : ''}Barcode: ${productToDelete.barcode} | ផ្នែក: ${productToDelete.category}`
            : undefined
        }
        confirmText="លុបទំនិញ"
        cancelText="បោះបង់"
        confirmButtonColor="bg-rose-600 hover:bg-rose-700 text-white"
        onConfirm={() => {
          if (productToDelete && onDeleteProduct) {
            onDeleteProduct(productToDelete.id);
          }
          setProductToDelete(null);
        }}
        onCancel={() => setProductToDelete(null)}
      />
    </div>
  );
};
