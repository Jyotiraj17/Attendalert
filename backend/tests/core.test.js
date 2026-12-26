import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import {
  calculateLateMinutes,
  combineLocalDateAndTime,
  formatLocalTime,
  formatTimeString12h,
  getMonthRange,
  getWeekRange,
  isValidDateString,
  parseArrivalInstant,
} from '../src/utils/dateTime.js';
import { normalizeIndianPhone, isValidIndianPhone, toProviderPhone } from '../src/utils/phone.js';
import { generateOpaqueToken, hashToken } from '../src/utils/generateToken.js';
import {
  buildNotificationContent,
  mapResponseTypeToStatus,
  sendSingleTestEmail,
  verifyWhatsappWebhookSignature,
} from '../src/services/notification.service.js';
import {
  assertRequiredRuntimeEnv,
  getEmailConfigIssues,
  getProviderStatus,
  getWhatsappConfigIssues,
  isEmailConfigured,
  isWhatsappConfigured,
} from '../src/config/env.js';
import { toCsv } from '../src/services/report.service.js';
import { mockWhatsappProvider } from '../src/services/whatsapp/mock.whatsapp.js';
import { cloudWhatsappProvider } from '../src/services/whatsapp/cloud.whatsapp.js';
import {
  buildAdminEmailContent,
  buildAttendanceEmailContent,
  createEmailService,
  isValidEmail,
} from '../src/services/email.service.js';
import { createStudentSchema, updateStudentSchema } from '../src/validators/student.validator.js';
import { loginSchema } from '../src/validators/auth.validator.js';
import { assertLoginRoleMatches, hashPassword, loginUser } from '../src/services/auth.service.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { markAttendanceSchema } from '../src/validators/attendance.validator.js';
import { createBatchSchema } from '../src/validators/batch.validator.js';

describe('Timezone & Late Arrival Calculations (IST)', () => {
  it('calculates exact 30-minute late duration for 4:00 PM start and 4:30 PM arrival', () => {
    const scheduledStart = combineLocalDateAndTime('2026-12-23', '16:00', 'Asia/Kolkata');
    const arrival = parseArrivalInstant('16:30', '2026-12-23', 'Asia/Kolkata');

    // 16:00 IST == 10:30 UTC
    assert.equal(scheduledStart.toISOString(), '2026-12-23T10:30:00.000Z');
    assert.equal(arrival.toISOString(), '2026-12-23T11:00:00.000Z');
    assert.equal(calculateLateMinutes(scheduledStart, arrival), 30);
    assert.equal(formatLocalTime(arrival, 'Asia/Kolkata'), '4:30 PM');
    assert.equal(formatTimeString12h('16:00', 'Asia/Kolkata'), '4:00 PM');
  });

  it('clamps early/on-time arrivals to 0 minutes', () => {
    const scheduledStart = combineLocalDateAndTime('2026-12-23', '16:00', 'Asia/Kolkata');
    const earlyArrival = parseArrivalInstant('15:52', '2026-12-23', 'Asia/Kolkata');
    assert.equal(calculateLateMinutes(scheduledStart, earlyArrival), 0);
  });

  it('handles ISO UTC timestamps correctly against IST batch schedule', () => {
    const scheduledStart = combineLocalDateAndTime('2026-12-23', '16:00', 'Asia/Kolkata');
    const arrivalIso = parseArrivalInstant('2026-12-23T11:15:00Z', '2026-12-23', 'Asia/Kolkata');
    assert.equal(calculateLateMinutes(scheduledStart, arrivalIso), 45);
  });

  it('validates dates and computes week/month ranges', () => {
    assert.equal(isValidDateString('2026-12-24'), true);
    assert.equal(isValidDateString('2026-02-30'), false);
    assert.equal(isValidDateString('24-12-2026'), false);

    const monthRange = getMonthRange(2, 2026);
    assert.equal(monthRange.startDate, '2026-02-01');
    assert.equal(monthRange.endDate, '2026-02-28');

    const weekRange = getWeekRange('2026-12-24');
    assert.equal(weekRange.startDate, '2026-12-21');
    assert.equal(weekRange.endDate, '2026-12-27');
  });
});

