import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
}

function optional(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

export const config = {
  gmail: {
    credentialsPath: path.resolve(optional('GMAIL_CREDENTIALS_PATH', './credentials/gmail-credentials.json')),
    tokenPath: path.resolve(optional('GMAIL_TOKEN_PATH', './credentials/gmail-token.json')),
    userEmail: optional('GMAIL_USER_EMAIL', 'me'),
    maxEmailsPerPoll: parseInt(optional('MAX_EMAILS_PER_POLL', '50'), 10),
  },
  openai: {
    apiKey: required('OPENAI_API_KEY'),
    model: optional('OPENAI_MODEL', 'gpt-4o-mini'),
  },
  sheets: {
    spreadsheetId: required('GOOGLE_SHEETS_SPREADSHEET_ID'),
    serviceAccountKeyPath: path.resolve(required('GOOGLE_SERVICE_ACCOUNT_KEY_PATH')),
  },
  twilio: {
    accountSid: required('TWILIO_ACCOUNT_SID'),
    authToken: required('TWILIO_AUTH_TOKEN'),
    from: optional('TWILIO_WHATSAPP_FROM', 'whatsapp:+14155238886'),
    to: required('FOUNDER_WHATSAPP_TO'),
  },
  scheduler: {
    emailPollCron: optional('EMAIL_POLL_CRON', '*/15 8-22 * * *'),
    dailyBriefCron: optional('DAILY_BRIEF_CRON', '0 8 * * *'),
    weeklyReportCron: optional('WEEKLY_REPORT_CRON', '30 8 * * 1'),
  },
  app: {
    env: optional('NODE_ENV', 'development'),
    logLevel: optional('LOG_LEVEL', 'info'),
  },
} as const;
