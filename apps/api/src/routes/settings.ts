import { Router } from 'express';
import {
  updateAppSettingsSchema,
  type UpdateAppSettingsInput,
} from '@raithupaladairy/shared';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AppSettingsModel } from '../models/AppSettings.js';
import { getGlobalSettings, toAppSettingsDto } from '../services/settingsService.js';

export const settingsRouter = Router();

settingsRouter.use('/admin/settings', requireAuth, requireRole('admin'));

// GET /admin/settings — global session cut-off, farmer bounds, last backup timestamp
settingsRouter.get('/admin/settings', async (_req, res, next) => {
  try {
    const settings = await getGlobalSettings();
    res.status(200).json({ settings });
  } catch (err) {
    next(err);
  }
});

// PATCH /admin/settings — update session cut-off and/or farmer reading bounds
settingsRouter.patch(
  '/admin/settings',
  validateBody(updateAppSettingsSchema),
  async (req, res, next) => {
    try {
      const actor = req.user!;
      const body = req.body as UpdateAppSettingsInput;

      const $set: Record<string, unknown> = {
        key: 'global',
        updatedBy: actor._id,
      };
      if (body.eveningStartHourIst !== undefined) {
        $set.eveningStartHourIst = body.eveningStartHourIst;
      }
      if (body.eveningStartMinuteIst !== undefined) {
        $set.eveningStartMinuteIst = body.eveningStartMinuteIst;
      }
      if (body.farmerReadingBounds !== undefined) {
        $set.farmerReadingBounds = body.farmerReadingBounds;
      }

      const updated = await AppSettingsModel.findOneAndUpdate(
        { key: 'global' },
        { $set },
        { upsert: true, returnDocument: 'after' },
      )
        .lean()
        .exec();

      res.status(200).json({ settings: toAppSettingsDto(updated) });
    } catch (err) {
      next(err);
    }
  },
);