describe('Indian Phone Validation & Normalization', () => {
  it('normalizes valid Indian mobile formats to E.164', () => {
    assert.equal(normalizeIndianPhone('9876543210'), '+919876543210');
    assert.equal(normalizeIndianPhone('09876543210'), '+919876543210');
    assert.equal(normalizeIndianPhone('91 98765-43210'), '+919876543210');
    assert.equal(normalizeIndianPhone('+919876543210'), '+919876543210');
    assert.equal(toProviderPhone('+919876543210'), '919876543210');
  });

  it('rejects invalid phone numbers', () => {
    assert.equal(isValidIndianPhone('1234567890'), false);
    assert.equal(isValidIndianPhone('98765'), false);
    assert.equal(isValidIndianPhone('abcdefghij'), false);
  });
});

describe('Security Tokens & Hashing', () => {
  it('generates opaque tokens and deterministic SHA-256 hashes', () => {
    const raw = generateOpaqueToken(32);
    assert.equal(raw.length, 64);
    assert.equal(hashToken(raw), hashToken(raw));
    assert.notEqual(hashToken(raw), raw);
  });
});

describe('Notification Templates & Mock Providers', () => {
  it('builds ABSENCE_ALERT and LATE_ARRIVAL_ALERT messages with accurate details', () => {
    const student = { studentName: 'Priya' };
    const batch = { batchName: 'Class 10 Mathematics', startTime: '16:00' };
    const arrivalUtc = combineLocalDateAndTime('2026-12-23', '16:30', 'Asia/Kolkata');

    const absentMsg = buildNotificationContent({
      notificationType: 'ABSENCE_ALERT',
      student,
      batch,
      attendance: {},
      responseUrl: 'https://app.example.com/parent/respond?token=abc',
    });
    assert.match(absentMsg.message, /Priya/);
    assert.match(absentMsg.message, /Class 10 Mathematics/);
    assert.match(absentMsg.message, /4:00 PM/);
    assert.match(absentMsg.message, /token=abc/);

    const lateMsg = buildNotificationContent({
      notificationType: 'LATE_ARRIVAL_ALERT',
      student,
      batch,
      attendance: { arrivalTime: arrivalUtc, lateMinutes: 30 },
    });
    assert.match(lateMsg.message, /4:30 PM/);
    assert.match(lateMsg.message, /30 minutes/);
  });

  it('mock providers succeed normally and simulate failures when flagged', async () => {
    const waOk = await mockWhatsappProvider.send({
      to: '+919876543210',
      message: 'Test',
      notificationType: 'ABSENCE_ALERT',
    });
    assert.equal(waOk.success, true);
    assert.equal(waOk.status, 'SENT');

    const waFail = await mockWhatsappProvider.send({
      to: '+919876543210',
      message: 'Test',
      notificationType: 'ABSENCE_ALERT',
      metadata: { simulateWhatsappFailure: true },
    });
    assert.equal(waFail.success, false);
    assert.equal(waFail.status, 'FAILED');
  });

  it('maps parent response types to expected dashboard statuses', () => {
    assert.equal(mapResponseTypeToStatus('ALREADY_AWARE'), 'ACKNOWLEDGED');
    assert.equal(mapResponseTypeToStatus('CALLBACK_REQUESTED'), 'CALLBACK_REQUESTED');
    assert.equal(mapResponseTypeToStatus('STUDENT_SICK'), 'REASON_PROVIDED');
  });

  it('verifies webhook signatures safely when app secret is absent in dev', () => {
    const raw = JSON.stringify({ test: true });
    assert.equal(verifyWhatsappWebhookSignature(raw, undefined), true);
  });
});

