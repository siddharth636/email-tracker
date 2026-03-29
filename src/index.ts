/**
 * Founder Inbox System — Entry Point
 *
 * Modes:
 *   node dist/index.js              → start live scheduler (production)
 *   node dist/index.js --poll       → run one email poll immediately
 *   node dist/index.js --daily      → send daily brief now
 *   node dist/index.js --weekly     → send weekly report now
 *   node dist/index.js --auth       → Gmail OAuth flow (first-time setup)
 */
import { startScheduler } from './scheduler/jobs';
import { processNewEmails } from './flows/processEmails';
import { buildDailyBrief } from './reports/daily';
import { buildWeeklyReport } from './reports/weekly';
import { sendWhatsApp } from './whatsapp/sender';
import { saveGmailToken } from './gmail/auth';
import { logger } from './logger';
import fs from 'fs';

const args = process.argv.slice(2);

async function main(): Promise<void> {
  logger.info('Founder Inbox System starting...');

  // Ensure logs dir exists
  if (!fs.existsSync('logs')) fs.mkdirSync('logs', { recursive: true });

  try {
    if (args.includes('--auth')) {
      // Gmail OAuth: paste auth code from browser
      const authCode = args[args.indexOf('--auth') + 1];
      if (!authCode) {
        logger.error('Usage: node dist/index.js --auth <AUTH_CODE>');
        process.exit(1);
      }
      await saveGmailToken(authCode);
      logger.info('Gmail authorized successfully. Re-run without --auth to start.');
      return;
    }

    if (args.includes('--poll')) {
      logger.info('Running one-off email poll...');
      const results = await processNewEmails();
      logger.info(`Poll complete. Processed ${results.length} emails.`);
      return;
    }

    if (args.includes('--daily')) {
      logger.info('Sending daily brief...');
      const msg = await buildDailyBrief();
      logger.info(`\n${msg}\n`);
      await sendWhatsApp(msg);
      logger.info('Daily brief sent.');
      return;
    }

    if (args.includes('--weekly')) {
      logger.info('Sending weekly report...');
      const msg = await buildWeeklyReport();
      logger.info(`\n${msg}\n`);
      await sendWhatsApp(msg);
      logger.info('Weekly report sent.');
      return;
    }

    // Default: start live scheduler
    startScheduler();

    // Keep process alive
    process.on('SIGTERM', () => {
      logger.info('Received SIGTERM — shutting down gracefully');
      process.exit(0);
    });
    process.on('SIGINT', () => {
      logger.info('Received SIGINT — shutting down gracefully');
      process.exit(0);
    });

  } catch (err) {
    logger.error('Fatal error', { err });
    process.exit(1);
  }
}

main();
