import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  PRODUCT_UNITS,
  SHOP_PAYMENT_METHODS,
  formatBusinessDate,
  formatInr,
  formatIstTime,
  formatMonthLabel,
  getIstDate,
  shiftIstDate,
  type ProductDTO,
  type ProductSaleDTO,
  type ProductSalesResponse,
  type ProductUnit,
  type ShopPaymentMethod,
} from '@raithupaladairy/shared';
import KeyboardModalContainer from '../KeyboardModalContainer';
import {
  Banner,
  Card,
  EmptyState,
  PrimaryButton,
  TextField,
} from '../UIPrimitives';
import { useToast } from '../../context/ToastContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError, apiFetch } from '../../lib/api';
import { formatRupeeInputToPaise } from '../../lib/calendar';
import { borderRadius, colors, spacing, textStyle, touchTargetMin } from '../../theme/tokens';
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
  const overridePaise = row.overridePrice.trim() ? formatRupeeInputToPaise(row.overridePrice) : null;
  const unitPricePaise =
    overridePaise !== null && overridePaise > 0 ? overridePaise : product.pricePaisePerUnit;

  const val = Number(row.value);
  if (!Number.isFinite(val) || val <= 0) {
    return { qty: 0, amountPaise: 0, unitPricePaise, unit: product.unit };
  }

  if (row.mode === 'amount') {
    const amountPaise = Math.round(val * 100);
    const qty = Number((amountPaise / unitPricePaise).toFixed(4));
    return { qty, amountPaise, unitPricePaise, unit: product.unit };
  }

  const qty = Number(val.toFixed(4));
  const amountPaise = Math.round(qty * unitPricePaise);
  return { qty, amountPaise, unitPricePaise, unit: product.unit };
}