describe('Zod Validators & CSV Export', () => {
  it('validates student creation with required email and defaults whatsappNumber to parentPhone', () => {
    const parsed = createStudentSchema.parse({
      studentName: 'Priya Menon',
      className: 'Class 10',
      parentName: 'Suresh Menon',
      parentPhone: '9845001001',
      email: '  Priya.Menon@Example.COM  ',
    });
    assert.equal(parsed.parentPhone, '+919845001001');
    assert.equal(parsed.whatsappNumber, '+919845001001');
    assert.equal(parsed.email, 'priya.menon@example.com');
  });

  it('rejects student creation when email is missing, empty, or invalid', () => {
    const missing = createStudentSchema.safeParse({
      studentName: 'Priya Menon',
      className: 'Class 10',
      parentName: 'Suresh Menon',
      parentPhone: '9845001001',
    });
    assert.equal(missing.success, false);
    assert.equal(missing.error.issues[0].message, 'Student email address is required.');

    const empty = createStudentSchema.safeParse({
      studentName: 'Priya Menon',
      className: 'Class 10',
      parentName: 'Suresh Menon',
      parentPhone: '9845001001',
      email: '   ',
    });
    assert.equal(empty.success, false);
    assert.equal(empty.error.issues[0].message, 'Student email address is required.');

    const invalid = createStudentSchema.safeParse({
      studentName: 'Priya Menon',
      className: 'Class 10',
      parentName: 'Suresh Menon',
      parentPhone: '9845001001',
      email: 'not-an-email',
    });
    assert.equal(invalid.success, false);
    assert.equal(invalid.error.issues[0].message, 'Please enter a valid email address.');

    const badUpdate = updateStudentSchema.safeParse({ email: '' });
    assert.equal(badUpdate.success, false);

    const nullUpdate = updateStudentSchema.safeParse({ email: null });
    assert.equal(nullUpdate.success, false);
  });

  it('rejects batch where endTime <= startTime', () => {
    const result = createBatchSchema.safeParse({
      batchName: 'Bad Batch',
      subject: 'Math',
      className: 'Class 10',
      teacherId: '507f1f77bcf86cd799439011',
      startTime: '17:00',
      endTime: '16:00',
    });
    assert.equal(result.success, false);
  });

  it('validates bulk attendance payloads', () => {
    const parsed = markAttendanceSchema.parse({
      batchId: '507f1f77bcf86cd799439011',
      date: '2026-12-24',
      records: [{ studentId: '507f1f77bcf86cd799439012', status: 'ABSENT' }],
    });
    assert.equal(parsed.records.length, 1);
  });

  it('exports properly escaped CSV rows', () => {
    const csv = toCsv(
      [{ name: 'Menon, Priya', status: 'LATE', notes: 'Said "on the way"' }],
      [
        { label: 'Name', value: 'name' },
        { label: 'Status', value: 'status' },
        { label: 'Notes', value: 'notes' },
      ]
    );
    assert.equal(csv, 'Name,Status,Notes\n"Menon, Priya",LATE,"Said ""on the way"""');
  });
});

// Sanity guard: verify Node crypto works as expected for webhook HMAC docs
describe('Crypto HMAC', () => {
  it('computes SHA-256 HMAC signature', () => {
    const sig = crypto.createHmac('sha256', 'secret').update('payload').digest('hex');
    assert.equal(sig.length, 64);
  });
});

