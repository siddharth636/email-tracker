/**
 * Cron job scheduler.
 * Registers and starts all recurring automation flows.
 *
 * Jobs:
 *  - emailPoll:    every 15 min during work hours → processNewEmails()
 *  - dailyBrief:   8:00 AM daily → buildDailyBrief() + sendWhatsApp()
 *  - weeklyReport: 8:30 AM Monday → buildWeeklyReport() + sendWhatsApp()
 */
import cron from 'node-cron';
import { config } from '../config';
import { logger } from '../logger';
import { processNewEmails } from '../flows/processEmails';
import { buildDailyBrief } from '../reports/daily';
import { buildWeeklyReport } from '../reports/weekly';
import { sendWhatsApp } from '../whatsapp/sender';

let _running = false;

export function startScheduler(): void {
  logger.info('Starting scheduler...');

  // ── Email poll ────────────────────────────────────────────────────────────
  cron.schedule(config.scheduler.emailPollCron, async () => {
    if (_running) {
      logger.warn('Previous poll still running — skipping this cycle');
      return;
    }
    _running = true;
    try {
      await processNewEmails();
    } catch (err) {
      logger.error('Email poll job failed', { err });
    } finally {
      _running = false;
    }
  });
  logger.info(`Email poll scheduled: ${config.scheduler.emailPollCron}`);

  // ── Daily brief ───────────────────────────────────────────────────────────
  cron.schedule(config.scheduler.dailyBriefCron, async () => {
    logger.info('Running daily brief job...');
    try {
      const message = await buildDailyBrief();
      await sendWhatsApp(message);
      logger.info('Daily brief sent');
    } catch (err) {
      logger.error('Daily brief job failed', { err });
    }
  });
  logger.info(`Daily brief scheduled: ${config.scheduler.dailyBriefCron}`);

  // ── Weekly report ─────────────────────────────────────────────────────────
  cron.schedule(config.scheduler.weeklyReportCron, async () => {
    logger.info('Running weekly report job...');
    try {
      const message = await buildWeeklyReport();
      await sendWhatsApp(message);
      logger.info('Weekly report sent');
    } catch (err) {
      logger.error('Weekly report job failed', { err });
    }
  });
  logger.info(`Weekly report scheduled: ${config.scheduler.weeklyReportCron}`);

  logger.info('All jobs scheduled. System is live.');
}
