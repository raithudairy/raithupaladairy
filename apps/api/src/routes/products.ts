import { Router } from 'express';
import mongoose, { type Types } from 'mongoose';
import {
  createProductSaleSchema,
  createProductSchema,
  getIstDate,
  getIstMonth,
  isFutureIstDate,
  productSalesQuerySchema,
  updateProductSaleSchema,
  updateProductSchema,
  type CreateProductInput,
  type CreateProductSaleInput,
  type ProductBreakdownItem,
  type ProductDTO,
  type ProductSaleDTO,
  type ProductSaleItemInput,
  type ProductSalesDaySummary,
  type ProductSalesPeriodSummary,
  type ProductSalesQuery,
  type ProductSalesResponse,
  type UpdateProductInput,
  type UpdateProductSaleInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { ProductModel, type IProduct } from '../models/Product.js';
import {
  ProductSaleModel,
  type IProductSale,
  type IProductSaleItem,
} from '../models/ProductSale.js';
import { fetchActorNameMap, toActorRef } from '../utils/actors.js';

export const productsRouter = Router();

productsRouter.use('/admin/products', requireAuth, requireRole('admin'));
productsRouter.use('/admin/product-sales', requireAuth, requireRole('admin'));

function toProductDto(doc: IProduct & { _id: Types.ObjectId }): ProductDTO {
  return {
    id: doc._id.toString(),
    name: doc.name,
    unit: doc.unit,
    pricePaisePerUnit: doc.pricePaisePerUnit,
    isActive: doc.isActive,
    trackStock: Boolean(doc.trackStock),
    stockQty: doc.stockQty ?? 0,
    lowStockThreshold: doc.lowStockThreshold ?? 0,
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

async function applyStockDelta(
  items: IProductSaleItem[],
  direction: -1 | 1,
): Promise<string[]> {
  const warnings: string[] = [];
  for (const it of items) {
    const prod = await ProductModel.findById(it.productId).exec();
    if (!prod || !prod.trackStock) continue;
    const nextQty = Number((prod.stockQty + direction * it.quantity).toFixed(4));
    if (direction === -1 && nextQty < 0) {
      warnings.push(`${prod.name} went below 0 stock (was ${prod.stockQty} ${prod.unit}).`);
    } else if (direction === -1 && nextQty <= (prod.lowStockThreshold ?? 0)) {
      warnings.push(`${prod.name} is low on stock (${nextQty} ${prod.unit} left).`);
    }
    prod.stockQty = Math.max(0, nextQty);
    await prod.save();
  }
  return warnings;
}

function toSaleDto(
  doc: IProductSale & { _id: Types.ObjectId },
  actorMap: Map<string, string>,
): ProductSaleDTO {
  return {
    id: doc._id.toString(),
    date: doc.date,
    month: doc.month,
    paymentMethod: doc.paymentMethod,
    items: doc.items.map((it) => ({
      productId: it.productId.toString(),
      productName: it.productName,
      unit: it.unit,
      unitPricePaise: it.unitPricePaise,
      quantity: it.quantity,
      amountPaise: it.amountPaise,
    })),
    totalAmountPaise: doc.totalAmountPaise,
    recordedBy: toActorRef(doc.recordedBy, actorMap),
    updatedBy: toActorRef(doc.updatedBy, actorMap),
    createdAt: new Date(doc.createdAt).toISOString(),
    updatedAt: new Date(doc.updatedAt).toISOString(),
  };
}

function emptyPeriodSummary(): ProductSalesPeriodSummary {
  return { totalAmountPaise: 0, cashPaise: 0, upiPaise: 0, billCount: 0 };
}

async function resolveSaleItems(
  itemInputs: ProductSaleItemInput[],
): Promise<{ items: IProductSaleItem[]; totalAmountPaise: number }> {
  const uniqueIds = Array.from(new Set(itemInputs.map((i) => i.productId)));
  const productDocs = await ProductModel.find({ _id: { $in: uniqueIds } })
    .lean<Array<IProduct & { _id: Types.ObjectId }>>()
    .exec();
  const productMap = new Map(productDocs.map((p) => [p._id.toString(), p]));

  const items: IProductSaleItem[] = [];
  let totalAmountPaise = 0;

  for (const input of itemInputs) {
    const product = productMap.get(input.productId);
    if (!product) {
      throw new HttpError(404, 'One of the selected products was not found.', {
        code: 'PRODUCT_NOT_FOUND',
      });
    }

    const unitPricePaise = input.unitPricePaiseOverride ?? product.pricePaisePerUnit;
    let quantity: number;
    let amountPaise: number;

    if (input.amountPaise !== undefined) {
      // By ₹ Amount mode: keep exact rupee amount customer requested and derive quantity
      amountPaise = input.amountPaise;
      quantity = Number((amountPaise / unitPricePaise).toFixed(4));
      if (quantity <= 0) {
        throw new HttpError(400, `Amount is too small for ${product.name}.`);
      }
    } else if (input.quantity !== undefined) {
      quantity = Number(input.quantity.toFixed(4));
      amountPaise = Math.round(quantity * unitPricePaise);
      if (amountPaise <= 0) {
        throw new HttpError(400, `Quantity is too small for ${product.name}.`);
      }
    } else {
      throw new HttpError(400, 'Provide quantity or amount for each item.');
    }

    items.push({
      productId: product._id,
      productName: product.name,
      unit: product.unit,
      unitPricePaise,
      quantity,
      amountPaise,
    });
    totalAmountPaise += amountPaise;
  }

  return { items, totalAmountPaise };
}

// GET /admin/products
productsRouter.get('/admin/products', async (_req, res, next) => {
  try {
    const docs = await ProductModel.find({})
      .sort({ isActive: -1, name: 1 })
      .lean<Array<IProduct & { _id: Types.ObjectId }>>()
      .exec();
    res.status(200).json({ products: docs.map(toProductDto) });
  } catch (err) {
    next(err);
  }
});

// POST /admin/products
productsRouter.post(
  '/admin/products',
  validateBody(createProductSchema),
  async (req, res, next) => {
    try {
      const body = req.body as CreateProductInput;
      const created = await ProductModel.create({
        name: body.name.trim(),
        unit: body.unit,
        pricePaisePerUnit: body.pricePaisePerUnit,
        isActive: true,
        trackStock: body.trackStock ?? false,
        stockQty: body.stockQty ?? 0,
        lowStockThreshold: body.lowStockThreshold ?? 0,
        createdBy: req.user!._id,
        updatedBy: null,
      });
      res.status(201).json({ product: toProductDto(created.toObject()) });
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /admin/products/:id
productsRouter.patch(
  '/admin/products/:id',
  validateBody(updateProductSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id ?? '');
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(400, 'Invalid product ID');
      }
      const existing = await ProductModel.findById(id).exec();
      if (!existing) {
        throw new HttpError(404, 'Product not found');
      }

      const body = req.body as UpdateProductInput;
      if (body.name !== undefined) existing.name = body.name.trim();
      if (body.unit !== undefined) existing.unit = body.unit;
      if (body.pricePaisePerUnit !== undefined) {
        existing.pricePaisePerUnit = body.pricePaisePerUnit;
      }
      if (body.isActive !== undefined) existing.isActive = body.isActive;
      if (body.trackStock !== undefined) existing.trackStock = body.trackStock;
      if (body.stockQty !== undefined) existing.stockQty = Number(body.stockQty.toFixed(4));
      if (body.lowStockThreshold !== undefined) {
        existing.lowStockThreshold = Number(body.lowStockThreshold.toFixed(4));
      }
      existing.updatedBy = req.user!._id;
      await existing.save();

      res.status(200).json({ product: toProductDto(existing.toObject()) });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/products/:id — Permanently remove product from catalog (past sales retain snapshots)
productsRouter.delete('/admin/products/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id ?? '');
    if (!mongoose.isValidObjectId(id)) {
      throw new HttpError(400, 'Invalid product ID');
    }
    const deleted = await ProductModel.findByIdAndDelete(id).exec();
    if (!deleted) {
      throw new HttpError(404, 'Product not found');
    }
    res.status(200).json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

// GET /admin/product-sales?month=YYYY-MM&page=1&limit=50
productsRouter.get(
  '/admin/product-sales',
  validateQuery(productSalesQuerySchema),
  async (req, res, next) => {
    try {
      const todayIst = getIstDate();
      const q = req.query as unknown as ProductSalesQuery;
      const month = q.month ?? getIstMonth();
      const skip = (q.page - 1) * q.limit;
      const listFilter: Record<string, unknown> = { month };
      if (q.date) listFilter.date = q.date;

      const [todayRows, monthRows, pageDocs, total] = await Promise.all([
        ProductSaleModel.find({ date: todayIst })
          .select('totalAmountPaise paymentMethod')
          .lean<Array<{ totalAmountPaise: number; paymentMethod: 'cash' | 'upi' }>>()
          .exec(),
        ProductSaleModel.find({ month })
          .select('date totalAmountPaise paymentMethod items')
          .lean<
            Array<{
              date: string;
              totalAmountPaise: number;
              paymentMethod: 'cash' | 'upi';
              items: IProductSaleItem[];
            }>
          >()
          .exec(),
        ProductSaleModel.find(listFilter)
          .sort({ date: -1, createdAt: -1 })
          .skip(skip)
          .limit(q.limit)
          .lean<Array<IProductSale & { _id: Types.ObjectId }>>()
          .exec(),
        ProductSaleModel.countDocuments(listFilter).exec(),
      ]);

      const todaySummary = emptyPeriodSummary();
      for (const r of todayRows) {
        todaySummary.totalAmountPaise += r.totalAmountPaise;
        todaySummary.billCount += 1;
        if (r.paymentMethod === 'cash') todaySummary.cashPaise += r.totalAmountPaise;
        else todaySummary.upiPaise += r.totalAmountPaise;
      }

      const monthSummary = emptyPeriodSummary();
      const byProductMap = new Map<string, ProductBreakdownItem>();
      const byDayMap = new Map<string, ProductSalesDaySummary>();
      for (const r of monthRows) {
        monthSummary.totalAmountPaise += r.totalAmountPaise;
        monthSummary.billCount += 1;
        if (r.paymentMethod === 'cash') monthSummary.cashPaise += r.totalAmountPaise;
        else monthSummary.upiPaise += r.totalAmountPaise;

        const dCur = byDayMap.get(r.date) ?? {
          date: r.date,
          totalAmountPaise: 0,
          cashPaise: 0,
          upiPaise: 0,
          billCount: 0,
        };
        dCur.totalAmountPaise += r.totalAmountPaise;
        dCur.billCount += 1;
        if (r.paymentMethod === 'cash') dCur.cashPaise += r.totalAmountPaise;
        else dCur.upiPaise += r.totalAmountPaise;
        byDayMap.set(r.date, dCur);

        for (const it of r.items) {
          const key = it.productId.toString();
          const cur = byProductMap.get(key) ?? {
            productId: key,
            productName: it.productName,
            unit: it.unit,
            totalQuantity: 0,
            totalAmountPaise: 0,
            itemCount: 0,
          };
          cur.totalQuantity = Number((cur.totalQuantity + it.quantity).toFixed(4));
          cur.totalAmountPaise += it.amountPaise;
          cur.itemCount += 1;
          byProductMap.set(key, cur);
        }
      }

      const byDay = Array.from(byDayMap.values()).sort((a, b) => a.date.localeCompare(b.date));
      const byProduct = Array.from(byProductMap.values()).sort(
        (a, b) => b.totalAmountPaise - a.totalAmountPaise,
      );

      const actorIds: Array<Types.ObjectId | null | undefined> = [];
      for (const d of pageDocs) actorIds.push(d.recordedBy, d.updatedBy);
      const actorMap = await fetchActorNameMap(actorIds);

      const response: ProductSalesResponse = {
        todayIst,
        month,
        todaySummary,
        monthSummary,
        byDay,
        byProduct,
        items: pageDocs.map((d) => toSaleDto(d, actorMap)),
        total,
        page: q.page,
        limit: q.limit,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/product-sales
productsRouter.post(
  '/admin/product-sales',
  validateBody(createProductSaleSchema),
  async (req, res, next) => {
    try {
      const body = req.body as CreateProductSaleInput;
      const date = body.date ?? getIstDate();
      if (isFutureIstDate(date)) {
        throw new HttpError(400, 'Cannot record product sales for a future date.', {
          code: 'FUTURE_DATE_FORBIDDEN',
        });
      }

      const { items, totalAmountPaise } = await resolveSaleItems(body.items);
      const created = await ProductSaleModel.create({
        date,
        month: date.slice(0, 7),
        paymentMethod: body.paymentMethod,
        items,
        totalAmountPaise,
        recordedBy: req.user!._id,
        updatedBy: null,
      });
      const lowStockWarnings = await applyStockDelta(items, -1);

      const actorMap = await fetchActorNameMap([created.recordedBy]);
      res.status(201).json({ ...toSaleDto(created.toObject(), actorMap), lowStockWarnings });
    } catch (err) {
      next(err);
    }
  },
);

// PATCH /admin/product-sales/:id
productsRouter.patch(
  '/admin/product-sales/:id',
  validateBody(updateProductSaleSchema),
  async (req, res, next) => {
    try {
      const id = String(req.params.id ?? '');
      if (!mongoose.isValidObjectId(id)) {
        throw new HttpError(400, 'Invalid product sale ID');
      }
      const existing = await ProductSaleModel.findById(id).exec();
      if (!existing) {
        throw new HttpError(404, 'Product sale not found');
      }

      const body = req.body as UpdateProductSaleInput;
      if (body.date !== undefined) {
        if (isFutureIstDate(body.date)) {
          throw new HttpError(400, 'Cannot set a product sale to a future date.', {
            code: 'FUTURE_DATE_FORBIDDEN',
          });
        }
        existing.date = body.date;
        existing.month = body.date.slice(0, 7);
      }
      if (body.paymentMethod !== undefined) {
        existing.paymentMethod = body.paymentMethod;
      }
      let lowStockWarnings: string[] = [];
      if (body.items !== undefined) {
        const previousItems = existing.items.map((it) => ({ ...it }));
        const resolved = await resolveSaleItems(body.items);
        await applyStockDelta(previousItems, 1);
        lowStockWarnings = await applyStockDelta(resolved.items, -1);
        existing.items = resolved.items;
        existing.totalAmountPaise = resolved.totalAmountPaise;
      }
      existing.updatedBy = req.user!._id;
      await existing.save();

      const actorMap = await fetchActorNameMap([existing.recordedBy, existing.updatedBy]);
      res.status(200).json({ ...toSaleDto(existing.toObject(), actorMap), lowStockWarnings });
    } catch (err) {
      next(err);
    }
  },
);

// DELETE /admin/product-sales/:id
productsRouter.delete('/admin/product-sales/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id ?? '');
    if (!mongoose.isValidObjectId(id)) {
      throw new HttpError(400, 'Invalid product sale ID');
    }
    const deleted = await ProductSaleModel.findByIdAndDelete(id).exec();
    if (!deleted) {
      throw new HttpError(404, 'Product sale not found');
    }
    await applyStockDelta(deleted.items, 1);
    res.status(200).json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});
