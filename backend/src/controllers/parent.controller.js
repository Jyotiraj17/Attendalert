import mongoose from 'mongoose';
import { Notification } from '../models/Notification.js';
import {
  ParentResponse,
  PARENT_RESPONSE_STATUS,
  PARENT_RESPONSE_TYPES,
} from '../models/ParentResponse.js';
import { USER_ROLES } from '../models/User.js';
import { getAccessibleBatchIds } from '../middleware/role.middleware.js';
import { mapResponseTypeToStatus } from '../services/notification.service.js';
import { hashToken } from '../utils/generateToken.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const RESPONSE_OPTIONS = [
  { key: PARENT_RESPONSE_TYPES.ALREADY_AWARE, label: 'We already know about the absence' },
  { key: PARENT_RESPONSE_TYPES.STUDENT_SICK, label: 'My child is sick' },
  { key: PARENT_RESPONSE_TYPES.PERSONAL_REASON, label: 'Personal reason' },
  { key: PARENT_RESPONSE_TYPES.UNABLE_TO_ATTEND, label: 'Unable to attend today' },
  { key: PARENT_RESPONSE_TYPES.CALLBACK_REQUESTED, label: 'Request teacher callback' },
  { key: PARENT_RESPONSE_TYPES.OTHER, label: 'Other reason (write a message)' },
];

async function findValidNotificationByToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 16) {
    throw ApiError.badRequest('Invalid response token');
  }

  const tokenHash = hashToken(rawToken);
  const notification = await Notification.findOne({ parentResponseTokenHash: tokenHash })
    .populate('studentId', 'studentName className parentName')
    .populate('batchId', 'batchName subject startTime endTime')
    .populate('attendanceId', 'date currentStatus scheduledStartTime');

  if (!notification) {
    throw ApiError.notFound('Invalid or expired response link');
  }

  if (
    notification.parentResponseExpiresAt &&
    notification.parentResponseExpiresAt.getTime() < Date.now()
  ) {
    throw ApiError.badRequest('This response link has expired');
  }

  return notification;
}

/**
 * Public (token-gated) lookup so the parent web response page can display minimal safe context.
 */
export const getParentResponseContext = asyncHandler(async (req, res) => {
  const notification = await findValidNotificationByToken(req.params.token);
  const existingResponse = await ParentResponse.findOne({ notificationId: notification._id }).lean();

  return sendSuccess(res, {
    message: 'Response details loaded',
    data: {
      studentName: notification.studentId?.studentName,
      className: notification.studentId?.className,
      batchName: notification.batchId?.batchName,
      date: notification.attendanceId?.date,
      scheduledTime: notification.batchId?.startTime,
      currentAttendanceStatus: notification.attendanceId?.currentStatus,
      alreadyResponded: Boolean(existingResponse),
      existingResponse: existingResponse
        ? {
            responseType: existingResponse.responseType,
            responseMessage: existingResponse.responseMessage,
            responseTime: existingResponse.responseTime,
            status: existingResponse.status,
          }
        : null,
      options: RESPONSE_OPTIONS,
    },
  });
});

/**
 * Public (token-gated) submission endpoint for parents.
 */
export const submitParentResponse = asyncHandler(async (req, res) => {
  const { token, responseType, responseMessage } = req.body;
  const notification = await findValidNotificationByToken(token);

  const existing = await ParentResponse.findOne({ notificationId: notification._id });
  if (existing) {
    throw ApiError.conflict('A response has already been submitted for this notification');
  }

  if (responseType === PARENT_RESPONSE_TYPES.OTHER && !responseMessage?.trim()) {
    throw ApiError.badRequest('Please enter a message when selecting Other reason');
  }

  const response = await ParentResponse.create({
    studentId: notification.studentId._id,
    batchId: notification.batchId._id,
    attendanceId: notification.attendanceId._id,
    notificationId: notification._id,
    responseType,
    responseMessage: responseMessage?.trim() || null,
    responseTime: new Date(),
    channel: 'WEB_LINK',
    status: mapResponseTypeToStatus(responseType),
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Thank you. Your response has been recorded and shared with the teacher.',
    data: {
      response: {
        id: response._id,
        responseType: response.responseType,
        responseMessage: response.responseMessage,
        responseTime: response.responseTime,
        status: response.status,
      },
    },
  });
});

/**
 * Protected (Admin / assigned Teacher) list of parent responses.
 */
export const listParentResponses = asyncHandler(async (req, res) => {
  const { batchId, studentId, status, responseType } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 25));

  const accessibleBatchIds = await getAccessibleBatchIds(req.user);
  const filter = {};

  if (batchId && mongoose.isValidObjectId(batchId)) {
    if (
      accessibleBatchIds !== null &&
      !accessibleBatchIds.some((id) => id.toString() === batchId)
    ) {
      throw ApiError.forbidden('You do not have access to this batch');
    }
    filter.batchId = batchId;
  } else if (accessibleBatchIds !== null) {
    filter.batchId = { $in: accessibleBatchIds };
  }

  if (studentId && mongoose.isValidObjectId(studentId)) filter.studentId = studentId;
  if (status && Object.values(PARENT_RESPONSE_STATUS).includes(status)) filter.status = status;
  if (responseType && Object.values(PARENT_RESPONSE_TYPES).includes(responseType)) {
    filter.responseType = responseType;
  }

  const [responses, total] = await Promise.all([
    ParentResponse.find(filter)
      .populate('studentId', 'studentName className parentName parentPhone')
      .populate('batchId', 'batchName subject className startTime')
      .populate('attendanceId', 'date currentStatus lateMinutes')
      .populate('resolvedBy', 'name role')
      .sort({ responseTime: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ParentResponse.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    message: 'Parent responses retrieved successfully',
    data: {
      responses,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    },
  });
});

/**
 * Protected update to mark parent response / callback request as acknowledged or resolved.
 */
export const updateParentResponse = asyncHandler(async (req, res) => {
  const response = await ParentResponse.findById(req.params.id).populate('batchId', 'teacherId');
  if (!response) throw ApiError.notFound('Parent response not found');

  if (
    req.user.role !== USER_ROLES.ADMIN &&
    response.batchId?.teacherId?.toString() !== req.user._id.toString()
  ) {
    throw ApiError.forbidden('You are not assigned to this batch');
  }

  const { status, resolutionNotes } = req.body;
  response.status = status;
  if (resolutionNotes !== undefined) response.resolutionNotes = resolutionNotes;
  if (status === PARENT_RESPONSE_STATUS.RESOLVED) {
    response.resolvedBy = req.user._id;
    response.resolvedAt = new Date();
  }
  await response.save();

  return sendSuccess(res, {
    message: 'Parent response updated successfully',
    data: { response },
  });
});
