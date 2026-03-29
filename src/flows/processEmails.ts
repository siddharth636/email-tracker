/**
 * Core automation flow: New Email Processing.
 *
 * Flow:
 *   1. Fetch unread emails from Gmail
 *   2. Skip already-processed (dedup)
 *   3. Classify each with AI
 *   4. Save to Sheets
 *   5. Apply Gmail label
 *   6. If shouldAlert → send WhatsApp immediately
 *   7. Mark as read
 */
import { fetchUnreadEmails, markAsRead, applyLabel } from '../gmail/client';
import { classifyBatch } from '../classifier/engine';
import { saveClassifiedEmail, isAlreadyProcessed } from '../database/sheets';
import { sendWhatsApp } from '../whatsapp/sender';
import { formatCriticalAlert } from '../whatsapp/formatter';
import { logger } from '../logger';
import type { ClassifiedEmail } from '../classifier/types';

export async function processNewEmails(): Promise<ClassifiedEmail[]> {
  logger.info('=== Starting email processing cycle ===');

  // Step 1: Fetch
  const raw = await fetchUnreadEmails();
  if (raw.length === 0) {
    logger.info('No new emails to process');
    return [];
  }

  // Step 2: Dedup
  const unprocessed = [];
  for (const email of raw) {
    if (!(await isAlreadyProcessed(email.id))) {
      unprocessed.push(email);
    } else {
      logger.debug(`Skipping already-processed email: ${email.id}`);
    }
  }

  if (unprocessed.length === 0) {
    logger.info('All fetched emails already processed');
    return [];
  }

  logger.info(`Processing ${unprocessed.length} new emails`);

  // Step 3: Classify (batch, concurrency=5)
  const classified = await classifyBatch(unprocessed, 5);

  // Steps 4–7: Persist + Label + Alert + Mark read
  const alerts: ClassifiedEmail[] = [];

  for (const email of classified) {
    try {
      // Save to Sheets
      await saveClassifiedEmail(email);

      // Apply Gmail label
      if (email.labelApplied) {
        await applyLabel(email.emailId, email.labelApplied);
      }

      // Instant WhatsApp alert
      if (email.shouldAlert) {
        alerts.push(email);
        const message = formatCriticalAlert(email);
        await sendWhatsApp(message);
        logger.info(`Alert sent for ${email.emailId} [${email.category}]`);
      }

      // Mark as read (so it doesn't show in next poll)
      await markAsRead(email.emailId);

      logger.info(`Processed ${email.emailId}: ${email.category} | ${email.urgency} | alert=${email.shouldAlert}`);
    } catch (err) {
      logger.error(`Failed to process classified email ${email.emailId}`, { err });
    }
  }

  logger.info(`=== Cycle complete: ${classified.length} processed, ${alerts.length} alerts sent ===`);
  return classified;
}