describe('Environment Validation & Optional Providers', () => {
  it('allows starting without any MSG91 or WhatsApp credentials', () => {
    assert.doesNotThrow(() =>
      assertRequiredRuntimeEnv({
        MONGODB_URI: 'mongodb+srv://user:pass@example.mongodb.net/test',
        JWT_SECRET: 'a'.repeat(32),
        isProduction: false,
        clientOrigins: ['http://localhost:5173'],
        NOTIFICATION_MODE: 'mock',
        WHATSAPP_PROVIDER: 'mock',
        EMAIL_HOST: '',
        EMAIL_PORT: 587,
        EMAIL_USER: '',
        EMAIL_PASS: '',
        WHATSAPP_ACCESS_TOKEN: '',
        WHATSAPP_PHONE_NUMBER_ID: '',
      })
    );
  });

  it('does not crash live mode when SMTP config is incomplete (logs warning instead)', () => {
    assert.equal(
      isEmailConfigured({ EMAIL_HOST: 'smtp.gmail.com', EMAIL_PORT: 587, EMAIL_USER: '', EMAIL_PASS: '' }),
      false
    );
    assert.ok(
      getEmailConfigIssues({ EMAIL_HOST: '', EMAIL_PORT: 587, EMAIL_USER: '', EMAIL_PASS: '' }).length >= 3
    );
    assert.doesNotThrow(() =>
      assertRequiredRuntimeEnv({
        MONGODB_URI: 'mongodb+srv://user:pass@example.mongodb.net/test',
        JWT_SECRET: 'a'.repeat(32),
        isProduction: false,
        clientOrigins: ['http://localhost:5173'],
        NOTIFICATION_MODE: 'live',
        WHATSAPP_PROVIDER: 'mock',
        EMAIL_HOST: 'smtp.gmail.com',
        EMAIL_PORT: 587,
        EMAIL_USER: '',
        EMAIL_PASS: '',
      })
    );
  });

  it('exposes email readiness without MSG91 keys or SMTP secrets in getProviderStatus', () => {
    const status = getProviderStatus({
      NOTIFICATION_MODE: 'live',
      EMAIL_HOST: 'smtp.gmail.com',
      EMAIL_PORT: 587,
      EMAIL_SECURE: false,
      EMAIL_USER: 'sender@example.com',
      EMAIL_PASS: 'super_secret_app_password',
      EMAIL_FROM: 'sender@example.com',
      WHATSAPP_PROVIDER: 'mock',
      WHATSAPP_ACCESS_TOKEN: '',
      WHATSAPP_PHONE_NUMBER_ID: '',
      isProduction: false,
    });
    assert.equal(status.email.configured, true);
    assert.equal(status.email.hasPass, true);
    assert.equal('sms' in status, false);
    assert.equal(JSON.stringify(status).includes('super_secret_app_password'), false);
    assert.equal(JSON.stringify(status).toLowerCase().includes('msg91'), false);
  });

  it('enforces strong JWT_SECRET and WhatsApp secrets in production live mode', () => {
    assert.throws(
      () =>
        assertRequiredRuntimeEnv({
          MONGODB_URI: 'mongodb+srv://user:pass@example.mongodb.net/test',
          JWT_SECRET: 'too_short_secret',
          isProduction: true,
          clientOrigins: ['https://app.example.com'],
          NOTIFICATION_MODE: 'mock',
          WHATSAPP_PROVIDER: 'mock',
        }),
      /at least 32 characters/
    );

    assert.equal(isWhatsappConfigured({ WHATSAPP_ACCESS_TOKEN: '', WHATSAPP_PHONE_NUMBER_ID: '' }), false);
    assert.ok(
      getWhatsappConfigIssues(
        { WHATSAPP_ACCESS_TOKEN: 'tok', WHATSAPP_PHONE_NUMBER_ID: '123', WHATSAPP_VERIFY_TOKEN: '', WHATSAPP_APP_SECRET: '' },
        { requireWebhookSecrets: true }
      ).length === 2
    );
  });
});

describe('Email Notification Service (Nodemailer Gmail SMTP)', () => {
  const validConfig = {
    NOTIFICATION_MODE: 'live',
    isProduction: false,
    EMAIL_HOST: 'smtp.gmail.com',
    EMAIL_PORT: 587,
    EMAIL_SECURE: false,
    EMAIL_USER: 'alerts@example.com',
    EMAIL_PASS: 'abcd efgh ijkl mnop',
    EMAIL_FROM: 'alerts@example.com',
  };
  const silentLogger = { log: () => {}, warn: () => {}, error: () => {} };

  it('validates email addresses strictly', () => {
    assert.equal(isValidEmail('parent@example.com'), true);
    assert.equal(isValidEmail('  student.name+1@school.co.in  '), true);
    assert.equal(isValidEmail('not-an-email'), false);
    assert.equal(isValidEmail('bad@domain'), false);
    assert.equal(isValidEmail(''), false);
  });

  it('builds responsive HTML and plain-text attendance alerts with AttendAlert branding', () => {
    const absence = buildAttendanceEmailContent({
      studentName: 'Priya Menon',
      parentName: 'Suresh Menon',
      batchName: 'Class 10 Math',
      notificationType: 'ABSENCE_ALERT',
      date: '2026-12-26',
      scheduledTime: '4:00 PM',
      responseUrl: 'https://app.example.com/parent/respond?token=xyz',
    });
    assert.match(absence.subject, /Priya Menon/);
    assert.match(absence.html, /AttendAlert/);
    assert.match(absence.html, /Priya Menon/);
    assert.match(absence.html, /2026-12-26/);
    assert.match(absence.html, /4:00 PM/);
    assert.match(absence.html, /token=xyz/);
    assert.match(absence.text, /Priya Menon/);
    assert.match(absence.text, /token=xyz/);

    const late = buildAttendanceEmailContent({
      studentName: 'Aarav Patel',
      batchName: 'Class 10 Science',
      notificationType: 'LATE_ARRIVAL_ALERT',
      date: '2026-12-26',
      scheduledTime: '5:00 PM',
      arrivalTime: '5:20 PM',
      lateMinutes: 20,
    });
    assert.match(late.subject, /arrived late/i);
    assert.match(late.html, /5:20 PM/);
    assert.match(late.html, /20 minutes/);
    assert.match(late.text, /20 minutes/);

    const admin = buildAdminEmailContent({
      subject: 'AttendAlert System Alert',
      title: 'Test Notice',
      message: 'All systems nominal.',
      details: [{ label: 'Mode', value: 'Live' }],
    });
    assert.match(admin.html, /AttendAlert/);
    assert.match(admin.html, /All systems nominal/);
    assert.match(admin.text, /Mode: Live/);
  });

  it('rejects invalid email addresses without invoking SMTP', async () => {
    let called = false;
    const svc = createEmailService({
      config: validConfig,
      logger: silentLogger,
      transporterFactory: () => ({
        sendMail: async () => {
          called = true;
          return { messageId: 'should-not-happen' };
        },
        verify: async () => true,
      }),
    });
    const res = await svc.sendEmail({ to: 'invalid-email', subject: 'Hi', text: 'Body' });
    assert.equal(res.success, false);
    assert.equal(res.retryable, false);
    assert.equal(res.providerStatus, 'INVALID_EMAIL');
    assert.equal(called, false);
  });

  it('sends valid emails via Nodemailer transporter and formats sender header', async () => {
    let sentPayload;
    const svc = createEmailService({
      config: validConfig,
      logger: silentLogger,
      transporterFactory: () => ({
        sendMail: async (payload) => {
          sentPayload = payload;
          return { messageId: '<msg-123@gmail.com>', accepted: [payload.to], rejected: [] };
        },
        verify: async () => true,
      }),
    });

    const res = await svc.sendAttendanceAlert({
      to: 'parent@example.com',
      studentName: 'Priya Menon',
      batchName: 'Class 10 Math',
      notificationType: 'ABSENCE_ALERT',
      date: '2026-12-26',
      scheduledTime: '4:00 PM',
    });

    assert.equal(res.success, true);
    assert.equal(res.delivered, true);
    assert.equal(res.provider, 'email');
    assert.equal(res.providerMessageId, '<msg-123@gmail.com>');
    assert.equal(sentPayload.from, 'AttendAlert <alerts@example.com>');
    assert.equal(sentPayload.to, 'parent@example.com');
    assert.ok(sentPayload.html && sentPayload.text);
  });

  it('handles SMTP auth failure gracefully as non-retryable and redacts credentials', async () => {
    const svc = createEmailService({
      config: validConfig,
      logger: silentLogger,
      transporterFactory: () => ({
        sendMail: async () => {
          const e = new Error('535-5.7.8 Invalid login for abcd efgh ijkl mnop');
          e.code = 'EAUTH';
          e.responseCode = 535;
          throw e;
        },
        verify: async () => false,
      }),
    });

    const res = await svc.sendEmail({ to: 'parent@example.com', subject: 'Test', text: 'Body' });
    assert.equal(res.success, false);
    assert.equal(res.retryable, false);
    assert.equal(res.providerStatus, 'AUTH_FAILURE');
    assert.ok(!res.error.includes('abcd efgh ijkl mnop'));
  });

  it('handles SMTP connection timeout gracefully as retryable', async () => {
    const svc = createEmailService({
      config: validConfig,
      logger: silentLogger,
      transporterFactory: () => ({
        sendMail: async () => {
          const e = new Error('Connection timeout');
          e.code = 'ETIMEDOUT';
          throw e;
        },
        verify: async () => false,
      }),
    });

    const res = await svc.sendEmail({ to: 'parent@example.com', subject: 'Test', text: 'Body' });
    assert.equal(res.success, false);
    assert.equal(res.retryable, true);
    assert.equal(res.providerStatus, 'CONNECTION_TIMEOUT');
  });

  it('keeps optional WhatsApp Cloud API non-crashing and non-retryable when unconfigured', async () => {
    const res = await cloudWhatsappProvider.send({
      to: '+919876543210',
      message: 'Test',
      notificationType: 'ABSENCE_ALERT',
    });
    assert.equal(res.success, false);
    assert.equal(res.status, 'FAILED');
    assert.equal(res.retryable, false);
  });

  it('supports mock single test email and rejects invalid email address', async () => {
    const invalid = await sendSingleTestEmail({ to: 'not-valid', mode: 'mock' });
    assert.equal(invalid.success, false);

    const mocked = await sendSingleTestEmail({ to: 'parent@example.com', mode: 'mock' });
    assert.equal(mocked.success, true);
    assert.equal(mocked.isMock, true);
    assert.equal(mocked.deliveryConfirmed, false);
  });
});

