/**
 * Twilio WhatsApp sender.
 * Handles message length (WhatsApp limit = 4096 chars) and retries.
 */
import twilio from 'twilio';
import { config } from '../config';
import { logger } from '../logger';

const client = twilio(config.twilio.accountSid, config.twilio.authToken);

const WA_MAX_LENGTH = 4096;

export async function sendWhatsApp(message: string): Promise<void> {
  const chunks = splitMessage(message, WA_MAX_LENGTH);

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const suffix = chunks.length > 1 ? `\n\n_(${i + 1}/${chunks.length})_` : '';

    await sendWithRetry(chunk + suffix, 3);

    // Small delay between multi-part messages
    if (i < chunks.length - 1) {
      await sleep(1000);
    }
  }
}

async function sendWithRetry(body: string, maxRetries: number): Promise<void> {
  let lastError: Error | undefined;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const msg = await client.messages.create({
        from: config.twilio.from,
        to: config.twilio.to,
        body,
      });
      logger.info(`WhatsApp sent: ${msg.sid} (${body.length} chars)`);
      return;
    } catch (err) {
      lastError = err as Error;
      logger.warn(`WhatsApp send attempt ${attempt} failed`, { err });
      if (attempt < maxRetries) await sleep(attempt * 2000);
    }
  }

  logger.error('WhatsApp send failed after all retries', { error: lastError?.message });
  throw lastError;
}

function splitMessage(text: string, maxLen: number): string[] {
  if (text.length <= maxLen) return [text];

  const chunks: string[] = [];
  const lines = text.split('\n');
  let current = '';

  for (const line of lines) {
    if ((current + '\n' + line).length > maxLen) {
      if (current) chunks.push(current.trim());
      current = line;
    } else {
      current = current ? current + '\n' + line : line;
    }
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
