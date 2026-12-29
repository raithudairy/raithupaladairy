import { Router } from 'express';
import mongoose, { type QueryFilter, type Types } from 'mongoose';
import {
  MANAGEABLE_ROLES,
  adminCreatePersonSchema,
  adminDeactivateSchema,
  adminPeopleQuerySchema,
  adminResetPasswordSchema,
  adminUpdatePersonSchema,
  computeMilkAmountPaise,
  extractPhoneDigits,
  getIstDate,
  getIstMonth,
  monthQuerySchema,
  objectIdSchema,
  type AdminCreatePersonInput,
  type AdminDeactivateInput,
  type AdminPeopleListResponse,
  type AdminPeopleQuery,
  type AdminResetPasswordInput,
  type AdminUpdatePersonInput,
  type BulkCustomersOverviewResponse,
  type ManageableRole,
  type ResetPasswordResponse,
  type WorkerType,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { BillModel } from '../models/Bill.js';
import { BuffaloWorkerSalaryModel } from '../models/BuffaloWorkerSalary.js';
import { CustomerLedgerModel } from '../models/CustomerLedger.js';
import { CustomerMilkEntryModel } from '../models/CustomerMilkEntry.js';
import { CustomerPaymentModel } from '../models/CustomerPayment.js';
import { EmailQueueModel } from '../models/EmailQueue.js';
import { FinancialAuditLogModel } from '../models/FinancialAuditLog.js';
import { LoginLockoutModel } from '../models/LoginLockout.js';
import { NotificationModel } from '../models/Notification.js';
import { OtpCodeModel } from '../models/OtpCode.js';
import { PushTokenModel } from '../models/PushToken.js';
import { RefreshTokenModel } from '../models/RefreshToken.js';
import { UserModel, type IUser } from '../models/User.js';
import { WageModel } from '../models/Wage.js';
import { WorkerProfileModel } from '../models/WorkerProfile.js';
import { generateTemporaryPassword, hashPassword } from '../utils/auth.js';
import { toPersonSummary, type UserLean } from '../utils/dto.js';

export const adminPeopleRouter = Router();

adminPeopleRouter.use(requireAuth, requireRole('admin'));

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function buildActorMap(users: UserLean[]): Promise<Map<string, string>> {
  const ids = new Set<string>();
  for (const u of users) {
    if (u.createdBy) ids.add(u.createdBy.toString());
    if (u.updatedBy) ids.add(u.updatedBy.toString());
    if (u.deactivatedBy) ids.add(u.deactivatedBy.toString());
  }
  if (ids.size === 0) return new Map();

  const actors = await UserModel.find({ _id: { $in: Array.from(ids) } })
    .select('_id name')
    .lean<{ _id: Types.ObjectId; name: string }[]>()
    .exec();

  const map = new Map<string, string>();
  for (const a of actors) {
    map.set(a._id.toString(), a.name);
  }
  return map;
}

async function getLatestWagesMap(userIds: Types.ObjectId[]): Promise<Map<string, number>> {
  if (userIds.length === 0) return new Map();
  const rows = await WageModel.aggregate<{ _id: Types.ObjectId; dailyWagePaise: number }>([
    { $match: { workerId: { $in: userIds } } },
    { $sort: { effectiveFrom: -1 } },
    { $group: { _id: '$workerId', dailyWagePaise: { $first: '$dailyWagePaise' } } },
  ]).exec();
  return new Map(rows.map((r) => [r._id.toString(), r.dailyWagePaise]));
}

async function getLatestSalariesMap(userIds: Types.ObjectId[]): Promise<Map<string, number>> {
  if (userIds.length === 0) return new Map();
  const rows = await BuffaloWorkerSalaryModel.aggregate<{
    _id: Types.ObjectId;
    monthlySalaryPaise: number;
  }>([
    { $match: { workerId: { $in: userIds } } },
    { $sort: { effectiveFromMonth: -1 } },
    { $group: { _id: '$workerId', monthlySalaryPaise: { $first: '$monthlySalaryPaise' } } },
  ]).exec();
  return new Map(rows.map((r) => [r._id.toString(), r.monthlySalaryPaise]));
}

async function hydratePerson(user: UserLean) {
  const actorMap = await buildActorMap([user]);
  let dailyWagePaise: number | null = null;
  let monthlySalaryPaise: number | null = null;

  if (user.role === 'grazing') {
    const latest = await WageModel.findOne({ workerId: user._id })
      .sort({ effectiveFrom: -1 })
      .lean()
      .exec();
    dailyWagePaise = latest?.dailyWagePaise ?? null;
  } else if (user.role === 'buffalo') {
    const latest = await BuffaloWorkerSalaryModel.findOne({ workerId: user._id })
      .sort({ effectiveFromMonth: -1 })
      .lean()
      .exec();
    monthlySalaryPaise = latest?.monthlySalaryPaise ?? null;
  }

  return toPersonSummary(user, actorMap, { dailyWagePaise, monthlySalaryPaise });
}

function parseUserIdOrThrow(raw: unknown): Types.ObjectId {
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'Invalid user ID', { code: 'INVALID_ID' });
  }
  const check = objectIdSchema.safeParse(raw);
  if (!check.success) {
    throw new HttpError(400, 'Invalid user ID', { code: 'INVALID_ID' });
  }
  return new mongoose.Types.ObjectId(raw);
}

