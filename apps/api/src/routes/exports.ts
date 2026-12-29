import { Router } from 'express';
import {
  EXPORT_RESOURCES,
  MONTH_REGEX,
  type ExportResource,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { BillModel } from '../models/Bill.js';
import { CustomerMilkEntryModel } from '../models/CustomerMilkEntry.js';
import { CustomerPaymentModel } from '../models/CustomerPayment.js';
import { ExpenseModel } from '../models/Expense.js';
import { ProductSaleModel } from '../models/ProductSale.js';
import { ShopSaleModel } from '../models/ShopSale.js';
import { UserModel } from '../models/User.js';
import { buildCsvDocument } from '../utils/csv.js';

export const exportsRouter = Router();

exportsRouter.use('/admin/exports', requireAuth, requireRole('admin'));

function isExportResource(val: string): val is ExportResource {
  return (EXPORT_RESOURCES as readonly string[]).includes(val);
}

// GET /admin/exports/:resource?format=csv&month=YYYY-MM
exportsRouter.get('/admin/exports/:resource', async (req, res, next) => {
  try {
    const resource = String(req.params.resource ?? '');
    if (!isExportResource(resource)) {
      throw new HttpError(
        400,
        `Unknown export resource. Use one of: ${EXPORT_RESOURCES.join(', ')}`,
        { code: 'INVALID_EXPORT_RESOURCE' },
      );
    }

    const format = String(req.query.format ?? 'csv').toLowerCase();
    if (format !== 'csv') {
      throw new HttpError(400, 'Only CSV export format is supported right now.', {
        code: 'UNSUPPORTED_FORMAT',
      });
    }

    const rawMonth = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const monthFilter = rawMonth.length > 0 ? rawMonth : null;
    if (monthFilter && !MONTH_REGEX.test(monthFilter)) {
      throw new HttpError(400, 'month must be in YYYY-MM format', { code: 'INVALID_MONTH' });
    }

    let csv = '';
    const fileSuffix = monthFilter ? `-${monthFilter}` : '-all';
    const filename = `raithupaladairy-${resource}${fileSuffix}.csv`;

    if (resource === 'customers') {
      const users = await UserModel.find({ role: 'customer' })
        .select('name phone email emailVerified isActive preferredLanguage createdAt')
        .sort({ name: 1 })
        .lean()
        .exec();

      csv = buildCsvDocument(
        ['ID', 'Name', 'Phone', 'Email', 'Email Verified', 'Active', 'Language', 'Created At'],
        users.map((u) => [
          u._id.toString(),
          u.name,
          u.phone,
          u.email ?? '',
          u.emailVerified ? 'Yes' : 'No',
          u.isActive ? 'Active' : 'Deactivated',
          u.preferredLanguage,
          u.createdAt.toISOString(),
        ]),
      );
    } else if (resource === 'milk-entries') {
      const query = monthFilter ? { month: monthFilter } : {};
      const entries = await CustomerMilkEntryModel.find(query)
        .sort({ date: -1, session: 1 })
        .lean()
        .exec();
      const customerIds = [...new Set(entries.map((e) => e.customerId.toString()))];
      const users = await UserModel.find({ _id: { $in: customerIds } })
        .select('name phone')
        .lean()
        .exec();
      const userMap = new Map(users.map((u) => [u._id.toString(), u]));

      csv = buildCsvDocument(
        ['Date', 'Month', 'Session', 'Customer Name', 'Phone', 'Quantity (mL)', 'Quantity (L)'],
        entries.map((e) => {
          const u = userMap.get(e.customerId.toString());
          return [
            e.date,
            e.month,
            e.session,
            u?.name ?? 'Unknown',
            u?.phone ?? '',
            e.quantityMl,
            (e.quantityMl / 1000).toFixed(3),
          ];
        }),
      );
    } else if (resource === 'bills') {
      const query = monthFilter ? { month: monthFilter } : {};
      const bills = await BillModel.find(query).sort({ month: -1 }).lean().exec();
      const customerIds = [...new Set(bills.map((b) => b.customerId.toString()))];
      const users = await UserModel.find({ _id: { $in: customerIds } })
        .select('name phone')
        .lean()
        .exec();
      const userMap = new Map(users.map((u) => [u._id.toString(), u]));

      csv = buildCsvDocument(
        [
          'Month',
          'Customer Name',
          'Phone',
          'Total (mL)',
          'Price Paise/L',
          'Milk Charges (INR)',
          'Previous Due (INR)',
          'Advance Applied (INR)',
          'Final Amount (INR)',
          'Generated At',
        ],
        bills.map((b) => {
          const u = userMap.get(b.customerId.toString());
          return [
            b.month,
            u?.name ?? 'Unknown',
            u?.phone ?? '',
            b.totalMl,
            b.priceSnapshotPaise,
            (b.milkChargesPaise / 100).toFixed(2),
            (b.previousDuePaise / 100).toFixed(2),
            (b.advanceAppliedPaise / 100).toFixed(2),
            (b.finalAmountPaise / 100).toFixed(2),
            b.generatedAt.toISOString(),
          ];
        }),
      );
    } else if (resource === 'shop-sales') {
      const query = monthFilter ? { month: monthFilter } : {};
      const sales = await ShopSaleModel.find(query)
        .sort({ date: -1, createdAt: -1 })
        .lean()
        .exec();

      csv = buildCsvDocument(
        ['Date', 'Month', 'Session', 'Quantity (mL)', 'Quantity (L)', 'Price/L (INR)', 'Amount (INR)', 'Payment Method', 'Recorded At'],
        sales.map((s) => [
          s.date,
          s.month,
          s.session,
          s.quantityMl,
          (s.quantityMl / 1000).toFixed(3),
          (s.pricePaisePerLitre / 100).toFixed(2),
          (s.amountPaise / 100).toFixed(2),
          s.paymentMethod.toUpperCase(),
          new Date(s.createdAt).toISOString(),
        ]),
      );
    } else if (resource === 'product-sales') {
      const query = monthFilter ? { month: monthFilter } : {};
      const sales = await ProductSaleModel.find(query)
        .sort({ date: -1, createdAt: -1 })
        .lean()
        .exec();

      const rows: (string | number)[][] = [];
      for (const s of sales) {
        for (const it of s.items) {
          rows.push([
            s.date,
            s.month,
            it.productName,
            it.unit,
            it.quantity,
            (it.unitPricePaise / 100).toFixed(2),
            (it.amountPaise / 100).toFixed(2),
            s.paymentMethod.toUpperCase(),
            (s.totalAmountPaise / 100).toFixed(2),
            new Date(s.createdAt).toISOString(),
          ]);
        }
      }
      csv = buildCsvDocument(
        [
          'Date',
          'Month',
          'Product',
          'Unit',
          'Quantity',
          'Unit Price (INR)',
          'Line Amount (INR)',
          'Payment Method',
          'Bill Total (INR)',
          'Recorded At',
        ],
        rows,
      );
    } else if (resource === 'expenses') {
      const query = monthFilter ? { month: monthFilter } : {};
      const expenses = await ExpenseModel.find(query)
        .sort({ date: -1, createdAt: -1 })
        .lean()
        .exec();

      csv = buildCsvDocument(
        ['Date', 'Month', 'Place', 'Title', 'Amount (INR)', 'Payment Method', 'Description', 'Recorded At'],
        expenses.map((e) => [
          e.date,
          e.month,
          e.category,
          e.title,
          (e.amountPaise / 100).toFixed(2),
          e.paymentMethod.toUpperCase(),
          e.description ?? '',
          new Date(e.createdAt).toISOString(),
        ]),
      );
    } else {
      const query = monthFilter ? { billMonth: monthFilter } : {};
      const payments = await CustomerPaymentModel.find(query)
        .sort({ paidOn: -1 })
        .lean()
        .exec();
      const customerIds = [...new Set(payments.map((p) => p.customerId.toString()))];
      const users = await UserModel.find({ _id: { $in: customerIds } })
        .select('name phone')
        .lean()
        .exec();
      const userMap = new Map(users.map((u) => [u._id.toString(), u]));

      csv = buildCsvDocument(
        [
          'Paid On',
          'Bill Month',
          'Receipt Number',
          'Customer Name',
          'Phone',
          'Amount (INR)',
          'Method',
          'Reference',
        ],
        payments.map((p) => {
          const u = userMap.get(p.customerId.toString());
          return [
            p.paidOn,
            p.billMonth,
            p.receiptNumber,
            u?.name ?? 'Unknown',
            u?.phone ?? '',
            (p.amountPaise / 100).toFixed(2),
            p.method,
            p.reference ?? '',
          ];
        }),
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(csv);
  } catch (err) {
    next(err);
  }
});
