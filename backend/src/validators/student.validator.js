import { z } from 'zod';
import mongoose from 'mongoose';
import { normalizeIndianPhone } from '../utils/phone.js';

const objectIdString = z.string().refine((val) => mongoose.isValidObjectId(val), {
  message: 'Invalid ObjectId',
});

const indianPhoneSchema = z
  .string()
  .trim()
  .transform((val, ctx) => {
    const normalized = normalizeIndianPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid Indian mobile number (expected 10-digit mobile starting with 6-9, optionally prefixed with +91)',
      });
      return z.NEVER;
    }
    return normalized;
  });

const studentEmailSchema = z
  .string({
    required_error: 'Student email address is required.',
    invalid_type_error: 'Student email address is required.',
  })
  .trim()
  .min(1, 'Student email address is required.')
  .email('Please enter a valid email address.')
  .toLowerCase();

export const createStudentSchema = z
  .object({
    studentName: z.string().trim().min(2, 'Student name is required').max(120),
    className: z.string().trim().min(1, 'Class/grade is required').max(60),
    parentName: z.string().trim().min(2, 'Parent name is required').max(120),
    parentPhone: indianPhoneSchema,
    whatsappNumber: indianPhoneSchema.optional(),
    email: studentEmailSchema,
    batchIds: z.array(objectIdString).optional().default([]),
    parentConsent: z.boolean().optional().default(true),
    isActive: z.boolean().optional().default(true),
  })
  .transform((data) => ({
    ...data,
    whatsappNumber: data.whatsappNumber || data.parentPhone,
    batchIds: [...new Set(data.batchIds)],
  }));

export const updateStudentSchema = z
  .object({
    studentName: z.string().trim().min(2).max(120).optional(),
    className: z.string().trim().min(1).max(60).optional(),
    parentName: z.string().trim().min(2).max(120).optional(),
    parentPhone: indianPhoneSchema.optional(),
    whatsappNumber: indianPhoneSchema.optional(),
    email: studentEmailSchema.optional(),
    batchIds: z.array(objectIdString).optional(),
    parentConsent: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  })
  .transform((data) => {
    const out = { ...data };
    if (out.batchIds) out.batchIds = [...new Set(out.batchIds)];
    return out;
  });

export const studentQuerySchema = z.object({
  search: z.string().trim().optional(),
  className: z.string().trim().optional(),
  batchId: objectIdString.optional(),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === 'true')),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(200).default(25),
});
