import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  adminCreatePersonSchema,
  adminPeopleQuerySchema,
  createBuffaloSchema,
  createCalfSchema,
  createFarmerSupplySchema,
  emailFieldSchema,
  notificationsQuerySchema,
  otpCodeSchema,
  passwordFieldSchema,
  phoneFieldSchema,
  quantityMlFieldSchema,
  registerSchema,
} from '@raithupaladairy/shared';
import { createApp } from '../app.js';

describe('Zod 4 schema validation compatibility', () => {
  it('normalizes valid Indian phones and rejects invalid ones with exact error messages', () => {
    expect(phoneFieldSchema.parse('98765 43210')).toBe('+919876543210');
    expect(phoneFieldSchema.parse('+91-98765-43210')).toBe('+919876543210');
    expect(phoneFieldSchema.parse('09876543210')).toBe('+919876543210');

    const missing = phoneFieldSchema.safeParse(undefined);
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]?.message).toBe('Phone number is required');

    const empty = phoneFieldSchema.safeParse('   ');
    expect(empty.success).toBe(false);
    expect(empty.error?.issues[0]?.message).toBe('Phone number is required');

    const invalid = phoneFieldSchema.safeParse('12345');
    expect(invalid.success).toBe(false);
    expect(invalid.error?.issues[0]?.message).toBe('Enter a valid 10-digit Indian mobile number');
  });

  it('enforces password length 8 chars minimum and 72 UTF-8 bytes maximum', () => {
    expect(passwordFieldSchema.safeParse('1234567').success).toBe(false);
    expect(passwordFieldSchema.safeParse('12345678').success).toBe(true);
    expect(passwordFieldSchema.safeParse('a'.repeat(72)).success).toBe(true);
    expect(passwordFieldSchema.safeParse('a'.repeat(73)).success).toBe(false);

    // Each Telugu char is 3 UTF-8 bytes: 24 chars = 72 bytes (valid), 25 chars = 75 bytes (invalid)
    expect(passwordFieldSchema.safeParse('అ'.repeat(24)).success).toBe(true);
    expect(passwordFieldSchema.safeParse('అ'.repeat(25)).success).toBe(false);

    const missing = passwordFieldSchema.safeParse(undefined);
    expect(missing.success).toBe(false);
    expect(missing.error?.issues[0]?.message).toBe('Password is required');
  });

  it('validates email, OTP, enums, limits, finite numbers, and query coercion identically', () => {
    expect(emailFieldSchema.parse('  User@Example.COM ')).toBe('user@example.com');
    expect(emailFieldSchema.safeParse(undefined).error?.issues[0]?.message).toBe(
      'Email address is required',
    );
    expect(emailFieldSchema.safeParse('   ').error?.issues[0]?.message).toBe(
      'Email address is required',
    );
    expect(emailFieldSchema.safeParse('not-an-email').error?.issues[0]?.message).toBe(
      'Enter a valid email address',
    );

    expect(otpCodeSchema.parse(' 123456 ')).toBe('123456');
    expect(otpCodeSchema.safeParse('12345').success).toBe(false);

    expect(quantityMlFieldSchema.safeParse(undefined).error?.issues[0]?.message).toBe(
      'Quantity is required',
    );
    expect(quantityMlFieldSchema.safeParse(49).success).toBe(false);
    expect(quantityMlFieldSchema.safeParse(250.5).success).toBe(false);
    expect(quantityMlFieldSchema.safeParse(250).success).toBe(true);

    // Non-finite numbers rejected in Zod 4 without .finite()
    expect(
      createFarmerSupplySchema.safeParse({
        date: '2026-12-19',
        session: 'morning',
        quantityMl: 1000,
        thermometer: Number.POSITIVE_INFINITY,
        lactometer: 28,
        pricePaisePerLitre: 5800,
      }).success,
    ).toBe(false);
    expect(
      createFarmerSupplySchema.safeParse({
        date: '2026-12-19',
        session: 'morning',
        quantityMl: 1000,
        thermometer: Number.NaN,
        lactometer: 28,
        pricePaisePerLitre: 5800,
      }).success,
    ).toBe(false);

    // SuperRefine role-conditional required fields
    const missingWage = adminCreatePersonSchema.safeParse({
      role: 'grazing',
      name: 'Ravi',
      phone: '9876543210',
      password: 'Password#123',
    });
    expect(missingWage.success).toBe(false);
    expect(missingWage.error?.issues[0]?.path).toEqual(['dailyWagePaise']);

    const missingSalary = adminCreatePersonSchema.safeParse({
      role: 'buffalo',
      name: 'Suresh',
      phone: '9876543211',
      password: 'Password#123',
    });
    expect(missingSalary.success).toBe(false);
    expect(missingSalary.error?.issues[0]?.path).toEqual(['monthlySalaryPaise']);

    // Defaults & query coercion
    expect(adminPeopleQuerySchema.parse({ page: '3', limit: '25' })).toEqual({
      role: 'customer',
      status: 'active',
      q: '',
      page: 3,
      limit: 25,
    });
    expect(notificationsQuerySchema.parse({ unreadOnly: 'true', limit: '10' })).toEqual({
      unreadOnly: true,
      limit: 10,
    });
    expect(createBuffaloSchema.parse({ name: 'Lakshmi', breed: 'Murrah' }).status).toBe(
      'milk_giving',
    );
    expect(
      createCalfSchema.safeParse({ name: 'Jr', dob: '2026-12-01', sex: 'other' }).success,
    ).toBe(false);
  });

  it('preserves API error format { error: { statusCode, code, message, fieldErrors } }', async () => {
    const app = createApp({ disableRequestLogging: true });
    const res = await request(app).post('/auth/register').send({ phone: '123' });
    expect(res.status).toBe(400);
    expect(res.body.error.statusCode).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(typeof res.body.error.message).toBe('string');
    expect(res.body.error.fieldErrors).toBeDefined();
    expect(Array.isArray(res.body.error.fieldErrors.name)).toBe(true);
    expect(Array.isArray(res.body.error.fieldErrors.phone)).toBe(true);
    expect(Array.isArray(res.body.error.fieldErrors.password)).toBe(true);

    // Confirm registerSchema accepts valid payload cleanly
    const valid = registerSchema.parse({
      name: 'Ramesh',
      phone: '9876543210',
      password: 'StrongPassword#1',
    });
    expect(valid.phone).toBe('+919876543210');
  });
});