export default function AdminProductsSection({
  month,
  refreshKey = 0,
}: {
  month: string;
  refreshKey?: number;
}) {
  const { lang, t } = useLanguage();
  const { showToast } = useToast();

  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [salesData, setSalesData] = useState<ProductSalesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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
      showToast(`Restocked ${restockProduct.name}: now ${nextStock} ${UNIT_LABELS[restockProduct.unit]}`);
      setRestockProduct(null);
      await loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not restock', 'error');
    } finally {
      setRestocking(false);
    }
  };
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

  // Add / Edit Sale modal
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<ProductSaleDTO | null>(null);
  const [saleDate, setSaleDate] = useState(getIstDate());
  const [paymentMethod, setPaymentMethod] = useState<ShopPaymentMethod>('cash');
  const [draftRows, setDraftRows] = useState<DraftSaleRow[]>([]);
  const [saleError, setSaleError] = useState<string | null>(null);
  const [savingSale, setSavingSale] = useState(false);

  const loadAll = useCallback(async () => {
    setError(null);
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
      setError(err instanceof ApiError ? err.message : 'Could not load products.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    setLoading(true);
    void loadAll();
  }, [loadAll, refreshKey]);

  const activeProducts = products.filter((p) => p.isActive);
  const todayIst = salesData?.todayIst ?? getIstDate();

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

  const handleSaveProduct = async () => {
    setProdError(null);
    const trimmed = prodName.trim();
    const paise = formatRupeeInputToPaise(prodPrice);
    if (!trimmed) {
      setProdError('Product name is required.');
      return;
    }
    if (paise === null || paise <= 0) {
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
            pricePaisePerUnit: paise,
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
            pricePaisePerUnit: paise,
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

  const toggleProductActive = async (p: ProductDTO) => {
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

  const confirmDeleteProduct = (p: ProductDTO) => {
    Alert.alert(
      'Delete Product',
      `Permanently delete "${p.name}" from the catalog? Past sales will stay intact.`,
      [
        { text: t('commonCancel'), style: 'cancel' },
        {
          text: t('deleteBtn'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await apiFetch(`/admin/products/${p.id}`, { method: 'DELETE' });
                showToast('Product deleted');
                await loadAll();
              } catch (err) {
                showToast(
                  err instanceof ApiError ? err.message : 'Could not delete product.',
                  'error',
                );
              }
            })();
          },
        },
      ],
    );
  };

  const openAddSale = (defaultDate?: string) => {
    const firstId = activeProducts[0]?.id ?? products[0]?.id ?? '';
    setEditingSale(null);
    setSaleDate(defaultDate ?? selectedDate ?? todayIst);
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
        return {
          productId: it.productId,
          mode: 'qty',
          value: String(it.quantity),
          overridePrice:
            prod && prod.pricePaisePerUnit !== it.unitPricePaise
              ? String(it.unitPricePaise / 100)
              : '',
        };
      }),
    );
    setSaleError(null);
    setSaleModalOpen(true);
  };

  const updateRow = (idx: number, patch: Partial<DraftSaleRow>) => {
    setDraftRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const addRow = () => {
    const fallbackId = activeProducts[0]?.id ?? products[0]?.id ?? '';
    setDraftRows((prev) => [
      ...prev,
      { productId: fallbackId, mode: 'qty', value: '', overridePrice: '' },
    ]);
  };

  const removeRow = (idx: number) => {
    setDraftRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleSaveSale = async () => {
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
      const overridePaise = row.overridePrice.trim()
        ? formatRupeeInputToPaise(row.overridePrice)
        : null;
      payloadItems.push({
        productId: row.productId,
        ...(row.mode === 'amount'
          ? { amountPaise: Math.round(val * 100) }
          : { quantity: val }),
        ...(overridePaise !== null && overridePaise > 0
          ? { unitPricePaiseOverride: overridePaise }
          : {}),
      });
    }

    setSavingSale(true);
    try {
      if (editingSale) {
        const res = await apiFetch<{ lowStockWarnings?: string[] }>(
          `/admin/product-sales/${editingSale.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ date: saleDate, paymentMethod, items: payloadItems }),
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
          body: JSON.stringify({ date: saleDate, paymentMethod, items: payloadItems }),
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

  const confirmDeleteSale = (sale: ProductSaleDTO) => {
    Alert.alert(
      t('productSaleDeleteTitle'),
      `${formatInr(sale.totalAmountPaise)} — ${t('productSaleDeleteMsg')}`,
      [
        { text: t('commonCancel'), style: 'cancel' },
        {
          text: t('deleteBtn'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await apiFetch(`/admin/product-sales/${sale.id}`, { method: 'DELETE' });
                showToast(t('productSaleDeletedMsg'));
                await loadAll();
                if (selectedDate) await loadDay(selectedDate);
              } catch (err) {
                showToast(
                  err instanceof ApiError ? err.message : 'Could not delete sale.',
                  'error',
                );
              }
            })();
          },
        },
      ],
    );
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
    <View style={styles.container}>
      {selectedDate ? (
        <View style={{ gap: spacing['gutter-sm'] }}>
          <View style={styles.splitRow}>
            <Pressable
              onPress={() => setSelectedDate(null)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, flex: 1 }}
            >
              <MaterialIcons name="arrow-back" size={20} color={colors.primary} />
              <Text style={textStyle('label-lg', lang, colors.primary)}>Back</Text>
            </Pressable>
            <PrimaryButton
              label={t('productSaleAddBtn')}
              icon="add"
              disabled={activeProducts.length === 0}
              onPress={() => openAddSale(selectedDate)}
            />
          </View>
          <Card>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {formatBusinessDate(selectedDate)}
            </Text>
            <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
              Total: {formatInr(selectedDayCashPaise + selectedDayUpiPaise)} ({dayItems.length} {dayItems.length === 1 ? 'bill' : 'bills'})
            </Text>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              Cash {formatInr(selectedDayCashPaise)} · UPI {formatInr(selectedDayUpiPaise)}
            </Text>
          </Card>
          {selectedDayByProduct.length > 0 ? (
            <Card>
              <Text style={textStyle('label-lg', lang, colors['on-surface'])}>By Product</Text>
              {selectedDayByProduct.map((bp) => (
                <Text key={bp.name} style={textStyle('body-md', lang, colors['on-surface-variant'])}>
                  {bp.name}: {bp.qty} {UNIT_LABELS[bp.unit]} · {formatInr(bp.amountPaise)}
                </Text>
              ))}
            </Card>
          ) : null}
          {dayLoading ? (
            <Card><Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>{t('commonLoading')}</Text></Card>
          ) : dayItems.length === 0 ? (
            <Card><EmptyState icon="shopping-bag" title={`No product sales on ${formatBusinessDate(selectedDate)}`} /></Card>
          ) : (
            dayItems.map((sale) => (
              <Card key={sale.id}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                      {formatInr(sale.totalAmountPaise)} · {sale.paymentMethod.toUpperCase()}
                    </Text>
                    <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                      {sale.items.map((it) => `${it.productName} (${it.quantity} ${UNIT_LABELS[it.unit]})`).join(', ')}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Pressable onPress={() => openEditSale(sale)} style={styles.iconBtn}>
                      <MaterialIcons name="edit" size={18} color={colors['on-surface-variant']} />
                    </Pressable>
                    <Pressable onPress={() => confirmDeleteSale(sale)} style={styles.iconBtn}>
                      <MaterialIcons name="delete-outline" size={18} color={colors.error} />
                    </Pressable>
                  </View>
                </View>
              </Card>
            ))
          )}
        </View>
      ) : (
        <>
      <View style={styles.splitRow}>
        <PrimaryButton
          label={t('productAddBtn')}
          variant="outline"
          icon="add-box"
          onPress={openAddProduct}
          style={{ flex: 1 }}
        />
        <PrimaryButton
          label={t('productSaleAddBtn')}
          icon="add"
          disabled={activeProducts.length === 0}
          onPress={() => openAddSale()}
          style={{ flex: 1 }}
        />
      </View>

      {error ? <Banner tone="error" text={error} /> : null}

      {/* Product Catalog */}
      <Card>
        <Text style={textStyle('title-md', lang, colors['on-surface'])}>
          {t('productsCatalogTitle')}
        </Text>
        {products.length === 0 ? (
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('productNoProductsYet')}
          </Text>
        ) : (
          products.map((p, idx) => (
            <View
              key={p.id}
              style={[
                styles.catalogRow,
                idx > 0 && styles.borderTop,
                !p.isActive && { opacity: 0.55 },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={textStyle('label-lg', lang, colors['on-surface'])}>{p.name}</Text>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {formatInr(p.pricePaisePerUnit)} / {UNIT_LABELS[p.unit]}
                </Text>
                {p.trackStock ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, flexWrap: 'wrap' }}>
                    <Text
                      style={textStyle(
                        'label-sm',
                        lang,
                        (p.stockQty ?? 0) <= (p.lowStockThreshold ?? 0)
                          ? colors.error
                          : colors['on-success-container'],
                      )}
                    >
                      {(p.stockQty ?? 0) <= (p.lowStockThreshold ?? 0) ? '⚠ Low: ' : 'Stock: '}
                      {p.stockQty ?? 0} {UNIT_LABELS[p.unit]}
                    </Text>
                    <Pressable
                      onPress={() => {
                        setRestockProduct(p);
                        setRestockQty('5');
                      }}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: colors.primary,
                      }}
                    >
                      <Text style={textStyle('label-sm', lang, colors.primary)}>+ Restock</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
              <Pressable onPress={() => openEditProduct(p)} style={styles.iconBtn}>
                <MaterialIcons name="edit" size={18} color={colors['on-surface-variant']} />
              </Pressable>
              <Pressable onPress={() => void toggleProductActive(p)} style={styles.hideBtn}>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {p.isActive ? t('productHideBtn') : t('productShowBtn')}
                </Text>
              </Pressable>
              <Pressable onPress={() => confirmDeleteProduct(p)} style={styles.iconBtn}>
                <MaterialIcons name="delete-outline" size={18} color={colors.error} />
              </Pressable>
            </View>
          ))
        )}
      </Card>

      {/* Today & Month summaries */}
      <View style={styles.splitRow}>
        <Card style={{ flex: 1 }}>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('productTodayTotal')}
          </Text>
          <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
            {loading ? '—' : formatInr(salesData?.todaySummary.totalAmountPaise ?? 0)}
          </Text>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('shopCashLabel')}: {formatInr(salesData?.todaySummary.cashPaise ?? 0)} ·{' '}
            {t('shopUpiLabel')}: {formatInr(salesData?.todaySummary.upiPaise ?? 0)}
          </Text>
        </Card>
        <Card variant="cream" style={{ flex: 1 }}>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('productMonthTotal')} ({formatMonthLabel(month)})
          </Text>
          <Text style={textStyle('headline-sm', lang, colors.primary)}>
            {loading ? '—' : formatInr(salesData?.monthSummary.totalAmountPaise ?? 0)}
          </Text>
          <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
            {t('shopCashLabel')}: {formatInr(salesData?.monthSummary.cashPaise ?? 0)} ·{' '}
            {t('shopUpiLabel')}: {formatInr(salesData?.monthSummary.upiPaise ?? 0)}
          </Text>
        </Card>
      </View>

      {/* Per-product breakdown */}
      {(salesData?.byProduct.length ?? 0) > 0 ? (
        <Card>
          <Text style={textStyle('title-md', lang, colors['on-surface'])}>
            {t('productBreakdownTitle')}
          </Text>
          {salesData!.byProduct.map((bp, idx) => (
            <View key={bp.productId} style={[styles.rowBetween, idx > 0 && styles.borderTop, { paddingVertical: 6 }]}>
              <View style={{ flex: 1 }}>
                <Text style={textStyle('label-md', lang, colors['on-surface'])}>{bp.productName}</Text>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {formatProductQty(bp.totalQuantity, bp.unit)}
                </Text>
              </View>
              <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
                {formatInr(bp.totalAmountPaise)}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      {/* Recent sales */}
      <Text style={textStyle('title-md', lang, colors['on-surface'])}>
        {t('shopRecordedEntriesTitle')} ({salesData?.total ?? 0})
      </Text>
      {loading ? (
        <Card>
          <Text style={textStyle('body-md', lang, colors['on-surface-variant'])}>
            {t('commonLoading')}
          </Text>
        </Card>
      ) : !salesData || salesData.items.length === 0 ? (
        <Card>
          <EmptyState icon="inventory-2" title={t('productNoSalesYet')} />
        </Card>
      ) : (
        salesData.items.map((sale) => (
          <Card key={sale.id}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.badgeRow}>
                  <Text style={textStyle('title-md', lang, colors.primary)}>
                    {formatInr(sale.totalAmountPaise)}
                  </Text>
                  <View
                    style={[
                      styles.methodBadge,
                      sale.paymentMethod === 'cash'
                        ? { backgroundColor: colors['success-container'] }
                        : { backgroundColor: colors['secondary-container'] },
                    ]}
                  >
                    <Text
                      style={textStyle(
                        'label-sm',
                        lang,
                        sale.paymentMethod === 'cash'
                          ? colors['on-success-container']
                          : colors['on-secondary-container'],
                      )}
                    >
                      {sale.paymentMethod === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}
                    </Text>
                  </View>
                </View>
                <Text style={textStyle('body-md', lang, colors['on-surface'])}>
                  {sale.items
                    .map((it) => `${it.productName} (${formatProductQty(it.quantity, it.unit)} · ${formatInr(it.amountPaise)})`)
                    .join(', ')}
                </Text>
                <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
                  {formatBusinessDate(sale.date)} · {formatIstTime(sale.createdAt)}
                </Text>
              </View>
              <View style={styles.iconActions}>
                <Pressable onPress={() => openEditSale(sale)} style={styles.iconBtn}>
                  <MaterialIcons name="edit" size={18} color={colors['on-surface-variant']} />
                </Pressable>
                <Pressable onPress={() => confirmDeleteSale(sale)} style={styles.iconBtn}>
                  <MaterialIcons name="delete-outline" size={18} color={colors.error} />
                </Pressable>
              </View>
            </View>
          </Card>
        ))
      )}

      <ShopMonthCalendar
        month={month}
        todayIst={todayIst}
        title="Product Sales Calendar"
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
      <Modal
        visible={Boolean(restockProduct)}
        transparent
        animationType="fade"
        onRequestClose={() => setRestockProduct(null)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 }}>
          <View style={{ backgroundColor: colors['surface-container-lowest'], borderRadius: 16, padding: 20, gap: 12 }}>
            <Text style={textStyle('title-lg', lang, colors['on-surface'])}>
              Restock {restockProduct?.name}
            </Text>
            <Text style={textStyle('label-sm', lang, colors['on-surface-variant'])}>
              Current: {restockProduct?.stockQty ?? 0}{' '}
              {restockProduct ? UNIT_LABELS[restockProduct.unit] : ''}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {[1, 5, 10, 20].map((n) => (
                <Pressable
                  key={n}
                  disabled={restocking}
                  onPress={() => void handleConfirmRestock(n)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: colors['secondary-container'],
                  }}
                >
                  <Text style={textStyle('label-sm', lang, colors['on-secondary-container'])}>
                    +{n} {restockProduct ? UNIT_LABELS[restockProduct.unit] : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextField
              label="Or add custom qty"
              value={restockQty}
              onChangeText={setRestockQty}
              keyboardType="decimal-pad"
            />
            <View style={styles.splitRow}>
              <PrimaryButton label="Cancel" variant="outline" onPress={() => setRestockProduct(null)} style={{ flex: 1 }} />
              <PrimaryButton
                label="Add Stock"
                loading={restocking}
                onPress={() => void handleConfirmRestock(Number(restockQty))}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Add / Edit Product Modal */}
      <Modal visible={productModalOpen} transparent animationType="slide" onRequestClose={() => setProductModalOpen(false)}>
        <KeyboardModalContainer>
          <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
            {editingProduct ? t('productEditTitle') : t('productAddBtn')}
          </Text>
          {prodError ? <Banner tone="error" text={prodError} /> : null}
          <TextField
            label={t('productNameLabel')}
            value={prodName}
            onChangeText={setProdName}
            placeholder={t('productNamePlaceholder')}
          />
          <Text style={textStyle('label-md', lang, colors['on-surface'])}>
            {t('productUnitLabel')}
          </Text>
          <View style={styles.unitRow}>
            {PRODUCT_UNITS.map((u) => {
              const active = prodUnit === u;
              return (
                <Pressable
                  key={u}
                  onPress={() => setProdUnit(u)}
                  style={[styles.unitChip, active && styles.unitChipActive]}
                >
                  <Text
                    style={textStyle(
                      'label-sm',
                      lang,
                      active ? colors['on-primary'] : colors['on-surface'],
                    )}
                  >
                    {UNIT_LABELS[u]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <TextField
            label={t('productPriceLabel')}
            value={prodPrice}
            onChangeText={setProdPrice}
            placeholder="e.g. 600"
            keyboardType="decimal-pad"
          />
          <Pressable
            onPress={() => setProdTrackStock((v) => !v)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}
          >
            <MaterialIcons
              name={prodTrackStock ? 'check-box' : 'check-box-outline-blank'}
              size={22}
              color={colors.primary}
            />
            <Text style={textStyle('label-md', lang, colors['on-surface'])}>
              Track Stock &amp; Low-Stock Alert
            </Text>
          </Pressable>
          {prodTrackStock ? (
            <View style={styles.splitRow}>
              <View style={{ flex: 1 }}>
                <TextField
                  label={`Stock (${UNIT_LABELS[prodUnit]})`}
                  value={prodStockQty}
                  onChangeText={setProdStockQty}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={{ flex: 1 }}>
                <TextField
                  label={`Alert at (${UNIT_LABELS[prodUnit]})`}
                  value={prodLowStock}
                  onChangeText={setProdLowStock}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>
          ) : null}
          <View style={styles.splitRow}>
            <PrimaryButton label={t('commonCancel')} variant="outline" onPress={() => setProductModalOpen(false)} style={{ flex: 1 }} />
            <PrimaryButton label={t('commonSubmit')} loading={savingProduct} onPress={() => void handleSaveProduct()} style={{ flex: 1 }} />
          </View>
        </KeyboardModalContainer>
      </Modal>

      {/* Add / Edit Sale Modal */}
      <Modal visible={saleModalOpen} transparent animationType="slide" onRequestClose={() => setSaleModalOpen(false)}>
        <KeyboardModalContainer>
          <View style={styles.rowBetween}>
            <Text style={textStyle('headline-sm', lang, colors['on-surface'])}>
              {editingSale ? t('productSaleEditTitle') : t('productSaleAddBtn')}
            </Text>
            <Pressable onPress={() => setSaleModalOpen(false)} style={styles.iconBtn}>
              <MaterialIcons name="close" size={22} color={colors['on-surface-variant']} />
            </Pressable>
          </View>

          {saleError ? <Banner tone="error" text={saleError} /> : null}

          <View style={styles.dateStepper}>
            <Pressable onPress={() => setSaleDate((prev) => shiftIstDate(prev, -1))} style={styles.iconBtn}>
              <MaterialIcons name="chevron-left" size={24} color={colors['on-surface']} />
            </Pressable>
            <Text style={textStyle('label-lg', lang, colors['on-surface'])}>
              {formatBusinessDate(saleDate)}
              {saleDate === todayIst ? ` (${t('farmerSupplyTodayBtn')})` : ''}
            </Text>
            <Pressable
              onPress={() =>
                setSaleDate((prev) => {
                  const next = shiftIstDate(prev, 1);
                  return next <= todayIst ? next : prev;
                })
              }
              disabled={saleDate >= todayIst}
              style={[styles.iconBtn, saleDate >= todayIst && { opacity: 0.35 }]}
            >
              <MaterialIcons name="chevron-right" size={24} color={colors['on-surface']} />
            </Pressable>
          </View>

          {draftRows.map((row, idx) => {
            const line = computeDraftLine(row, products);
            return (
              <View key={idx} style={styles.draftBox}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {products.map((p) => {
                    const active = row.productId === p.id;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => updateRow(idx, { productId: p.id, overridePrice: '' })}
                        style={[styles.unitChip, active && styles.unitChipActive]}
                      >
                        <Text style={textStyle('label-sm', lang, active ? colors['on-primary'] : colors['on-surface'])}>
                          {p.name} ({formatInr(p.pricePaisePerUnit)}/{UNIT_LABELS[p.unit]})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <View style={styles.splitRow}>
                  <Pressable
                    onPress={() => updateRow(idx, { mode: 'qty', value: '' })}
                    style={[styles.modeBtn, row.mode === 'qty' && styles.modeBtnActive]}
                  >
                    <Text style={textStyle('label-sm', lang, row.mode === 'qty' ? colors['on-primary'] : colors['on-surface'])}>
                      {t('productByQtyMode')}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => updateRow(idx, { mode: 'amount', value: '' })}
                    style={[styles.modeBtn, row.mode === 'amount' && styles.modeBtnActive]}
                  >
                    <Text style={textStyle('label-sm', lang, row.mode === 'amount' ? colors['on-primary'] : colors['on-surface'])}>
                      {t('productByAmountMode')}
                    </Text>
                  </Pressable>
                  {draftRows.length > 1 ? (
                    <Pressable onPress={() => removeRow(idx)} style={styles.iconBtn}>
                      <MaterialIcons name="delete-outline" size={20} color={colors.error} />
                    </Pressable>
                  ) : null}
                </View>

                <View style={styles.splitRow}>
                  <View style={{ flex: 1 }}>
                    <TextField
                      label={row.mode === 'amount' ? t('expenseAmountLabel') : line.unit ? UNIT_LABELS[line.unit] : 'Qty'}
                      value={row.value}
                      onChangeText={(v) => updateRow(idx, { value: v })}
                      placeholder={row.mode === 'amount' ? 'e.g. 200' : 'e.g. 0.5'}
                      keyboardType="decimal-pad"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <TextField
                      label="₹ override (opt)"
                      value={row.overridePrice}
                      onChangeText={(v) => updateRow(idx, { overridePrice: v })}
                      placeholder={line.unitPricePaise ? String(line.unitPricePaise / 100) : ''}
                      keyboardType="decimal-pad"
                    />
                  </View>
                </View>

                {line.amountPaise > 0 && line.unit ? (
                  <View style={styles.calcResult}>
                    <Text style={textStyle('label-md', lang, colors['on-success-container'])}>
                      {formatProductQty(line.qty, line.unit)}
                    </Text>
                    <Text style={textStyle('label-lg', lang, colors['on-success-container'])}>
                      {formatInr(line.amountPaise)}
                    </Text>
                  </View>
                ) : null}
              </View>
            );
          })}

          <PrimaryButton
            label={t('productAddAnotherItem')}
            variant="outline"
            icon="add"
            onPress={addRow}
          />

          <View style={styles.totalBox}>
            <Text style={textStyle('title-md', lang, colors['on-surface'])}>
              {t('productGrandTotalLabel')}
            </Text>
            <Text style={textStyle('headline-sm', lang, colors.primary)}>
              {formatInr(grandTotalPaise)}
            </Text>
          </View>

          <View style={styles.splitRow}>
            {SHOP_PAYMENT_METHODS.map((m) => {
              const active = paymentMethod === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => setPaymentMethod(m)}
                  style={[styles.choiceBtn, active && styles.choiceBtnActive]}
                >
                  <Text style={textStyle('label-lg', lang, active ? colors['on-primary'] : colors['on-surface'])}>
                    {m === 'cash' ? t('shopCashLabel') : t('shopUpiLabel')}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.splitRow}>
            <PrimaryButton label={t('commonCancel')} variant="outline" onPress={() => setSaleModalOpen(false)} style={{ flex: 1 }} />
            <PrimaryButton label={t('commonSubmit')} loading={savingSale} disabled={grandTotalPaise <= 0} onPress={() => void handleSaveSale()} style={{ flex: 1 }} />
          </View>
        </KeyboardModalContainer>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing['gutter-sm'] },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing['gutter-sm'],
  },
  splitRow: { flexDirection: 'row', gap: spacing['gutter-sm'], alignItems: 'center' },
  catalogRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  borderTop: { borderTopWidth: 1, borderTopColor: colors['outline-variant'] },
  hideBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  methodBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: borderRadius.full },
  iconActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  unitChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: borderRadius.full,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
  },
  unitChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dateStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-lowest'],
    minHeight: touchTargetMin,
    paddingHorizontal: 4,
  },
  draftBox: {
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    backgroundColor: colors['surface-container-low'],
    padding: 10,
    gap: 8,
  },
  modeBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  calcResult: {
    borderRadius: borderRadius.md,
    backgroundColor: colors['success-container'],
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalBox: {
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container'],
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  choiceBtn: {
    flex: 1,
    minHeight: touchTargetMin,
    borderRadius: borderRadius.md,
    backgroundColor: colors['surface-container'],
    borderWidth: 1,
    borderColor: colors['outline-variant'],
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceBtnActive: { backgroundColor: colors.primary, borderColor: colors.primary },
});
