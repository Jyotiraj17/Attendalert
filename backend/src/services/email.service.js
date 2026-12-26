import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { env, isEmailConfigured } from '../config/env.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
const SMTP_GREETING_TIMEOUT_MS = 10_000;
const SMTP_SOCKET_TIMEOUT_MS = 15_000;

export function isValidEmail(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 254) return false;
  return EMAIL_REGEX.test(trimmed);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function redactSensitive(text, secret) {
  if (!text) return '';
  let out = String(text);
  if (secret && typeof secret === 'string' && secret.trim()) {
    out = out.split(secret.trim()).join('[REDACTED]');
    // Also handle URL-encoded or whitespace-stripped variants of app passwords
    const compact = secret.replace(/\s+/g, '');
    if (compact.length >= 6) {
      out = out.split(compact).join('[REDACTED]');
    }
  }
  return out;
}

function classifySmtpError(err, config) {
  const code = err?.code || '';
  const responseCode = err?.responseCode;
  const rawMessage = err?.message || 'Unknown email delivery error';
  const safeMessage = redactSensitive(rawMessage, config?.EMAIL_PASS);

  if (
    code === 'EAUTH' ||
    responseCode === 535 ||
    responseCode === 534 ||
    /invalid login|username and password not accepted|authentication failed/i.test(safeMessage)
  ) {
    return {
      retryable: false,
      category: 'AUTH_FAILURE',
      message:
        'SMTP authentication failed. Verify EMAIL_USER and Gmail App Password (EMAIL_PASS).',
    };
  }

  if (
    code === 'ETIMEDOUT' ||
    code === 'ECONNABORTED' ||
    code === 'ESOCKET' ||
    code === 'ECONNECTION' ||
    code === 'ECONNRESET' ||
    /timeout|timed out/i.test(safeMessage)
  ) {
    return {
      retryable: true,
      category: 'CONNECTION_TIMEOUT',
      message: `SMTP connection timed out or was interrupted (${code || 'TIMEOUT'}).`,
    };
  }

  if (code === 'EENVELOPE' || responseCode === 550 || responseCode === 553) {
    return {
      retryable: false,
      category: 'INVALID_RECIPIENT',
      message: `Recipient email rejected by SMTP server: ${safeMessage}`,
    };
  }

  if (typeof responseCode === 'number' && responseCode >= 400 && responseCode < 500) {
    return {
      retryable: true,
      category: 'TEMPORARY_SMTP_ERROR',
      message: `Temporary SMTP error (${responseCode}): ${safeMessage}`,
    };
  }

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return {
      retryable: true,
      category: 'NETWORK_ERROR',
      message: `SMTP host could not be reached (${code}).`,
    };
  }

  return {
    retryable: true,
    category: 'SMTP_ERROR',
    message: safeMessage || 'Failed to send email via SMTP',
  };
}

function resolveFromAddress(config) {
  const configured = config.EMAIL_FROM?.trim();
  const user = config.EMAIL_USER?.trim();
  if (configured) {
    // If EMAIL_FROM is a bare email address, wrap with AttendAlert sender display name
    if (isValidEmail(configured)) {
      return `AttendAlert <${configured}>`;
    }
    return configured;
  }
  if (user) {
    return `AttendAlert <${user}>`;
  }
  return 'AttendAlert <noreply@attendalert.local>';
}

function renderEmailLayout({
  title,
  subtitle = 'Smart Tuition Attendance Notifications',
  badgeText = null,
  badgeColor = '#2563eb',
  badgeBg = '#eff6ff',
  bodyHtml,
  footerNote = 'This is an automated notification from AttendAlert. Please do not reply directly to this email.',
}) {
  const badgeHtml = badgeText
    ? `<span style="display:inline-block;padding:5px 12px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:0.03em;color:${badgeColor};background-color:${badgeBg};margin-bottom:14px;">${escapeHtml(badgeText)}</span>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 2px 8px rgba(15,23,42,0.05);">
          <tr>
            <td style="background:linear-gradient(135deg,#1d4ed8 0%,#4f46e5 100%);padding:24px 28px;color:#ffffff;">
              <div style="font-size:20px;font-weight:800;letter-spacing:-0.01em;margin:0;">AttendAlert</div>
              <div style="font-size:12px;color:#dbeafe;margin-top:4px;">${escapeHtml(subtitle)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${badgeHtml}
              <h1 style="margin:0 0 14px 0;font-size:21px;line-height:1.3;font-weight:700;color:#0f172a;">${escapeHtml(title)}</h1>
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">${escapeHtml(footerNote)}</p>
              <p style="margin:8px 0 0 0;font-size:11px;color:#94a3b8;">&copy; ${new Date().getFullYear()} AttendAlert. All rights reserved.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderDetailsTable(rows = []) {
  const validRows = rows.filter((row) => row && row.value !== undefined && row.value !== null && String(row.value).trim() !== '');
  if (validRows.length === 0) return '';

  const trHtml = validRows
    .map(
      (row, idx) => `
      <tr>
        <td style="padding:10px 14px;font-size:13px;color:#64748b;font-weight:600;width:40%;${idx > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">${escapeHtml(row.label)}</td>
        <td style="padding:10px 14px;font-size:13px;color:#0f172a;font-weight:600;${idx > 0 ? 'border-top:1px solid #e2e8f0;' : ''}">${escapeHtml(row.value)}</td>
      </tr>`
    )
    .join('');

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:18px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;border-collapse:separate;">${trHtml}</table>`;
}

function renderCtaButton({ url, label, color = '#2563eb' }) {
  if (!url) return '';
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
    <tr>
      <td align="center" style="border-radius:8px;background-color:${color};">
        <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(label)}</a>
      </td>
    </tr>
  </table>
  <p style="margin:0 0 12px 0;font-size:12px;color:#64748b;word-break:break-all;">
    If the button does not work, copy and paste this link into your browser:<br />
    <a href="${escapeHtml(url)}" style="color:#2563eb;">${escapeHtml(url)}</a>
  </p>`;
}

export function buildAttendanceEmailContent({
  studentName = 'Student',
  parentName = 'Parent',
  batchName = 'Tuition Batch',
  notificationType = 'ABSENCE_ALERT',
  date = null,
  scheduledTime = null,
  arrivalTime = null,
  lateMinutes = 0,
  responseUrl = null,
  centreName = 'AttendAlert Tuition Centre',
}) {
  const safeParent = parentName?.trim() || 'Parent';
  const safeStudent = studentName?.trim() || 'Student';
  const safeBatch = batchName?.trim() || 'Tuition Batch';

  if (notificationType === 'LATE_ARRIVAL_ALERT') {
    const subject = `AttendAlert: ${safeStudent} arrived late to ${safeBatch}`;
    const details = [
      { label: 'Student Name', value: safeStudent },
      { label: 'Batch', value: safeBatch },
      { label: 'Status', value: 'Late Arrival' },
      { label: 'Date', value: date || 'Today' },
      { label: 'Scheduled Time', value: scheduledTime || 'N/A' },
      { label: 'Arrival Time', value: arrivalTime || 'N/A' },
      { label: 'Late By', value: `${lateMinutes ?? 0} minutes` },
    ];

    const text = [
      `Dear ${safeParent},`,
      '',
      `This is to inform you that your child ${safeStudent} arrived late for class at ${centreName}.`,
      '',
      ...details.map((d) => `${d.label}: ${d.value}`),
      '',
      'Please contact the tuition centre if you have any questions.',
      '',
      '— AttendAlert Team',
    ].join('\n');

    const bodyHtml = `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">Dear ${escapeHtml(safeParent)},</p>
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Your child <strong>${escapeHtml(safeStudent)}</strong> has arrived at <strong>${escapeHtml(centreName)}</strong> and was marked late for today&rsquo;s session.
      </p>
      ${renderDetailsTable(details)}
      <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">Please contact the tuition centre if you have any questions.</p>
    `;

    return {
      subject,
      text,
      html: renderEmailLayout({
        title: 'Late Arrival Notification',
        badgeText: 'LATE ARRIVAL',
        badgeColor: '#b45309',
        badgeBg: '#fef3c7',
        bodyHtml,
      }),
    };
  }

  if (notificationType === 'PRESENT_CONFIRMATION') {
    const subject = `AttendAlert: ${safeStudent} is marked present for ${safeBatch}`;
    const details = [
      { label: 'Student Name', value: safeStudent },
      { label: 'Batch', value: safeBatch },
      { label: 'Status', value: 'Present' },
      { label: 'Date', value: date || 'Today' },
      { label: 'Scheduled Time', value: scheduledTime || 'N/A' },
      ...(arrivalTime ? [{ label: 'Checked-In Time', value: arrivalTime }] : []),
    ];

    const text = [
      `Dear ${safeParent},`,
      '',
      `Your child ${safeStudent} has been marked present for ${safeBatch} at ${centreName}.`,
      '',
      ...details.map((d) => `${d.label}: ${d.value}`),
      '',
      '— AttendAlert Team',
    ].join('\n');

    const bodyHtml = `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">Dear ${escapeHtml(safeParent)},</p>
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Attendance confirmed: your child <strong>${escapeHtml(safeStudent)}</strong> has been marked <strong>present</strong> for today&rsquo;s session.
      </p>
      ${renderDetailsTable(details)}
      <p style="margin:0;font-size:13px;line-height:1.6;color:#64748b;">Thank you for staying connected with ${escapeHtml(centreName)}.</p>
    `;

    return {
      subject,
      text,
      html: renderEmailLayout({
        title: 'Attendance Confirmation',
        badgeText: 'PRESENT',
        badgeColor: '#047857',
        badgeBg: '#d1fae5',
        bodyHtml,
      }),
    };
  }

  // Default: ABSENCE_ALERT
  const subject = `AttendAlert: Absence Alert for ${safeStudent} (${safeBatch})`;
  const details = [
    { label: 'Student Name', value: safeStudent },
    { label: 'Batch', value: safeBatch },
    { label: 'Status', value: 'Absent' },
    { label: 'Date', value: date || 'Today' },
    { label: 'Scheduled Time', value: scheduledTime || 'N/A' },
  ];

  const textLines = [
    `Dear ${safeParent},`,
    '',
    `Your child ${safeStudent} has been marked absent for today's class at ${centreName}.`,
    '',
    ...details.map((d) => `${d.label}: ${d.value}`),
    '',
    'Please let us know if you are already aware of the absence or wish to share a reason.',
  ];
  if (responseUrl) {
    textLines.push('', `Respond securely here: ${responseUrl}`);
  }
  textLines.push('', '— AttendAlert Team');

  const bodyHtml = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">Dear ${escapeHtml(safeParent)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
      Your child <strong>${escapeHtml(safeStudent)}</strong> has been marked <strong>absent</strong> for today&rsquo;s tuition class at <strong>${escapeHtml(centreName)}</strong>.
    </p>
    ${renderDetailsTable(details)}
    <p style="margin:0 0 6px 0;font-size:13px;line-height:1.6;color:#475569;">
      Please let us know if you are already aware of the absence or would like to request a callback from the teacher.
    </p>
    ${responseUrl ? renderCtaButton({ url: responseUrl, label: 'Respond to This Alert', color: '#dc2626' }) : ''}
  `;

  return {
    subject,
    text: textLines.join('\n'),
    html: renderEmailLayout({
      title: 'Student Absence Alert',
      badgeText: 'ABSENCE ALERT',
      badgeColor: '#b91c1c',
      badgeBg: '#fee2e2',
      bodyHtml,
    }),
  };
}

export function buildAdminEmailContent({
  subject = 'AttendAlert Admin Notification',
  title = 'Administrator Notification',
  message = '',
  details = [],
  actionUrl = null,
  actionLabel = 'Open Dashboard',
}) {
  const detailRows = Array.isArray(details)
    ? details
    : Object.entries(details || {}).map(([label, value]) => ({ label, value }));

  const textLines = [
    title,
    '',
    message,
  ];
  if (detailRows.length > 0) {
    textLines.push('', ...detailRows.map((d) => `${d.label}: ${d.value}`));
  }
  if (actionUrl) {
    textLines.push('', `${actionLabel}: ${actionUrl}`);
  }
  textLines.push('', `Sent at: ${new Date().toISOString()}`, '— AttendAlert System');

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#334155;">${escapeHtml(message).replace(/\n/g, '<br />')}</p>
    ${renderDetailsTable(detailRows)}
    ${actionUrl ? renderCtaButton({ url: actionUrl, label: actionLabel, color: '#2563eb' }) : ''}
  `;

  return {
    subject,
    text: textLines.join('\n'),
    html: renderEmailLayout({
      title,
      badgeText: 'ADMIN NOTICE',
      badgeColor: '#1d4ed8',
      badgeBg: '#dbeafe',
      bodyHtml,
    }),
  };
}

export function buildPasswordResetEmailContent({ name, resetUrl, expiresMinutes }) {
  const safeName = name?.trim() || 'User';
  const subject = 'Reset your AttendAlert password';

  const text = [
    `Hello ${safeName},`,
    '',
    'We received a request to reset your AttendAlert password.',
    `Use the link below within ${expiresMinutes} minutes to set a new password:`,
    resetUrl,
    '',
    'This link can only be used once. If you did not request a password reset, you can safely ignore this email.',
    '',
    '— AttendAlert Team',
  ].join('\n');

  const bodyHtml = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">Hello ${escapeHtml(safeName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
      We received a request to reset your AttendAlert account password. Click the button below to choose a new password.
    </p>
    ${renderCtaButton({ url: resetUrl, label: 'Reset Password', color: '#2563eb' })}
    <p style="margin:0;font-size:13px;line-height:1.6;color:#475569;">
      This link expires in <strong>${escapeHtml(expiresMinutes)} minutes</strong> and can only be used once.
    </p>
  `;

  return {
    subject,
    text,
    html: renderEmailLayout({
      title: 'Password Reset Request',
      badgeText: 'SECURITY',
      badgeColor: '#1d4ed8',
      badgeBg: '#dbeafe',
      bodyHtml,
      footerNote: 'If you did not request a password reset, you can safely ignore this email.',
    }),
  };
}

export function createEmailService({
  config = env,
  transporterFactory = (opts) => nodemailer.createTransport(opts),
  logger = console,
} = {}) {
  let cachedTransporter = null;

  function getTransporter({ forceNew = false } = {}) {
    if (cachedTransporter && !forceNew) return cachedTransporter;
    if (!isEmailConfigured(config)) return null;

    cachedTransporter = transporterFactory({
      host: config.EMAIL_HOST.trim(),
      port: Number(config.EMAIL_PORT) || 587,
      secure: Boolean(config.EMAIL_SECURE || Number(config.EMAIL_PORT) === 465),
      auth: {
        user: config.EMAIL_USER.trim(),
        pass: config.EMAIL_PASS.trim(),
      },
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    });

    return cachedTransporter;
  }

  async function verifyEmailConnection() {
    if (!isEmailConfigured(config)) {
      return {
        ok: false,
        configured: false,
        error: 'SMTP email credentials are not fully configured (EMAIL_HOST, EMAIL_USER, EMAIL_PASS).',
      };
    }

    try {
      const mailTransporter = getTransporter();
      await mailTransporter.verify();
      return {
        ok: true,
        configured: true,
        host: config.EMAIL_HOST.trim(),
        port: Number(config.EMAIL_PORT) || 587,
        secure: Boolean(config.EMAIL_SECURE || Number(config.EMAIL_PORT) === 465),
      };
    } catch (err) {
      const classified = classifySmtpError(err, config);
      logger.error(`[Email] SMTP connection verification failed (${classified.category}): ${classified.message}`);
      return {
        ok: false,
        configured: true,
        category: classified.category,
        error: classified.message,
      };
    }
  }

  async function sendEmail({
    to,
    subject,
    text,
    html,
    replyTo = undefined,
    metadata = {},
    allowMockFallback = true,
    forceLive = false,
    forceMock = false,
  }) {
    const recipient = typeof to === 'string' ? to.trim() : '';
    if (!isValidEmail(recipient)) {
      const error = 'Invalid recipient email address';
      logger.warn(`[Email] Skipped send: ${error}`);
      return {
        success: false,
        delivered: false,
        mocked: false,
        provider: 'email',
        providerMessageId: null,
        messageId: null,
        status: 'FAILED',
        providerStatus: 'INVALID_EMAIL',
        retryable: false,
        deliveryConfirmed: false,
        isMock: false,
        error,
      };
    }

    if (
      metadata?.simulateEmailFailure === true ||
      (metadata?.simulateFailureEmail &&
        recipient.toLowerCase() === String(metadata.simulateFailureEmail).toLowerCase())
    ) {
      logger.warn(`[Email:MOCK] Simulated failure for ${recipient}`);
      return {
        success: false,
        delivered: false,
        mocked: true,
        provider: 'mock',
        providerMessageId: null,
        messageId: null,
        status: 'FAILED',
        providerStatus: 'SIMULATED_FAILURE',
        retryable: metadata.simulateNonRetryable === true ? false : true,
        deliveryConfirmed: false,
        isMock: true,
        error: 'Simulated email delivery failure',
      };
    }

    const useMock =
      forceMock ||
      (!forceLive &&
        allowMockFallback &&
        (config.NOTIFICATION_MODE === 'mock' || !isEmailConfigured(config)));

    if (useMock) {
      if (config.isProduction && !isEmailConfigured(config)) {
        const error = 'SMTP email service is not configured';
        logger.error(`[Email] Cannot send email: ${error}`);
        return {
          success: false,
          delivered: false,
          mocked: false,
          provider: 'email',
          providerMessageId: null,
          messageId: null,
          status: 'FAILED',
          providerStatus: 'NOT_CONFIGURED',
          retryable: false,
          deliveryConfirmed: false,
          isMock: false,
          error,
        };
      }

      const mockId = `mock_email_${crypto.randomUUID()}`;
      logger.log(`[Email:MOCK] Sent "${subject}" to ${recipient} | id=${mockId}`);
      return {
        success: true,
        delivered: false,
        mocked: true,
        provider: 'mock',
        providerMessageId: mockId,
        messageId: mockId,
        status: 'SENT',
        providerStatus: 'MOCK_ACCEPTED',
        deliveryConfirmed: false,
        isMock: true,
      };
    }

    const mailTransporter = getTransporter();
    if (!mailTransporter) {
      const error = 'SMTP email service is not configured';
      logger.error(`[Email] Cannot send email: ${error}`);
      return {
        success: false,
        delivered: false,
        mocked: false,
        provider: 'email',
        providerMessageId: null,
        messageId: null,
        status: 'FAILED',
        providerStatus: 'NOT_CONFIGURED',
        retryable: false,
        deliveryConfirmed: false,
        isMock: false,
        error,
      };
    }

    try {
      const info = await mailTransporter.sendMail({
        from: resolveFromAddress(config),
        to: recipient,
        subject,
        text: text || undefined,
        html: html || undefined,
        ...(replyTo ? { replyTo } : {}),
      });

      const messageId = info?.messageId ? String(info.messageId) : null;
      return {
        success: true,
        delivered: true,
        mocked: false,
        provider: 'email',
        providerMessageId: messageId,
        messageId,
        status: 'SENT',
        providerStatus: 'ACCEPTED',
        deliveryConfirmed: false,
        isMock: false,
        accepted: info?.accepted || [],
        rejected: info?.rejected || [],
      };
    } catch (err) {
      const classified = classifySmtpError(err, config);
      logger.error(
        `[Email] Delivery failed to ${recipient} (${classified.category}): ${classified.message}`
      );
      return {
        success: false,
        delivered: false,
        mocked: false,
        provider: 'email',
        providerMessageId: null,
        messageId: null,
        status: 'FAILED',
        providerStatus: classified.category,
        retryable: classified.retryable,
        deliveryConfirmed: false,
        isMock: false,
        error: classified.message,
      };
    }
  }

  async function sendAttendanceAlert({
    to,
    studentName,
    parentName,
    batchName,
    notificationType = 'ABSENCE_ALERT',
    date,
    scheduledTime,
    arrivalTime,
    lateMinutes,
    responseUrl,
    centreName,
    metadata = {},
    allowMockFallback = true,
    forceLive = false,
    forceMock = false,
  }) {
    const content = buildAttendanceEmailContent({
      studentName,
      parentName,
      batchName,
      notificationType,
      date,
      scheduledTime,
      arrivalTime,
      lateMinutes,
      responseUrl,
      centreName,
    });

    return sendEmail({
      to,
      subject: content.subject,
      text: content.text,
      html: content.html,
      metadata,
      allowMockFallback,
      forceLive,
      forceMock,
    });
  }

  async function sendAdminNotification({
    to,
    subject,
    title,
    message,
    details = [],
    actionUrl = null,
    actionLabel = 'Open Dashboard',
    metadata = {},
    allowMockFallback = true,
    forceLive = false,
    forceMock = false,
  }) {
    const content = buildAdminEmailContent({
      subject,
      title,
      message,
      details,
      actionUrl,
      actionLabel,
    });

    return sendEmail({
      to,
      subject: content.subject,
      text: content.text,
      html: content.html,
      metadata,
      allowMockFallback,
      forceLive,
      forceMock,
    });
  }

  async function sendPasswordResetEmail({ to, name, resetUrl, expiresMinutes }) {
    const content = buildPasswordResetEmailContent({ name, resetUrl, expiresMinutes });
    // Password reset emails should send live whenever SMTP is configured, even if attendance NOTIFICATION_MODE is mock
    const hasSmtp = isEmailConfigured(config);
    return sendEmail({
      to,
      subject: content.subject,
      text: content.text,
      html: content.html,
      allowMockFallback: !hasSmtp,
      forceLive: hasSmtp,
    });
  }

  async function sendTestEmail({
    to,
    mode = 'mock',
    notificationType = 'ABSENCE_ALERT',
    variables = {},
  }) {
    const useLive = mode === 'live';
    const recipient = typeof to === 'string' ? to.trim() : '';

    if (!isValidEmail(recipient)) {
      return {
        success: false,
        mode: useLive ? 'live' : 'mock',
        provider: useLive ? 'email' : 'mock',
        status: 'FAILED',
        deliveryConfirmed: false,
        isMock: !useLive,
        error: 'A valid single email address is required',
      };
    }

    const safeVars = {
      studentName: 'Test Student',
      parentName: 'Test Parent',
      batchName: 'Test Batch',
      date: new Date().toISOString().slice(0, 10),
      scheduledTime: '4:00 PM',
      arrivalTime: '4:15 PM',
      lateMinutes: 15,
      responseUrl: '',
      ...(variables && typeof variables === 'object' ? variables : {}),
    };

    let result;
    if (notificationType === 'ADMIN_NOTIFICATION') {
      result = await sendAdminNotification({
        to: recipient,
        subject: 'AttendAlert Test Admin Notification',
        title: 'Email Notification Test',
        message: 'This is a test admin notification confirming your Gmail SMTP configuration is working properly.',
        details: [
          { label: 'Mode', value: useLive ? 'Live SMTP' : 'Mock' },
          { label: 'Timestamp', value: new Date().toISOString() },
        ],
        metadata: { testEmail: true },
        allowMockFallback: !useLive,
        forceLive: useLive,
        forceMock: !useLive,
      });
    } else {
      result = await sendAttendanceAlert({
        to: recipient,
        studentName: safeVars.studentName,
        parentName: safeVars.parentName,
        batchName: safeVars.batchName,
        notificationType,
        date: safeVars.date,
        scheduledTime: safeVars.scheduledTime,
        arrivalTime: safeVars.arrivalTime,
        lateMinutes: safeVars.lateMinutes,
        responseUrl: safeVars.responseUrl || null,
        metadata: { testEmail: true },
        allowMockFallback: !useLive,
        forceLive: useLive,
        forceMock: !useLive,
      });
    }

    return {
      success: result.success,
      mode: useLive ? 'live' : 'mock',
      to: recipient,
      provider: result.provider,
      providerMessageId: result.providerMessageId,
      status: result.status,
      providerStatus: result.providerStatus,
      deliveryConfirmed: false,
      isMock: result.isMock,
      ...(result.error ? { error: result.error } : {}),
      note: result.success
        ? useLive
          ? 'Email accepted by SMTP server. Please check the recipient inbox (and spam folder).'
          : 'Mock test email completed. No real email was sent.'
        : 'Test email failed.',
    };
  }

  return {
    verifyEmailConnection,
    sendEmail,
    sendAttendanceAlert,
    sendAdminNotification,
    sendPasswordResetEmail,
    sendTestEmail,
  };
}

const defaultEmailService = createEmailService();

export const verifyEmailConnection = defaultEmailService.verifyEmailConnection;
export const sendEmail = defaultEmailService.sendEmail;
export const sendAttendanceAlert = defaultEmailService.sendAttendanceAlert;
export const sendAdminNotification = defaultEmailService.sendAdminNotification;
export const sendPasswordResetEmail = defaultEmailService.sendPasswordResetEmail;
export const sendTestEmail = defaultEmailService.sendTestEmail;