// GET /admin/people?role=...&status=active|deactivated|all&q=...&page=1&limit=20
adminPeopleRouter.get(
  '/',
  validateQuery(adminPeopleQuerySchema),
  async (req, res, next) => {
    try {
      const { role, customerType, status, q, page, limit } =
        req.query as unknown as AdminPeopleQuery;

      const filter: QueryFilter<IUser> = { role };
      if (role === 'customer') {
        if (customerType === 'bulk') {
          filter.customerType = 'bulk';
        } else if (customerType === 'regular') {
          filter.customerType = { $ne: 'bulk' };
        }
      }
      if (status === 'active') filter.isActive = true;
      if (status === 'deactivated') filter.isActive = false;

      if (q) {
        const escaped = escapeRegex(q);
        const digits = extractPhoneDigits(q);
        const orClauses: QueryFilter<IUser>[] = [
          { name: { $regex: escaped, $options: 'i' } },
          { phone: { $regex: escaped, $options: 'i' } },
          { customerCode: { $regex: escaped, $options: 'i' } },
        ];
        if (digits.length > 0) {
          orClauses.push({ phone: { $regex: digits } });
        }
        filter.$or = orClauses;
      }

      const countMatch: QueryFilter<IUser> = {
        role: { $in: [...MANAGEABLE_ROLES] },
      };
      if (status === 'active') countMatch.isActive = true;
      if (status === 'deactivated') countMatch.isActive = false;

      const bulkCountFilter: QueryFilter<IUser> = {
        role: 'customer',
        customerType: 'bulk',
      };
      if (status === 'active') bulkCountFilter.isActive = true;
      if (status === 'deactivated') bulkCountFilter.isActive = false;

      const [items, total, roleAgg, bulkCustomerCount] = await Promise.all([
        role === 'customer'
          ? UserModel.aggregate<UserLean>([
              { $match: filter },
              {
                $addFields: {
                  scheduleRank: {
                    $switch: {
                      branches: [
                        { case: { $eq: ['$deliverySchedule', 'morning'] }, then: 1 },
                        { case: { $eq: ['$deliverySchedule', 'evening'] }, then: 2 },
                        { case: { $eq: ['$deliverySchedule', 'both'] }, then: 3 },
                      ],
                      default: 0, // Unassigned at top for Admin
                    },
                  },
                  hasCodeRank: {
                    $cond: [
                      {
                        $and: [
                          { $ne: ['$customerCode', null] },
                          { $ne: ['$customerCode', ''] },
                        ],
                      },
                      0,
                      1,
                    ],
                  },
                },
              },
              { $sort: { isActive: -1, scheduleRank: 1, hasCodeRank: 1, customerCode: 1, name: 1 } },
              { $skip: (page - 1) * limit },
              { $limit: limit },
            ])
              .collation({ locale: 'en', numericOrdering: true })
              .exec()
          : UserModel.find(filter)
              .sort({ isActive: -1, name: 1 })
              .skip((page - 1) * limit)
              .limit(limit)
              .lean<UserLean[]>()
              .exec(),
        UserModel.countDocuments(filter).exec(),
        UserModel.aggregate<{ _id: ManageableRole; count: number }>([
          { $match: countMatch },
          { $group: { _id: '$role', count: { $sum: 1 } } },
        ]).exec(),
        UserModel.countDocuments(bulkCountFilter).exec(),
      ]);

      const counts: Record<ManageableRole, number> = {
        customer: 0,
        delivery: 0,
        grazing: 0,
        farmer: 0,
        buffalo: 0,
      };
      for (const row of roleAgg) {
        if (row._id in counts) {
          counts[row._id] = row.count;
        }
      }
      // Keep counts.customer as Regular customers only so Farm & Shop count separately
      counts.customer = Math.max(0, counts.customer - bulkCustomerCount);

      const actorMap = await buildActorMap(items);
      const grazingIds = items.filter((u) => u.role === 'grazing').map((u) => u._id);
      const buffaloIds = items.filter((u) => u.role === 'buffalo').map((u) => u._id);
      const [wagesMap, salariesMap] = await Promise.all([
        getLatestWagesMap(grazingIds),
        getLatestSalariesMap(buffaloIds),
      ]);

      const response: AdminPeopleListResponse = {
        items: items.map((u) =>
          toPersonSummary(u, actorMap, {
            dailyWagePaise: wagesMap.get(u._id.toString()) ?? null,
            monthlySalaryPaise: salariesMap.get(u._id.toString()) ?? null,
          }),
        ),
        total,
        page,
        limit,
        counts,
        bulkCustomerCount,
      };

      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/people
adminPeopleRouter.post(
  '/',
  validateBody(adminCreatePersonSchema),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const admin = req.user!;
      const input = req.body as AdminCreatePersonInput;

      const existing = await UserModel.findOne({ phone: input.phone }).lean().exec();
      if (existing) {
        throw new HttpError(409, 'This phone number is already registered', {
          code: 'PHONE_EXISTS',
        });
      }

      const customerCodeToSave =
        input.role === 'customer' ? (input.customerCode ?? null) : null;
      if (customerCodeToSave) {
        const dupCode = await UserModel.findOne({ customerCode: customerCodeToSave })
          .lean()
          .exec();
        if (dupCode) {
          throw new HttpError(409, `Customer ID "${customerCodeToSave}" is already in use`, {
            code: 'CUSTOMER_CODE_EXISTS',
          });
        }
      }

      const passwordHash = await hashPassword(input.password);
      let createdUser!: UserLean;

      await session.withTransaction(async () => {
        const [userDoc] = await UserModel.create(
          [
            {
              name: input.name,
              phone: input.phone,
              passwordHash,
              role: input.role,
              isActive: true,
              mustChangePassword: true,
              preferredLanguage: 'en',
              deliverySchedule:
                input.role === 'customer' && input.customerType !== 'bulk'
                  ? (input.deliverySchedule ?? null)
                  : null,
              customerCode: customerCodeToSave,
              customerType:
                input.role === 'customer' ? (input.customerType ?? 'regular') : 'regular',
              customPricePaisePerLitre:
                input.role === 'customer' && input.customerType === 'bulk'
                  ? (input.customPricePaisePerLitre ?? null)
                  : null,
              tokenVersion: 0,
              createdBy: admin._id,
              updatedBy: admin._id,
            },
          ],
          { session },
        );

        if (input.role !== 'customer') {
          await WorkerProfileModel.create(
            [
              {
                userId: userDoc._id,
                workerType: input.role as WorkerType,
              },
            ],
            { session },
          );
        }

        if (input.role === 'grazing' && input.dailyWagePaise !== undefined) {
          await WageModel.create(
            [
              {
                workerId: userDoc._id,
                dailyWagePaise: input.dailyWagePaise,
                effectiveFrom: getIstDate(),
                setBy: admin._id,
                setAt: new Date(),
              },
            ],
            { session },
          );
        }

        if (input.role === 'buffalo' && input.monthlySalaryPaise !== undefined) {
          await BuffaloWorkerSalaryModel.create(
            [
              {
                workerId: userDoc._id,
                monthlySalaryPaise: input.monthlySalaryPaise,
                effectiveFromMonth: getIstMonth(),
                setBy: admin._id,
                setAt: new Date(),
              },
            ],
            { session },
          );
        }

        createdUser = userDoc.toObject() as UserLean;
      });

      const hydrated = await hydratePerson(createdUser);
      res.status(201).json({ person: hydrated });
    } catch (err) {
      next(err);
    } finally {
      await session.endSession();
    }
  },
);

// GET /admin/people/bulk-customers/overview?month=YYYY-MM
adminPeopleRouter.get(
  '/bulk-customers/overview',
  validateQuery(monthQuerySchema),
  async (req, res, next) => {
    try {
      const todayIst = getIstDate();
      const month = (req.query as { month?: string }).month ?? getIstMonth();

      const bulkUsers = await UserModel.find({
        role: 'customer',
        customerType: 'bulk',
      })
        .select('_id isActive customPricePaisePerLitre')
        .lean<
          Array<{
            _id: Types.ObjectId;
            isActive: boolean;
            customPricePaisePerLitre?: number | null;
          }>
        >()
        .exec();

      const bulkIds = bulkUsers.map((u) => u._id);
      const activeBulkCount = bulkUsers.filter((u) => u.isActive).length;
      const rateMap = new Map(
        bulkUsers.map((u) => [u._id.toString(), u.customPricePaisePerLitre ?? 0]),
      );

      if (bulkIds.length === 0) {
        const empty: BulkCustomersOverviewResponse = {
          todayIst,
          month,
          activeBulkCount: 0,
          today: {
            totalMl: 0,
            totalAmountPaise: 0,
            morningMl: 0,
            eveningMl: 0,
            entryCount: 0,
            customerCount: 0,
          },
          monthSummary: {
            totalMl: 0,
            totalAmountPaise: 0,
            morningMl: 0,
            eveningMl: 0,
            entryCount: 0,
            customerCount: 0,
            receivedPaise: 0,
            duePaise: 0,
          },
        };
        res.status(200).json(empty);
        return;
      }

      const [todayEntries, monthEntries, monthPaymentsAgg, ledgerAgg] = await Promise.all([
        CustomerMilkEntryModel.find({ customerId: { $in: bulkIds }, date: todayIst })
          .select('customerId session quantityMl')
          .lean<Array<{ customerId: Types.ObjectId; session: 'morning' | 'evening'; quantityMl: number }>>()
          .exec(),
        CustomerMilkEntryModel.find({ customerId: { $in: bulkIds }, month })
          .select('customerId session quantityMl')
          .lean<Array<{ customerId: Types.ObjectId; session: 'morning' | 'evening'; quantityMl: number }>>()
          .exec(),
        CustomerPaymentModel.aggregate<{ _id: null; total: number }>([
          {
            $match: {
              customerId: { $in: bulkIds },
              paidOn: { $gte: `${month}-01`, $lte: `${month}-31` },
            },
          },
          { $group: { _id: null, total: { $sum: '$amountPaise' } } },
        ]).exec(),
        CustomerLedgerModel.aggregate<{
          _id: Types.ObjectId;
          charges: number;
          credits: number;
        }>([
          { $match: { customerId: { $in: bulkIds } } },
          {
            $group: {
              _id: '$customerId',
              charges: {
                $sum: { $cond: [{ $eq: ['$type', 'charge'] }, '$amountPaise', 0] },
              },
              credits: {
                $sum: { $cond: [{ $eq: ['$type', 'credit'] }, '$amountPaise', 0] },
              },
            },
          },
        ]).exec(),
      ]);

      const summarize = (
        rows: Array<{ customerId: Types.ObjectId; session: 'morning' | 'evening'; quantityMl: number }>,
      ) => {
        let totalMl = 0;
        let totalAmountPaise = 0;
        let morningMl = 0;
        let eveningMl = 0;
        const custSet = new Set<string>();
        for (const r of rows) {
          const cid = r.customerId.toString();
          custSet.add(cid);
          totalMl += r.quantityMl;
          const rate = rateMap.get(cid) ?? 0;
          if (rate > 0) totalAmountPaise += computeMilkAmountPaise(r.quantityMl, rate);
          if (r.session === 'morning') morningMl += r.quantityMl;
          else eveningMl += r.quantityMl;
        }
        return {
          totalMl,
          totalAmountPaise,
          morningMl,
          eveningMl,
          entryCount: rows.length,
          customerCount: custSet.size,
        };
      };

      const receivedPaise = monthPaymentsAgg[0]?.total ?? 0;
      let duePaise = 0;
      for (const l of ledgerAgg) {
        const bal = l.charges - l.credits;
        if (bal > 0) duePaise += bal;
      }

      const response: BulkCustomersOverviewResponse = {
        todayIst,
        month,
        activeBulkCount,
        today: summarize(todayEntries),
        monthSummary: {
          ...summarize(monthEntries),
          receivedPaise,
          duePaise,
        },
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

// GET /admin/people/:userId
adminPeopleRouter.get('/:userId', async (req, res, next) => {
  try {
    const userId = parseUserIdOrThrow(req.params.userId);
    const user = await UserModel.findById(userId).lean<UserLean>().exec();
    if (!user) {
      throw new HttpError(404, 'Person not found', { code: 'NOT_FOUND' });
    }
    const hydrated = await hydratePerson(user);
    res.status(200).json({ person: hydrated });
  } catch (err) {
    next(err);
  }
});

// PATCH /admin/people/:userId (name & phone only; role/workerType is immutable)
adminPeopleRouter.patch(
  '/:userId',
  validateBody(adminUpdatePersonSchema),
  async (req, res, next) => {
    try {
      const admin = req.user!;
      const userId = parseUserIdOrThrow(req.params.userId);
      const body = req.body as AdminUpdatePersonInput;

      const user = await UserModel.findById(userId).exec();
      if (!user) {
        throw new HttpError(404, 'Person not found', { code: 'NOT_FOUND' });
      }

      if (body.phone !== undefined && body.phone !== user.phone) {
        const dup = await UserModel.findOne({ phone: body.phone, _id: { $ne: user._id } })
          .lean()
          .exec();
        if (dup) {
          throw new HttpError(409, 'This phone number is already registered', {
            code: 'PHONE_EXISTS',
          });
        }
        user.phone = body.phone;
      }

      if (body.name !== undefined) {
        user.name = body.name;
      }
      if (body.deliverySchedule !== undefined) {
        if (user.role !== 'customer') {
          throw new HttpError(400, 'Delivery session can only be set for customers', {
            code: 'INVALID_ROLE_FOR_SCHEDULE',
          });
        }
        user.deliverySchedule = body.deliverySchedule;
      }
      if (body.customerCode !== undefined) {
        if (user.role !== 'customer') {
          throw new HttpError(400, 'Customer ID can only be set for customers', {
            code: 'INVALID_ROLE_FOR_CODE',
          });
        }
        if (body.customerCode !== null) {
          const dupCode = await UserModel.findOne({
            customerCode: body.customerCode,
            _id: { $ne: user._id },
          })
            .lean()
            .exec();
          if (dupCode) {
            throw new HttpError(409, `Customer ID "${body.customerCode}" is already in use`, {
              code: 'CUSTOMER_CODE_EXISTS',
            });
          }
        }
        user.customerCode = body.customerCode;
      }
      if (body.customPricePaisePerLitre !== undefined) {
        if (user.role !== 'customer' || user.customerType !== 'bulk') {
          throw new HttpError(400, 'Custom price can only be set for bulk customers', {
            code: 'INVALID_ROLE_FOR_CUSTOM_PRICE',
          });
        }
        if (body.customPricePaisePerLitre === null) {
          throw new HttpError(400, 'Bulk customers must have a custom price per litre', {
            code: 'CUSTOM_PRICE_REQUIRED',
          });
        }
        user.customPricePaisePerLitre = body.customPricePaisePerLitre;
      }
      user.updatedBy = admin._id;
      await user.save();

      const hydrated = await hydratePerson(user.toObject() as UserLean);
      res.status(200).json({ person: hydrated });
    } catch (err) {
      next(err);
    }
  },
);

// POST /admin/people/:userId/deactivate
adminPeopleRouter.post(
  '/:userId/deactivate',
  validateBody(adminDeactivateSchema),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const admin = req.user!;
      const userId = parseUserIdOrThrow(req.params.userId);
      const { reason } = req.body as AdminDeactivateInput;

      if (userId.equals(admin._id)) {
        throw new HttpError(400, 'You cannot deactivate your own account', {
          code: 'CANNOT_DEACTIVATE_SELF',
        });
      }

      let updatedUser!: UserLean;
      await session.withTransaction(async () => {
        const target = await UserModel.findById(userId).session(session).exec();
        if (!target) {
          throw new HttpError(404, 'Person not found', { code: 'NOT_FOUND' });
        }

        if (target.role === 'admin' && target.isActive) {
          const activeAdminCount = await UserModel.countDocuments({
            role: 'admin',
            isActive: true,
          })
            .session(session)
            .exec();
          if (activeAdminCount <= 1) {
            throw new HttpError(400, 'Cannot deactivate the last remaining admin', {
              code: 'LAST_ADMIN',
            });
          }
        }

        const now = new Date();
        target.isActive = false;
        target.deactivatedAt = now;
        target.deactivatedBy = admin._id;
        target.deactivationReason = reason && reason.length > 0 ? reason : null;
        target.updatedBy = admin._id;
        target.tokenVersion = (target.tokenVersion ?? 0) + 1;
        await target.save({ session });

        await RefreshTokenModel.updateMany(
          { userId: target._id, revokedAt: null },
          { $set: { revokedAt: now } },
          { session },
        ).exec();

        updatedUser = target.toObject() as UserLean;
      });

      const hydrated = await hydratePerson(updatedUser);
      res.status(200).json({ person: hydrated });
    } catch (err) {
      next(err);
    } finally {
      await session.endSession();
    }
  },
);

// POST /admin/people/:userId/reactivate
adminPeopleRouter.post('/:userId/reactivate', async (req, res, next) => {
  try {
    const admin = req.user!;
    const userId = parseUserIdOrThrow(req.params.userId);

    const updated = await UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          isActive: true,
          deactivatedAt: null,
          deactivatedBy: null,
          deactivationReason: null,
          updatedBy: admin._id,
        },
      },
      { returnDocument: 'after' },
    )
      .lean<UserLean>()
      .exec();

    if (!updated) {
      throw new HttpError(404, 'Person not found', { code: 'NOT_FOUND' });
    }

    const hydrated = await hydratePerson(updated);
    res.status(200).json({ person: hydrated });
  } catch (err) {
    next(err);
  }
});

