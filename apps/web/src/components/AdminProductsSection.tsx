import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  PRODUCT_UNITS,
  SHOP_PAYMENT_METHODS,
  formatBusinessDate,
  formatInr,
  formatIstTime,
  formatMonthLabel,
  getIstDate,
  rupeesToPaise,
  type ProductDTO,
  type ProductSaleDTO,
  type ProductSalesResponse,
  type ProductUnit,
  type ShopPaymentMethod,
} from '@raithupaladairy/shared';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiFetch } from '../lib/api';
import ShopMonthCalendar from './ShopMonthCalendar';

const UNIT_LABELS: Record<ProductUnit, string> = {
  kg: 'kg',
  g: 'g',
  litre: 'L',
  ml: 'mL',
  pack: 'pack',
  piece: 'pc',
};

function formatProductQty(qty: number, unit: ProductUnit): string {
  const rounded = Number(qty.toFixed(3));
  if (unit === 'kg' && rounded > 0 && rounded < 1) {
    return `${rounded} kg (${Math.round(rounded * 1000)} g)`;
  }
  if (unit === 'litre' && rounded > 0 && rounded < 1) {
    return `${rounded} L (${Math.round(rounded * 1000)} mL)`;
  }
  return `${rounded} ${UNIT_LABELS[unit]}`;
}

interface DraftSaleRow {
  productId: string;
  mode: 'qty' | 'amount';
  value: string;
  overridePrice: string;
}

function computeDraftLine(
  row: DraftSaleRow,
  products: ProductDTO[],
): { qty: number; amountPaise: number; unitPricePaise: number; unit: ProductUnit | null } {
  const product = products.find((p) => p.id === row.productId);
  if (!product) return { qty: 0, amountPaise: 0, unitPricePaise: 0, unit: null };
  const overrideNum = Number(row.overridePrice);
  const unitPricePaise =
    row.overridePrice.trim() !== '' && Number.isFinite(overrideNum) && overrideNum > 0
      ? rupeesToPaise(overrideNum)
      : product.pricePaisePerUnit;

  const val = Number(row.value);
  if (!Number.isFinite(val) || val <= 0) {
    return { qty: 0, amountPaise: 0, unitPricePaise, unit: product.unit };
  }

  if (row.mode === 'amount') {
    const amountPaise = rupeesToPaise(val);
    const qty = Number((amountPaise / unitPricePaise).toFixed(4));
    return { qty, amountPaise, unitPricePaise, unit: product.unit };
  }

  const qty = Number(val.toFixed(4));
  const amountPaise = Math.round(qty * unitPricePaise);
  return { qty, amountPaise, unitPricePaise, unit: product.unit };
}

