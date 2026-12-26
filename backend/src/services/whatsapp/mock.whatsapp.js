import crypto from 'crypto';

export const mockWhatsappProvider = {
  name: 'mock',

  async send({ to, message, notificationType, metadata = {} }) {
    const simulatedFailure =
      metadata.simulateWhatsappFailure === true ||
      (metadata.simulateFailurePhone && to.endsWith(metadata.simulateFailurePhone));

    if (simulatedFailure) {
      console.warn(`[WhatsApp:MOCK] Simulated failure for ${to} (${notificationType})`);
      return {
        success: false,
        provider: 'mock',
        providerMessageId: null,
        status: 'FAILED',
        retryable: metadata.simulateNonRetryable === true ? false : true,
        deliveryConfirmed: false,
        isMock: true,
        error: 'Simulated WhatsApp delivery failure',
      };
    }

    const providerMessageId = `wamid.mock_${crypto.randomUUID()}`;
    console.log(`[WhatsApp:MOCK] Sent ${notificationType} to ${to} | id=${providerMessageId}`);
    console.log(`  Message: ${message.replace(/\n+/g, ' ')}`);

    return {
      success: true,
      provider: 'mock',
      providerMessageId,
      status: 'SENT',
      providerStatus: 'MOCK_ACCEPTED',
      deliveryConfirmed: false,
      isMock: true,
      raw: { mock: true },
    };
  },
};
