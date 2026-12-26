import { z } from 'zod';
import { normalizeIndianPhone } from '../utils/phone.js';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/\d/, 'Password must contain at least one number');

const optionalIndianPhone = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val, ctx) => {
    if (!val) return null;
    const normalized = normalizeIndianPhone(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Invalid Indian mobile number',
      });
      return z.NEVER;
    }
    return normalized;
  });

const loginRoleSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .refine((val) => ['ADMIN', 'TEACHER', 'STUDENT'].includes(val), {
    message: 'Invalid login role. Must be admin, teacher, or student.',
  });

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  role: loginRoleSchema.optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema,
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, 'Reset token is invalid'),
  newPassword: passwordSchema,
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  password: passwordSchema,
  role: z.enum(['ADMIN', 'TEACHER']).default('TEACHER'),
  phone: optionalIndianPhone,
});

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().toLowerCase().optional(),
    phone: optionalIndianPhone,
    role: z.enum(['ADMIN', 'TEACHER']).optional(),
    isActive: z.boolean().optional(),
    password: passwordSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });
