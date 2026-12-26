import axios from 'axios';
import { env } from '../../config/env.js';
import { normalizeIndianPhone, toProviderPhone } from '../../utils/phone.js';

const WHATSAPP_TIMEOUT_MS = 12_000;

function resolveTemplateName(notificationType, explicitTemplateName) {
  if (explicitTemplateName) return explicitTemplateName;
  if (notificationType === 'ABSENCE_ALERT') return env.WHATSAPP_ABSENCE_TEMPLATE_NAME;
  if (notificationType === 'LATE_ARRIVAL_ALERT') return env.WHATSAPP_LATE_TEMPLATE_NAME;
  if (notificationType === 'PRESENT_CONFIRMATION') return env.WHATSAPP_PRESENT_TEMPLATE_NAME;
  return null;
}

function isRetryableHttpError(err) {
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' || err.code === 'ECONNRESET') {
    return true;
  }
  if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
    return true;
  }
  const status = err.response?.status;
  if (!status) return true;
  return status === 429 || status >= 500;
}

export const cloudWhatsappProvider = {
  name: 'cloud',

  async send({ to, message, notificationType, templateName, templateParams = [], metadata = {} }) {
    if (!env.WHATSAPP_ACCESS_TOKEN?.trim() || !env.WHATSAPP_PHONE_NUMBER_ID?.trim()) {
      return {
        success: false,
        provider: 'cloud',
        providerMessageId: null,
        status: 'FAILED',
        retryable: false,
        deliveryConfirmed: false,
        error: 'WhatsApp Cloud API credentials are not configured (optional provider disabled)',
      };
    }

    const normalizedPhone = normalizeIndianPhone(String(to || ''));
    if (!normalizedPhone) {
      return {
        success: false,
        provider: 'cloud',
        providerMessageId: null,
        status: 'FAILED',
        retryable: false,
        deliveryConfirmed: false,
        error: 'Invalid Indian mobile number for WhatsApp message',
      };
    }

    const endpoint = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    const recipient = toProviderPhone(normalizedPhone);
    const resolvedTemplate = resolveTemplateName(notificationType, templateName);

    // Prefer approved WhatsApp templates for business-initiated notifications
    const useTemplate = Boolean(resolvedTemplate && metadata.useFreeformText !== true);

    const payload = useTemplate
      ? {
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'template',
          template: {
            name: resolvedTemplate,
            language: { code: env.WHATSAPP_TEMPLATE_LANG || 'en' },
            components:
              templateParams.length > 0
                ? [
                    {
                      type: 'body',
                      parameters: templateParams.map((value) => ({
                        type: 'text',
                        text: String(value),
                      })),
                    },
                  ]
                : undefined,
          },
        }
      : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: recipient,
          type: 'text',
          text: {
            preview_url: true,
            body: message,
          },
        };

    try {
      const response = await axios.post(endpoint, payload, {
        headers: {
          Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
        },
        timeout: WHATSAPP_TIMEOUT_MS,
      });

      const data = response.data || {};
      const messageId = data.messages?.[0]?.id || null;

      // HTTP 200 means Meta accepted the message for dispatch (SENT), NOT delivered.
      // Actual DELIVERED/READ/FAILED updates arrive via the webhook handler.
      return {
        success: Boolean(messageId),
        provider: 'cloud',
        providerMessageId: messageId,
        status: messageId ? 'SENT' : 'FAILED',
        retryable: messageId ? undefined : false,
        providerStatus: messageId ? 'ACCEPTED' : 'REJECTED',
        deliveryConfirmed: false,
        isMock: false,
        error: messageId ? undefined : 'WhatsApp Cloud API did not return a message ID',
        raw: data,
      };
    } catch (err) {
      const isTimeout = err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT';
      const apiError = isTimeout
        ? `WhatsApp Cloud API request timed out after ${WHATSAPP_TIMEOUT_MS}ms`
        : err.response?.data?.error?.message ||
          err.response?.data?.message ||
          err.message ||
          'WhatsApp Cloud API request failed';
      return {
        success: false,
        provider: 'cloud',
        providerMessageId: null,
        status: 'FAILED',
        retryable: isRetryableHttpError(err),
        deliveryConfirmed: false,
        error: apiError,
        raw: err.response?.status ? { httpStatus: err.response.status } : null,
      };
    }
  },
};