describe('Role-Based Login Authentication (All 9 Matrix Cases)', () => {
  const cases = [
    { selected: 'admin', label: 'Administration', actual: 'ADMIN', allow: true },
    { selected: 'admin', label: 'Administration', actual: 'TEACHER', allow: false },
    { selected: 'admin', label: 'Administration', actual: 'STUDENT', allow: false },
    { selected: 'teacher', label: 'Teacher', actual: 'TEACHER', allow: true },
    { selected: 'teacher', label: 'Teacher', actual: 'ADMIN', allow: false },
    { selected: 'teacher', label: 'Teacher', actual: 'STUDENT', allow: false },
    { selected: 'student', label: 'Student', actual: 'STUDENT', allow: true },
    { selected: 'student', label: 'Student', actual: 'ADMIN', allow: false },
    { selected: 'student', label: 'Student', actual: 'TEACHER', allow: false },
  ];

  it('normalizes valid login roles and rejects unknown role strings', () => {
    assert.equal(
      loginSchema.parse({ email: 'user@example.com', password: 'Password1', role: 'admin' }).role,
      'ADMIN'
    );
    assert.equal(
      loginSchema.parse({ email: 'user@example.com', password: 'Password1', role: 'Teacher' }).role,
      'TEACHER'
    );
    assert.equal(
      loginSchema.parse({ email: 'user@example.com', password: 'Password1', role: 'STUDENT' }).role,
      'STUDENT'
    );
    const invalid = loginSchema.safeParse({
      email: 'user@example.com',
      password: 'Password1',
      role: 'superadmin',
    });
    assert.equal(invalid.success, false);
  });

  for (const tc of cases) {
    it(`${tc.label} login with ${tc.actual} account -> ${tc.allow ? 'ALLOW' : 'REJECT (403)'}`, () => {
      if (tc.allow) {
        assert.doesNotThrow(() => assertLoginRoleMatches(tc.actual, tc.selected));
      } else {
        assert.throws(
          () => assertLoginRoleMatches(tc.actual, tc.selected),
          (err) => {
            assert.equal(err.statusCode, 403);
            assert.equal(
              err.message,
              `Access denied. This account is not authorized for ${tc.label} login.`
            );
            return true;
          }
        );
      }
    });
  }

  it('loginUser returns 403 without generating token or updating lastLoginAt on role mismatch', async () => {
    const prevSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_for_role_tests_123456';
    const passwordHash = await hashPassword('CorrectPass123');
    let saved = false;
    const origFindOne = User.findOne;
    const origAuditCreate = AuditLog.create;
    const recordedActions = [];

    User.findOne = () => ({
      select: async () => ({
        _id: '507f1f77bcf86cd799439011',
        name: 'Teacher One',
        email: 'teacher@example.com',
        role: 'TEACHER',
        isActive: true,
        passwordHash,
        tokenVersion: 0,
        lastLoginAt: null,
        save: async () => {
          saved = true;
        },
        toJSON() {
          return {
            _id: this._id,
            name: this.name,
            email: this.email,
            role: this.role,
            isActive: this.isActive,
          };
        },
      }),
    });
    AuditLog.create = async (entry) => {
      recordedActions.push(entry.action);
      return entry;
    };

    try {
      await assert.rejects(
        () =>
          loginUser({
            email: 'teacher@example.com',
            password: 'CorrectPass123',
            role: 'admin',
            ip: '127.0.0.1',
          }),
        (err) => {
          assert.equal(err.statusCode, 403);
          assert.equal(
            err.message,
            'Access denied. This account is not authorized for Administration login.'
          );
          return true;
        }
      );
      assert.equal(saved, false);
      assert.deepEqual(recordedActions, ['LOGIN_ROLE_MISMATCH']);
    } finally {
      User.findOne = origFindOne;
      AuditLog.create = origAuditCreate;
      if (prevSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prevSecret;
    }
  });
});