export default function AdminProductsSection({ month }: { month: string }) {
  const { t } = useLanguage();
  const { showToast } = useToast();

  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [salesData, setSalesData] = useState<ProductSalesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Add / Edit Product modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductDTO | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodUnit, setProdUnit] = useState<ProductUnit>('kg');
  const [prodPrice, setProdPrice] = useState('');
  const [prodTrackStock, setProdTrackStock] = useState(false);
  const [prodStockQty, setProdStockQty] = useState('');
  const [prodLowStock, setProdLowStock] = useState('');
  const [prodError, setProdError] = useState<string | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);

  // Add / Edit Sale modal (supports 1 or multiple items + By Qty / By ₹ Amount)
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<ProductSaleDTO | null>(null);
  const [saleDate, setSaleDate] = useState(getIstDate());
  const [paymentMethod, setPaymentMethod] = useState<ShopPaymentMethod>('cash');
  const [draftRows, setDraftRows] = useState<DraftSaleRow[]>([]);
  const [saleError, setSaleError] = useState<string | null>(null);
  const [savingSale, setSavingSale] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<ProductSaleDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Quick restock modal
  const [restockProduct, setRestockProduct] = useState<ProductDTO | null>(null);
  const [restockQty, setRestockQty] = useState('5');
  const [restocking, setRestocking] = useState(false);

  const handleConfirmRestock = async (addAmount: number) => {
    if (!restockProduct || !Number.isFinite(addAmount) || addAmount <= 0) {
      showToast('Enter a valid quantity to add', 'error');
      return;
    }
    setRestocking(true);
    try {
      const nextStock = Number(((restockProduct.stockQty ?? 0) + addAmount).toFixed(4));
      await apiFetch(`/admin/products/${restockProduct.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stockQty: nextStock }),
      });
      showToast(`Restocked ${restockProduct.name}: now ${nextStock} ${UNIT_LABELS[restockProduct.unit]}`, 'success');
      setRestockProduct(null);
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not restock', 'error');
    } finally {
      setRestocking(false);
    }
  };

  // Calendar day-detail view
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayItems, setDayItems] = useState<ProductSaleDTO[]>([]);
  const [dayLoading, setDayLoading] = useState(false);

  const loadDay = useCallback(async (dateStr: string) => {
    setDayLoading(true);
    try {
      const res = await apiFetch<ProductSalesResponse>(
        `/admin/product-sales?month=${encodeURIComponent(dateStr.slice(0, 7))}&date=${encodeURIComponent(dateStr)}&limit=100`,
      );
      setDayItems(res.items);
    } catch {
      setDayItems([]);
    } finally {
      setDayLoading(false);
    }
  }, []);

  useEffect(() => {
    setSelectedDate(null);
  }, [month]);

  useEffect(() => {
    if (selectedDate) void loadDay(selectedDate);
  }, [selectedDate, loadDay]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [prodRes, salesRes] = await Promise.all([
        apiFetch<{ products: ProductDTO[] }>('/admin/products'),
        apiFetch<ProductSalesResponse>(
          `/admin/product-sales?month=${encodeURIComponent(month)}&limit=50`,
        ),
      ]);
      setProducts(prodRes.products);
      setSalesData(salesRes);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Failed to load products.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeProducts = products.filter((p) => p.isActive);

  const openAddProduct = () => {
    setEditingProduct(null);
    setProdName('');
    setProdUnit('kg');
    setProdPrice('');
    setProdTrackStock(false);
    setProdStockQty('0');
    setProdLowStock('0');
    setProdError(null);
    setProductModalOpen(true);
  };

  const openEditProduct = (p: ProductDTO) => {
    setEditingProduct(p);
    setProdName(p.name);
    setProdUnit(p.unit);
    setProdPrice(String(p.pricePaisePerUnit / 100));
    setProdTrackStock(Boolean(p.trackStock));
    setProdStockQty(String(p.stockQty ?? 0));
    setProdLowStock(String(p.lowStockThreshold ?? 0));
    setProdError(null);
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    setProdError(null);
    const trimmed = prodName.trim();
    const priceNum = Number(prodPrice);
    if (!trimmed) {
      setProdError('Product name is required.');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setProdError('Enter a valid price greater than zero.');
      return;
    }

    const stockQtyVal = prodTrackStock ? Math.max(0, Number(prodStockQty) || 0) : 0;
    const lowStockVal = prodTrackStock ? Math.max(0, Number(prodLowStock) || 0) : 0;

    setSavingProduct(true);
    try {
      if (editingProduct) {
        await apiFetch(`/admin/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: trimmed,
            unit: prodUnit,
            pricePaisePerUnit: rupeesToPaise(priceNum),
            trackStock: prodTrackStock,
            stockQty: stockQtyVal,
            lowStockThreshold: lowStockVal,
          }),
        });
        showToast(t('productUpdatedMsg'));
      } else {
        await apiFetch('/admin/products', {
          method: 'POST',
          body: JSON.stringify({
            name: trimmed,
            unit: prodUnit,
            pricePaisePerUnit: rupeesToPaise(priceNum),
            trackStock: prodTrackStock,
            stockQty: stockQtyVal,
            lowStockThreshold: lowStockVal,
          }),
        });
        showToast(t('productAddedMsg'));
      }
      setProductModalOpen(false);
      await loadAll();
    } catch (err) {
      setProdError(err instanceof ApiError ? err.message : 'Could not save product.');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleProductActive = async (p: ProductDTO) => {
    try {
      await apiFetch(`/admin/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !p.isActive }),
      });
      showToast(t('productUpdatedMsg'));
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update product.', 'error');
    }
  };

  const handleDeleteProduct = async (p: ProductDTO) => {
    if (!window.confirm(`Permanently delete "${p.name}" from the catalog? Past sales will stay intact.`)) {
      return;
    }
    try {
      await apiFetch(`/admin/products/${p.id}`, { method: 'DELETE' });
      showToast('Product deleted', 'success');
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete product.', 'error');
    }
  };

  const openAddSale = (defaultDate?: string) => {
    const firstId = activeProducts[0]?.id ?? products[0]?.id ?? '';
    setEditingSale(null);
    setSaleDate(defaultDate ?? selectedDate ?? salesData?.todayIst ?? getIstDate());
    setPaymentMethod('cash');
    setDraftRows([{ productId: firstId, mode: 'qty', value: '', overridePrice: '' }]);
    setSaleError(null);
    setSaleModalOpen(true);
  };

  const openEditSale = (sale: ProductSaleDTO) => {
    setEditingSale(sale);
    setSaleDate(sale.date);
    setPaymentMethod(sale.paymentMethod);
    setDraftRows(
      sale.items.map((it) => {
        const prod = products.find((p) => p.id === it.productId);
        const override =
          prod && prod.pricePaisePerUnit !== it.unitPricePaise
            ? String(it.unitPricePaise / 100)
            : '';
        return {
          productId: it.productId,
          mode: 'qty',
          value: String(it.quantity),
          overridePrice: override,
        };
      }),
    );
    setSaleError(null);
    setSaleModalOpen(true);
  };

  const updateRow = (idx: number, patch: Partial<DraftSaleRow>) => {
    setDraftRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeRow = (idx: number) => {
    setDraftRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const addRow = () => {
    const fallbackId = activeProducts[0]?.id ?? products[0]?.id ?? '';
    setDraftRows((prev) => [
      ...prev,
      { productId: fallbackId, mode: 'qty', value: '', overridePrice: '' },
    ]);
  };

  const handleSaveSale = async (e: FormEvent) => {
    e.preventDefault();
    setSaleError(null);

    const payloadItems: Array<{
      productId: string;
      quantity?: number;
      amountPaise?: number;
      unitPricePaiseOverride?: number;
    }> = [];

    for (const row of draftRows) {
      if (!row.productId) {
        setSaleError('Select a product for every row.');
        return;
      }
      const val = Number(row.value);
      if (!Number.isFinite(val) || val <= 0) {
        setSaleError(
          row.mode === 'amount'
            ? 'Enter a valid rupee amount greater than zero.'
            : 'Enter a valid quantity greater than zero.',
        );
        return;
      }
      const overrideNum = Number(row.overridePrice);
      const overridePaise =
        row.overridePrice.trim() !== '' && Number.isFinite(overrideNum) && overrideNum > 0
          ? rupeesToPaise(overrideNum)
          : undefined;

      payloadItems.push({
        productId: row.productId,
        ...(row.mode === 'amount'
          ? { amountPaise: rupeesToPaise(val) }
          : { quantity: val }),
        ...(overridePaise !== undefined ? { unitPricePaiseOverride: overridePaise } : {}),
      });
    }

    setSavingSale(true);
    try {
      if (editingSale) {
        const res = await apiFetch<{ lowStockWarnings?: string[] }>(
          `/admin/product-sales/${editingSale.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              date: saleDate,
              paymentMethod,
              items: payloadItems,
            }),
          },
        );
        if (res.lowStockWarnings && res.lowStockWarnings.length > 0) {
          showToast(res.lowStockWarnings[0]!, 'info');
        } else {
          showToast(t('productSaleUpdatedMsg'));
        }
      } else {
        const res = await apiFetch<{ lowStockWarnings?: string[] }>('/admin/product-sales', {
          method: 'POST',
          body: JSON.stringify({
            date: saleDate,
            paymentMethod,
            items: payloadItems,
          }),
        });
        if (res.lowStockWarnings && res.lowStockWarnings.length > 0) {
          showToast(res.lowStockWarnings[0]!, 'info');
        } else {
          showToast(t('productSaleAddedMsg'));
        }
      }
      setSaleModalOpen(false);
      await loadAll();
      if (selectedDate) await loadDay(selectedDate);
    } catch (err) {
      setSaleError(err instanceof ApiError ? err.message : 'Could not save sale.');
    } finally {
      setSavingSale(false);
    }
  };

  const handleDeleteSale = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/admin/product-sales/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      showToast(t('productSaleDeletedMsg'));
      await loadAll();
      if (selectedDate) await loadDay(selectedDate);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete sale.', 'error');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const grandTotalPaise = draftRows.reduce(
    (sum, r) => sum + computeDraftLine(r, products).amountPaise,
    0,
  );

  const dayByDate = new Map((salesData?.byDay ?? []).map((d) => [d.date, d]));
  const selectedDayCashPaise = dayItems.filter((s) => s.paymentMethod === 'cash').reduce((sum, s) => sum + s.totalAmountPaise, 0);
  const selectedDayUpiPaise = dayItems.filter((s) => s.paymentMethod === 'upi').reduce((sum, s) => sum + s.totalAmountPaise, 0);
  const selectedDayByProduct = (() => {
    const map = new Map<string, { name: string; unit: ProductUnit; qty: number; amountPaise: number }>();
    for (const sale of dayItems) {
      for (const it of sale.items) {
        const cur = map.get(it.productId) ?? { name: it.productName, unit: it.unit, qty: 0, amountPaise: 0 };
        cur.qty = Number((cur.qty + it.quantity).toFixed(4));
        cur.amountPaise += it.amountPaise;
        map.set(it.productId, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.amountPaise - a.amountPaise);
  })();

  return (
    <div className="flex flex-col gap-gutter-md lg:gap-gutter-lg">
      {selectedDate ? (
        <div className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest font-label text-label-md text-on-surface hover:border-primary"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
                <span>Back</span>
              </button>
              <div>
                <h2 className="font-headline text-title-lg text-on-surface">
                  Product Sales · {formatBusinessDate(selectedDate)}
                </h2>
                <p className="font-body text-label-sm text-on-surface-variant">
                  {dayItems.length} {dayItems.length === 1 ? 'bill' : 'bills'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={activeProducts.length === 0}
              onClick={() => openAddSale(selectedDate)}
              className="inline-flex items-center gap-1 min-h-[44px] px-4 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
              <span>{t('productSaleAddBtn')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            <div className="rounded-lg p-gutter-md bg-success-container/60 border border-outline-variant">
              <p className="font-label text-label-sm text-on-surface-variant">Total</p>
              <p className="font-headline text-headline-sm tabular-nums text-on-surface">
                {formatInr(selectedDayCashPaise + selectedDayUpiPaise)}
              </p>
            </div>
            <div className="rounded-lg p-gutter-md bg-surface-container-lowest border border-outline-variant">
              <p className="font-label text-label-sm text-on-surface-variant">Cash</p>
              <p className="font-headline text-headline-sm tabular-nums text-on-surface">
                {formatInr(selectedDayCashPaise)}
              </p>
            </div>
            <div className="rounded-lg p-gutter-md bg-surface-container-lowest border border-outline-variant">
              <p className="font-label text-label-sm text-on-surface-variant">UPI</p>
              <p className="font-headline text-headline-sm tabular-nums text-on-surface">
                {formatInr(selectedDayUpiPaise)}
              </p>
            </div>
          </div>

          {selectedDayByProduct.length > 0 && (
            <section className="bg-surface-container-lowest rounded-lg p-gutter-md border border-outline-variant">
              <h3 className="font-label text-label-lg text-on-surface mb-2">By Product</h3>
              <div className="flex flex-wrap gap-2">
                {selectedDayByProduct.map((bp) => (
                  <div key={bp.name} className="px-3 py-1.5 rounded-full bg-surface-container-low border border-outline-variant font-label text-label-sm tabular-nums">
                    {bp.name}: {bp.qty} {UNIT_LABELS[bp.unit]} · {formatInr(bp.amountPaise)}
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
            {dayLoading ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">{t('commonLoading')}</p>
            ) : dayItems.length === 0 ? (
              <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">
                No product sales recorded on {formatBusinessDate(selectedDate)}.
              </p>
            ) : (
              <ul className="divide-y divide-outline-variant">
                {dayItems.map((sale) => (
                  <li key={sale.id} className="p-gutter-md flex items-center justify-between gap-gutter-sm">
                    <div className="min-w-0">
                      <p className="font-label text-label-lg text-on-surface tabular-nums">
                        {formatInr(sale.totalAmountPaise)} · {sale.paymentMethod.toUpperCase()}
                      </p>
                      <p className="font-body text-label-sm text-on-surface-variant">
                        {sale.items.map((it) => `${it.productName} (${it.quantity} ${UNIT_LABELS[it.unit]})`).join(', ')} · {formatIstTime(sale.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditSale(sale)}
                        aria-label={t('editBtn')}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(sale)}
                        aria-label={t('deleteBtn')}
                        className="w-10 h-10 rounded-full flex items-center justify-center text-error hover:bg-error-container/50"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : (
        <>
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <h2 className="font-headline text-title-lg text-on-surface">{t('shopTabProducts')}</h2>
        <div className="flex flex-wrap items-center gap-gutter-xs">
          <button
            type="button"
            onClick={openAddProduct}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-md bg-surface-container-lowest border border-primary text-primary font-label text-label-md hover:bg-success-container"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add_box
            </span>
            <span>{t('productAddBtn')}</span>
          </button>
          <button
            type="button"
            disabled={activeProducts.length === 0}
            onClick={() => openAddSale()}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-5 rounded-md bg-primary text-on-primary font-label text-label-md shadow-sm disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add
            </span>
            <span>{t('productSaleAddBtn')}</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="rounded-md bg-error-container text-on-error-container p-gutter-md flex justify-between">
          <span className="font-body text-body-md">{loadError}</span>
          <button type="button" onClick={() => void loadAll()} className="font-label text-label-md underline">
            {t('commonRetry')}
          </button>
        </div>
      )}

      {/* Product catalog chips */}
      <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-sm">
        <h3 className="font-headline text-title-md text-on-surface">{t('productsCatalogTitle')}</h3>
        {products.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">{t('productNoProductsYet')}</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm">
            {products.map((p) => (
              <div
                key={p.id}
                className={`rounded-md border p-3 flex items-center justify-between gap-2 ${
                  p.isActive
                    ? 'bg-surface-container-low border-outline-variant'
                    : 'bg-surface-container border-outline-variant opacity-60'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-label text-label-lg text-on-surface truncate">{p.name}</p>
                  <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                    {formatInr(p.pricePaisePerUnit)} / {UNIT_LABELS[p.unit]}
                  </p>
                  {p.trackStock && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                          (p.stockQty ?? 0) <= (p.lowStockThreshold ?? 0)
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {(p.stockQty ?? 0) <= (p.lowStockThreshold ?? 0) ? '⚠ Low: ' : 'Stock: '}
                        {p.stockQty ?? 0} {UNIT_LABELS[p.unit]}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRestockProduct(p);
                          setRestockQty('5');
                        }}
                        className="px-2 py-0.5 rounded-full border border-primary text-primary font-label text-label-sm hover:bg-success-container"
                      >
                        + Restock
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditProduct(p)}
                    aria-label={t('editBtn')}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                  >
                    <span className="material-symbols-outlined text-body-lg" aria-hidden="true">edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleProductActive(p)}
                    className="px-2 py-1 rounded-full text-label-sm font-label border border-outline-variant text-on-surface-variant hover:border-primary"
                  >
                    {p.isActive ? t('productHideBtn') : t('productShowBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteProduct(p)}
                    aria-label={t('deleteBtn')}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-error hover:bg-error-container/50"
                  >
                    <span className="material-symbols-outlined text-body-lg" aria-hidden="true">delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Today & Month summaries */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
          <span className="font-label text-label-md text-on-surface-variant">
            {t('productTodayTotal')} ({salesData ? formatBusinessDate(salesData.todayIst) : '—'})
          </span>
          <span className="font-headline text-headline-lg text-on-surface tabular-nums">
            {loading ? '—' : formatInr(salesData?.todaySummary.totalAmountPaise ?? 0)}
          </span>
          <div className="grid grid-cols-2 gap-gutter-xs pt-2 border-t border-outline-variant">
            <div className="rounded-md bg-surface-container px-3 py-2 flex justify-between">
              <span className="font-label text-label-sm text-on-surface-variant">{t('shopCashLabel')}</span>
              <span className="font-label text-label-md text-on-surface tabular-nums">
                {formatInr(salesData?.todaySummary.cashPaise ?? 0)}
              </span>
            </div>
            <div className="rounded-md bg-surface-container px-3 py-2 flex justify-between">
              <span className="font-label text-label-sm text-on-surface-variant">{t('shopUpiLabel')}</span>
              <span className="font-label text-label-md text-on-surface tabular-nums">
                {formatInr(salesData?.todaySummary.upiPaise ?? 0)}
              </span>
            </div>
          </div>
        </article>

        <article className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
          <span className="font-label text-label-md text-on-surface-variant">
            {t('productMonthTotal')} ({formatMonthLabel(month)})
          </span>
          <span className="font-headline text-headline-lg text-primary tabular-nums">
            {loading ? '—' : formatInr(salesData?.monthSummary.totalAmountPaise ?? 0)}
          </span>
          <div className="grid grid-cols-2 gap-gutter-xs pt-2 border-t border-outline-variant">
            <div className="rounded-md bg-surface-container px-3 py-2 flex justify-between">
              <span className="font-label text-label-sm text-on-surface-variant">{t('shopCashLabel')}</span>
              <span className="font-label text-label-md text-on-surface tabular-nums">
                {formatInr(salesData?.monthSummary.cashPaise ?? 0)}
              </span>
            </div>
            <div className="rounded-md bg-surface-container px-3 py-2 flex justify-between">
              <span className="font-label text-label-sm text-on-surface-variant">{t('shopUpiLabel')}</span>
              <span className="font-label text-label-md text-on-surface tabular-nums">
                {formatInr(salesData?.monthSummary.upiPaise ?? 0)}
              </span>
            </div>
          </div>
        </article>
      </section>

      {/* Per-product breakdown */}
      {(salesData?.byProduct.length ?? 0) > 0 && (
        <section className="bg-surface-container-lowest rounded-lg p-gutter-lg border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
          <h3 className="font-headline text-title-md text-on-surface">{t('productBreakdownTitle')}</h3>
          <div className="divide-y divide-outline-variant">
            {salesData!.byProduct.map((bp) => (
              <div key={bp.productId} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-label text-label-md text-on-surface">{bp.productName}</span>
                  <span className="ml-2 font-body text-label-sm text-on-surface-variant tabular-nums">
                    {formatProductQty(bp.totalQuantity, bp.unit)}
                  </span>
                </div>
                <span className="font-label text-label-lg text-on-surface tabular-nums">
                  {formatInr(bp.totalAmountPaise)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent sales bills */}
      <section className="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-sm overflow-hidden">
        <header className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between">
          <h3 className="font-headline text-title-md text-on-surface">{t('shopRecordedEntriesTitle')}</h3>
          <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
            {salesData?.total ?? 0} {t('shopSalesCountSuffix')}
          </span>
        </header>

        {loading ? (
          <div className="p-gutter-lg flex flex-col gap-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-md bg-surface-container animate-pulse" />
            ))}
          </div>
        ) : !salesData || salesData.items.length === 0 ? (
          <div className="p-gutter-xl text-center font-body text-body-md text-on-surface-variant">
            {t('productNoSalesYet')}
          </div>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {salesData.items.map((sale) => (
              <li key={sale.id} className="px-gutter-md lg:px-gutter-lg py-gutter-md flex items-start justify-between gap-gutter-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="font-label text-label-lg text-primary tabular-nums">
                      {formatInr(sale.totalAmountPaise)}
                    </span>
                    <span
                      className={
                        sale.paymentMethod === 'cash'
                          ? 'px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm'
                          : 'px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm'
                      }
                    >
                      {sale.paymentMethod === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-on-surface mt-0.5">
                    {sale.items
                      .map((it) => `${it.productName} (${formatProductQty(it.quantity, it.unit)} · ${formatInr(it.amountPaise)})`)
                      .join(', ')}
                  </p>
                  <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                    {formatBusinessDate(sale.date)} · {formatIstTime(sale.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditSale(sale)}
                    aria-label={t('editBtn')}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(sale)}
                    aria-label={t('deleteBtn')}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-error hover:bg-error-container/50"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ShopMonthCalendar
        month={month}
        todayIst={salesData?.todayIst ?? getIstDate()}
        title="Monthly Product Sales Calendar"
        getDayMeta={(date) => {
          const d = dayByDate.get(date);
          if (!d || d.billCount === 0) return { primary: '', hasData: false };
          return {
            primary: formatInr(d.totalAmountPaise),
            secondary: `${d.billCount} ${d.billCount === 1 ? 'bill' : 'bills'}`,
            hasData: true,
          };
        }}
        onSelectDate={(date) => setSelectedDate(date)}
      />
        </>
      )}

      {/* Quick Restock Modal */}
      {restockProduct && (
        <div
          className="fixed inset-0 z-50 bg-scrim/50 flex items-center justify-center p-gutter-md"
          onClick={() => setRestockProduct(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm bg-surface-container-lowest rounded-xl border border-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="font-headline text-title-lg text-on-surface">
                Restock {restockProduct.name}
              </h3>
              <p className="font-body text-label-sm text-on-surface-variant tabular-nums">
                Current stock: {restockProduct.stockQty ?? 0} {UNIT_LABELS[restockProduct.unit]}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {[1, 5, 10, 20].map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={restocking}
                  onClick={() => void handleConfirmRestock(n)}
                  className="min-h-[38px] px-3 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm"
                >
                  +{n} {UNIT_LABELS[restockProduct.unit]}
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Or add custom qty</span>
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={restockQty}
                onChange={(e) => setRestockQty(e.target.value)}
                className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest tabular-nums"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestockProduct(null)}
                className="min-h-[42px] px-4 rounded-md border border-outline-variant font-label text-label-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restocking}
                onClick={() => void handleConfirmRestock(Number(restockQty))}
                className="min-h-[42px] px-4 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50"
              >
                {restocking ? 'Saving...' : 'Add Stock'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-scrim/50 flex items-center justify-center p-gutter-md" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveProduct} className="w-full max-w-md bg-surface-container-lowest rounded-xl border border-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md">
            <h3 className="font-headline text-title-lg text-on-surface">
              {editingProduct ? t('productEditTitle') : t('productAddBtn')}
            </h3>
            {prodError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-3 font-body text-body-md">
                {prodError}
              </div>
            )}
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">{t('productNameLabel')}</span>
              <input
                type="text"
                required
                maxLength={80}
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                placeholder={t('productNamePlaceholder')}
                className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface">{t('productUnitLabel')}</span>
                <select
                  value={prodUnit}
                  onChange={(e) => setProdUnit(e.target.value as ProductUnit)}
                  className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest text-body-md text-on-surface focus:border-primary focus:outline-none"
                >
                  {PRODUCT_UNITS.map((u) => (
                    <option key={u} value={u}>{UNIT_LABELS[u]}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-on-surface">{t('productPriceLabel')}</span>
                <input
                  type="number"
                  required
                  min="1"
                  step="0.5"
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  placeholder="e.g. 600"
                  className="min-h-[44px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest text-body-md text-on-surface tabular-nums focus:border-primary focus:outline-none"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={prodTrackStock}
                onChange={(e) => setProdTrackStock(e.target.checked)}
                className="w-4 h-4 accent-primary"
              />
              <span className="font-label text-label-md text-on-surface">
                Track Stock &amp; Low-Stock Alert
              </span>
            </label>
            {prodTrackStock && (
              <div className="grid grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">
                    Current Stock ({UNIT_LABELS[prodUnit]})
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={prodStockQty}
                    onChange={(e) => setProdStockQty(e.target.value)}
                    className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest text-body-md tabular-nums"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-on-surface">
                    Alert Below ({UNIT_LABELS[prodUnit]})
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={prodLowStock}
                    onChange={(e) => setProdLowStock(e.target.value)}
                    className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest text-body-md tabular-nums"
                  />
                </label>
              </div>
            )}
            <div className="flex justify-end gap-gutter-sm">
              <button type="button" onClick={() => setProductModalOpen(false)} className="min-h-[44px] px-4 rounded-md bg-surface-container border border-outline-variant font-label text-label-md text-on-surface">
                {t('commonCancel')}
              </button>
              <button type="submit" disabled={savingProduct} className="min-h-[44px] px-6 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50">
                {savingProduct ? t('commonSaving') : t('commonSubmit')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Sale Modal (single or multiple items + By Qty / By ₹ Amount calculator) */}
      {saleModalOpen && (
        <div className="fixed inset-0 z-50 bg-scrim/50 flex items-center justify-center p-gutter-md" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveSale} className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-surface-container-lowest rounded-xl border border-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h3 className="font-headline text-title-lg text-on-surface">
                {editingSale ? t('productSaleEditTitle') : t('productSaleAddBtn')}
              </h3>
              <button type="button" onClick={() => setSaleModalOpen(false)} aria-label="Close" className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-surface-container">
                <span className="material-symbols-outlined" aria-hidden="true">close</span>
              </button>
            </div>

            {saleError && (
              <div role="alert" className="rounded-md bg-error-container text-on-error-container p-3 font-body text-body-md">
                {saleError}
              </div>
            )}

            <label className="flex flex-col gap-1 max-w-[200px]">
              <span className="font-label text-label-sm text-on-surface-variant">{t('expenseDateLabel')}</span>
              <input
                type="date"
                max={salesData?.todayIst ?? getIstDate()}
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest text-body-md text-on-surface"
              />
            </label>

            <div className="flex flex-col gap-gutter-sm">
              {draftRows.map((row, idx) => {
                const line = computeDraftLine(row, products);
                return (
                  <div key={idx} className="rounded-lg border border-outline-variant bg-surface-container-low p-3 flex flex-col gap-2.5">
                    <div className="flex items-center gap-2">
                      <select
                        value={row.productId}
                        onChange={(e) => updateRow(idx, { productId: e.target.value, overridePrice: '' })}
                        className="flex-1 min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest text-body-md text-on-surface"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} — {formatInr(p.pricePaisePerUnit)}/{UNIT_LABELS[p.unit]}
                            {!p.isActive ? ` (${t('productInactiveLabel')})` : ''}
                          </option>
                        ))}
                      </select>
                      {draftRows.length > 1 && (
                        <button type="button" onClick={() => removeRow(idx)} aria-label={t('deleteBtn')} className="w-9 h-9 rounded-full flex items-center justify-center text-error hover:bg-error-container/50">
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>
                        </button>
                      )}
                    </div>

                    {/* Two-way toggle: By Qty | By ₹ Amount */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateRow(idx, { mode: 'qty', value: '' })}
                        className={
                          row.mode === 'qty'
                            ? 'min-h-[38px] rounded-md bg-primary text-on-primary font-label text-label-sm'
                            : 'min-h-[38px] rounded-md bg-surface-container border border-outline-variant text-on-surface font-label text-label-sm'
                        }
                      >
                        {t('productByQtyMode')}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateRow(idx, { mode: 'amount', value: '' })}
                        className={
                          row.mode === 'amount'
                            ? 'min-h-[38px] rounded-md bg-primary text-on-primary font-label text-label-sm'
                            : 'min-h-[38px] rounded-md bg-surface-container border border-outline-variant text-on-surface font-label text-label-sm'
                        }
                      >
                        {t('productByAmountMode')}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-on-surface-variant">
                          {row.mode === 'amount'
                            ? t('expenseAmountLabel')
                            : `${t('productUnitLabel')}: ${line.unit ? UNIT_LABELS[line.unit] : ''}`}
                        </span>
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          value={row.value}
                          onChange={(e) => updateRow(idx, { value: e.target.value })}
                          placeholder={row.mode === 'amount' ? 'e.g. 200' : 'e.g. 0.5'}
                          className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest text-body-md text-on-surface tabular-nums"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm text-on-surface-variant">
                          {t('productPriceLabel')} (optional)
                        </span>
                        <input
                          type="number"
                          step="0.5"
                          min="1"
                          value={row.overridePrice}
                          onChange={(e) => updateRow(idx, { overridePrice: e.target.value })}
                          placeholder={line.unitPricePaise ? String(line.unitPricePaise / 100) : ''}
                          className="min-h-[42px] px-3 rounded-md border border-outline-variant bg-surface-container-lowest text-body-md text-on-surface tabular-nums"
                        />
                      </label>
                    </div>

                    {/* Instant live calculation result */}
                    {line.amountPaise > 0 && line.unit && (
                      <div className="rounded-md bg-success-container px-3 py-2 flex items-center justify-between text-on-success-container font-label text-label-md tabular-nums">
                        <span>{formatProductQty(line.qty, line.unit)}</span>
                        <span>{formatInr(line.amountPaise)}</span>
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={addRow}
                className="self-start inline-flex items-center gap-1 min-h-[38px] px-3 rounded-full border border-dashed border-primary text-primary font-label text-label-sm hover:bg-success-container"
              >
                <span className="material-symbols-outlined text-body-lg" aria-hidden="true">add</span>
                <span>{t('productAddAnotherItem')}</span>
              </button>
            </div>

            {/* Grand total + payment method */}
            <div className="rounded-md bg-surface-container p-3 flex items-center justify-between">
              <span className="font-label text-label-lg text-on-surface">{t('productGrandTotalLabel')}</span>
              <span className="font-headline text-headline-sm text-primary tabular-nums">
                {formatInr(grandTotalPaise)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-gutter-sm">
              {SHOP_PAYMENT_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={
                    paymentMethod === m
                      ? 'min-h-[46px] rounded-md bg-primary text-on-primary font-label text-label-md flex items-center justify-center gap-2'
                      : 'min-h-[46px] rounded-md bg-surface-container border border-outline-variant text-on-surface font-label text-label-md flex items-center justify-center gap-2'
                  }
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {m === 'cash' ? 'payments' : 'qr_code_2'}
                  </span>
                  <span>{m === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}</span>
                </button>
              ))}
            </div>

            <div className="flex justify-end gap-gutter-sm">
              <button type="button" onClick={() => setSaleModalOpen(false)} className="min-h-[44px] px-4 rounded-md bg-surface-container border border-outline-variant font-label text-label-md text-on-surface">
                {t('commonCancel')}
              </button>
              <button type="submit" disabled={savingSale || grandTotalPaise <= 0} className="min-h-[44px] px-6 rounded-md bg-primary text-on-primary font-label text-label-md disabled:opacity-50">
                {savingSale ? t('commonSaving') : t('commonSubmit')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-scrim/50 flex items-center justify-center p-gutter-md" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm bg-surface-container-lowest rounded-xl border border-outline-variant shadow-lg p-gutter-lg flex flex-col gap-gutter-md">
            <h3 className="font-headline text-title-lg text-on-surface">{t('productSaleDeleteTitle')}</h3>
            <p className="font-body text-body-md text-on-surface-variant">
              {formatInr(deleteTarget.totalAmountPaise)} — {t('productSaleDeleteMsg')}
            </p>
            <div className="flex justify-end gap-gutter-sm">
              <button type="button" onClick={() => setDeleteTarget(null)} className="min-h-[44px] px-4 rounded-md bg-surface-container border border-outline-variant font-label text-label-md text-on-surface">
                {t('commonCancel')}
              </button>
              <button type="button" disabled={deleting} onClick={() => void handleDeleteSale()} className="min-h-[44px] px-4 rounded-md bg-error text-on-error font-label text-label-md disabled:opacity-50">
                {deleting ? t('deletingBtn') : t('deleteBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
