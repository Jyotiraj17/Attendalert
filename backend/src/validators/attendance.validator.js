import { z } from 'zod';
import mongoose from 'mongoose';
import { isValidDateString } from '../utils/dateTime.js';
import { PARENT_RESPONSE_TYPES } from '../models/ParentResponse.js';

const objectIdString = z.string().refine((val) => mongoose.isValidObjectId(val), {
  message: 'Invalid ObjectId',
});

const dateString = z.string().trim().refine(isValidDateString, {
  message: 'Date must be in YYYY-MM-DD format',
});

const statusEnum = z.enum(['PRESENT', 'ABSENT', 'LATE']);

export const markAttendanceSchema = z.object({
  batchId: objectIdString,
  date: dateString.optional(),
  records: z
    .array(
      z.object({
        studentId: objectIdString,
        status: statusEnum,
        arrivalTime: z.string().trim().optional().nullable(),
        remarks: z.string().trim().max(500).optional().nullable(),
        isCorrection: z.boolean().optional().default(false),
      })
    )
    .min(1, 'At least one attendance record is required'),
});

export const updateAttendanceSchema = z.object({
  status: statusEnum,
  arrivalTime: z.string().trim().optional().nullable(),
  remarks: z.string().trim().max(500).optional().nullable(),
  isCorrection: z.boolean().optional().default(false),
});

export const attendanceQuerySchema = z.object({
  batchId: objectIdString.optional(),
  studentId: objectIdString.optional(),
  date: dateString.optional(),
  startDate: dateString.optional(),
  endDate: dateString.optional(),
  status: statusEnum.optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(200).default(50),
});

export const parentResponseSubmitSchema = z.object({
  token: z.string().trim().min(16, 'Valid response token is required'),
  responseType: z.enum(Object.values(PARENT_RESPONSE_TYPES)),
  responseMessage: z.string().trim().max(1000).optional().nullable(),
});

export const updateParentResponseSchema = z.object({
  status: z.enum(['ACKNOWLEDGED', 'REASON_PROVIDED', 'CALLBACK_REQUESTED', 'RESOLVED']),
  resolutionNotes: z.string().trim().max(500).optional().nullable(),
});

export const settingsUpdateSchema = z
  .object({
    centreName: z.string().trim().min(2).max(140).optional(),
    timezone: z.string().trim().min(2).max(60).optional(),
    whatsappEnabled: z.boolean().optional(),
    emailEnabled: z.boolean().optional(),
    emailFallbackEnabled: z.boolean().optional(),
    absentAlertEnabled: z.boolean().optional(),
    lateAlertEnabled: z.boolean().optional(),
    presentAlertEnabled: z.boolean().optional(),
    notificationMode: z.enum(['mock', 'live']).optional(),
    whatsappProvider: z.enum(['mock', 'cloud']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one setting field must be provided',
  });