// POST /admin/people/:userId/reset-password
adminPeopleRouter.post(
  '/:userId/reset-password',
  validateBody(adminResetPasswordSchema),
  async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const admin = req.user!;
      const userId = parseUserIdOrThrow(req.params.userId);
      const { password, generate } = req.body as AdminResetPasswordInput;

      const nextPassword = generate ? generateTemporaryPassword(12) : password!;
      const passwordHash = await hashPassword(nextPassword);
      let updatedUser!: UserLean;

      await session.withTransaction(async () => {
        const now = new Date();
        const target = await UserModel.findByIdAndUpdate(
          userId,
          {
            $set: {
              passwordHash,
              mustChangePassword: true,
              failedLoginCount: 0,
              lockedUntil: null,
              updatedBy: admin._id,
            },
            $inc: { tokenVersion: 1 },
          },
          { returnDocument: 'after', session },
        )
          .lean<UserLean>()
          .exec();

        if (!target) {
          throw new HttpError(404, 'Person not found', { code: 'NOT_FOUND' });
        }

        await RefreshTokenModel.updateMany(
          { userId: target._id, revokedAt: null },
          { $set: { revokedAt: now } },
          { session },
        ).exec();

        await LoginLockoutModel.deleteMany({ phone: target.phone }, { session }).exec();

        updatedUser = target;
      });

      const hydrated = await hydratePerson(updatedUser);
      const response: ResetPasswordResponse = {
        user: hydrated,
        temporaryPassword: nextPassword,
      };
      res.status(200).json(response);
    } catch (err) {
      next(err);
    } finally {
      await session.endSession();
    }
  },
);
// DELETE /admin/people/:userId — Permanently delete a customer and all related records
adminPeopleRouter.delete('/:userId', async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    const admin = req.user!;
    const userId = parseUserIdOrThrow(req.params.userId);

    if (userId.equals(admin._id)) {
      throw new HttpError(400, 'You cannot delete your own account', {
        code: 'CANNOT_DELETE_SELF',
      });
    }

    let summary = {
      deletedCustomerId: userId.toString(),
      deleted: {
        bills: 0,
        payments: 0,
        ledgerEntries: 0,
        milkEntries: 0,
      },
    };

    await session.withTransaction(async () => {
      const target = await UserModel.findById(userId).session(session).lean<UserLean>().exec();
      if (!target) {
        throw new HttpError(404, 'Person not found', { code: 'NOT_FOUND' });
      }
      if (target.role !== 'customer') {
        throw new HttpError(
          400,
          'Only customer accounts can be permanently deleted. Deactivate staff accounts instead.',
          { code: 'CANNOT_DELETE_NON_CUSTOMER' },
        );
      }

      const [billDocs, paymentDocs] = await Promise.all([
        BillModel.find({ customerId: userId }).select('_id').session(session).lean<{ _id: Types.ObjectId }[]>().exec(),
        CustomerPaymentModel.find({ customerId: userId }).select('_id').session(session).lean<{ _id: Types.ObjectId }[]>().exec(),
      ]);

      const billIds = billDocs.map((d) => d._id);
      const paymentIds = paymentDocs.map((d) => d._id);

      const emailOr: Record<string, unknown>[] = [
        { 'payload.customerId': userId.toString() },
      ];
      if (target.email) {
        emailOr.push({ to: target.email.toLowerCase() });
      }

      const auditOr: Record<string, unknown>[] = [];
      if (billIds.length > 0) {
        auditOr.push({ entityType: 'bill', entityId: { $in: billIds } });
      }
      if (paymentIds.length > 0) {
        auditOr.push({ entityType: 'customer_payment', entityId: { $in: paymentIds } });
      }

      const [billsRes, paymentsRes, ledgerRes, milkRes] = await Promise.all([
        BillModel.deleteMany({ customerId: userId }, { session }).exec(),
        CustomerPaymentModel.deleteMany({ customerId: userId }, { session }).exec(),
        CustomerLedgerModel.deleteMany({ customerId: userId }, { session }).exec(),
        CustomerMilkEntryModel.deleteMany({ customerId: userId }, { session }).exec(),
        auditOr.length > 0
          ? FinancialAuditLogModel.deleteMany({ $or: auditOr }, { session }).exec()
          : Promise.resolve(null),
        NotificationModel.deleteMany({ userId }, { session }).exec(),
        PushTokenModel.deleteMany({ userId }, { session }).exec(),
        RefreshTokenModel.deleteMany({ userId }, { session }).exec(),
        OtpCodeModel.deleteMany({ userId }, { session }).exec(),
        LoginLockoutModel.deleteMany({ phone: target.phone }, { session }).exec(),
        EmailQueueModel.deleteMany({ $or: emailOr }, { session }).exec(),
      ]);

      await UserModel.deleteOne({ _id: userId, role: 'customer' }, { session }).exec();

      summary = {
        deletedCustomerId: userId.toString(),
        deleted: {
          bills: billsRes.deletedCount ?? 0,
          payments: paymentsRes.deletedCount ?? 0,
          ledgerEntries: ledgerRes.deletedCount ?? 0,
          milkEntries: milkRes.deletedCount ?? 0,
        },
      };
    });

    res.status(200).json({ ok: true, ...summary });
  } catch (err) {
    next(err);
  } finally {
    await session.endSession();
  }
});
