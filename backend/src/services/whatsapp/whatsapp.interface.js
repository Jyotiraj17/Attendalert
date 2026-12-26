/**
 * Contract for WhatsApp notification providers.
 * Every provider must implement:
 *   send({ to, message, notificationType, templateName, templateParams, metadata })
 * and return:
 *   { success: boolean, provider: string, providerMessageId: string|null, status: 'SENT'|'FAILED', error?: string, raw?: any }
 */
export function assertWhatsappProvider(provider) {
  if (!provider || typeof provider.send !== 'function') {
    throw new Error('WhatsApp provider must implement a send() method');
  }
  return provider;
}
