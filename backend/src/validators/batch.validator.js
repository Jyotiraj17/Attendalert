import { z } from 'zod';
import mongoose from 'mongoose';
import { WORKING_DAYS } from '../models/Batch.js';
import { isValidTimeString } from '../utils/dateTime.js';

const objectIdString = z.string().refine((val) => mongoose.isValidObjectId(val), {
  message: 'Invalid ObjectId',
});

const timeHHmm = z.string().trim().refine(isValidTimeString, {
  message: 'Time must be in 24-hour HH:mm format (e.g., 16:00)',
});

export const createBatchSchema = z
  .object({
    batchName: z.string().trim().min(2).max(140),
    subject: z.string().trim().min(1).max(80),
    className: z.string().trim().min(1).max(60),
    teacherId: objectIdString,
    studentIds: z.array(objectIdString).optional().default([]),
    startTime: timeHHmm,
    endTime: timeHHmm,
    workingDays: z.array(z.enum(WORKING_DAYS)).min(1).optional().default(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']),
    isActive: z.boolean().optional().default(true),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: 'endTime must be later than startTime',
    path: ['endTime'],
  })
  .transform((data) => ({
    ...data,
    studentIds: [...new Set(data.studentIds)],
    workingDays: [...new Set(data.workingDays)],
  }));

export const updateBatchSchema = z
  .object({
    batchName: z.string().trim().min(2).max(140).optional(),
    subject: z.string().trim().min(1).max(80).optional(),
    className: z.string().trim().min(1).max(60).optional(),
    teacherId: objectIdString.optional(),
    startTime: timeHHmm.optional(),
    endTime: timeHHmm.optional(),
    workingDays: z.array(z.enum(WORKING_DAYS)).min(1).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const assignStudentsSchema = z.object({
  studentIds: z.array(objectIdString).min(1, 'Provide at least one studentId'),
});
