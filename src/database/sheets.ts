/**
 * Google Sheets database layer.
 *
 * Sheet tabs (one per entity):
 *   - email_events    → every classified email
 *   - payments        → payment tracking ledger
 *   - leads           → CRM-style lead pipeline
 *   - saas_tools      → SaaS cost tracker
 *   - processed_ids   → dedup — prevent reprocessing same email
 */
import { GoogleSpreadsheet, GoogleSpreadsheetRow } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import fs from 'fs';
import { config } from '../config';
import { logger } from '../logger';
import type { ClassifiedEmail } from '../classifier/types';

// ─── Sheet tab names ──────────────────────────────────────────────────────────

const SHEETS = {
  EMAIL_EVENTS: 'email_events',
  PAYMENTS: 'payments',
  LEADS: 'leads',
  SAAS: 'saas_tools',
  PROCESSED_IDS: 'processed_ids',
} as const;

// ─── Column headers ───────────────────────────────────────────────────────────

const HEADERS = {
  [SHEETS.EMAIL_EVENTS]: [
    'email_id', 'thread_id', 'processed_at', 'category', 'urgency',
    'subject', 'from', 'date', 'summary', 'action_required',
    'should_alert', 'label_applied',
  ],
  [SHEETS.PAYMENTS]: [
    'email_id', 'processed_at', 'direction', 'vendor', 'amount', 'currency',
    'status', 'due_date', 'subject', 'from',
  ],
  [SHEETS.LEADS]: [
    'email_id', 'processed_at', 'company_or_person', 'stage',
    'estimated_value', 'currency', 'follow_up_needed', 'follow_up_date',
    'notes', 'subject', 'from',
  ],
  [SHEETS.SAAS]: [
    'email_id', 'processed_at', 'tool_name', 'amount', 'currency',
    'billing_cycle', 'renewal_date', 'action', 'subject',
  ],
  [SHEETS.PROCESSED_IDS]: ['email_id', 'processed_at'],
};

// ─── Client singleton ─────────────────────────────────────────────────────────

let _doc: GoogleSpreadsheet | null = null;

async function getDoc(): Promise<GoogleSpreadsheet> {
  if (_doc) return _doc;

  const keyFile = JSON.parse(fs.readFileSync(config.sheets.serviceAccountKeyPath, 'utf8'));
  const auth = new JWT({
    email: keyFile.client_email,
    key: keyFile.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  _doc = new GoogleSpreadsheet(config.sheets.spreadsheetId, auth);
  await _doc.loadInfo();
  logger.info(`Connected to Google Sheet: "${_doc.title}"`);

  await ensureSheets(_doc);
  return _doc;
}

async function ensureSheets(doc: GoogleSpreadsheet): Promise<void> {
  for (const [sheetKey, sheetName] of Object.entries(SHEETS)) {
    let sheet = doc.sheetsByTitle[sheetName];
    if (!sheet) {
      sheet = await doc.addSheet({ title: sheetName, headerValues: HEADERS[sheetName as keyof typeof HEADERS] });
      logger.info(`Created sheet tab: ${sheetName}`);
    }
  }
}

// ─── Deduplication ────────────────────────────────────────────────────────────

const _processedCache = new Set<string>();

export async function isAlreadyProcessed(emailId: string): Promise<boolean> {
  // Fast path: in-memory cache
  if (_processedCache.has(emailId)) return true;

  const doc = await getDoc();
  const sheet = doc.sheetsByTitle[SHEETS.PROCESSED_IDS];
  const rows = await sheet.getRows<{ email_id: string }>();
  const exists = rows.some((r) => r.get('email_id') === emailId);

  if (exists) _processedCache.add(emailId);
  return exists;
}

async function markProcessed(emailId: string): Promise<void> {
  _processedCache.add(emailId);
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle[SHEETS.PROCESSED_IDS];
  await sheet.addRow({ email_id: emailId, processed_at: new Date().toISOString() });
}

// ─── Main write function ──────────────────────────────────────────────────────

export async function saveClassifiedEmail(email: ClassifiedEmail): Promise<void> {
  const doc = await getDoc();

  // 1. email_events (always)
  const eventsSheet = doc.sheetsByTitle[SHEETS.EMAIL_EVENTS];
  await eventsSheet.addRow({
    email_id: email.emailId,
    thread_id: email.threadId,
    processed_at: email.processedAt,
    category: email.category,
    urgency: email.urgency,
    subject: email.subject,
    from: email.from,
    date: email.date,
    summary: email.summary,
    action_required: email.actionRequired,
    should_alert: email.shouldAlert ? 'TRUE' : 'FALSE',
    label_applied: email.labelApplied,
  });

  // 2. payments
  if (email.payment) {
    const sheet = doc.sheetsByTitle[SHEETS.PAYMENTS];
    await sheet.addRow({
      email_id: email.emailId,
      processed_at: email.processedAt,
      direction: email.payment.direction,
      vendor: email.payment.vendor,
      amount: email.payment.amount ?? '',
      currency: email.payment.currency,
      status: email.payment.status,
      due_date: email.payment.dueDate ?? '',
      subject: email.subject,
      from: email.from,
    });
  }

  // 3. leads
  if (email.lead) {
    const sheet = doc.sheetsByTitle[SHEETS.LEADS];
    await sheet.addRow({
      email_id: email.emailId,
      processed_at: email.processedAt,
      company_or_person: email.lead.companyOrPerson,
      stage: email.lead.stage,
      estimated_value: email.lead.estimatedValue ?? '',
      currency: email.lead.currency,
      follow_up_needed: email.lead.followUpNeeded ? 'TRUE' : 'FALSE',
      follow_up_date: email.lead.followUpDate ?? '',
      notes: email.lead.notes,
      subject: email.subject,
      from: email.from,
    });
  }

  // 4. saas
  if (email.saas) {
    const sheet = doc.sheetsByTitle[SHEETS.SAAS];
    await sheet.addRow({
      email_id: email.emailId,
      processed_at: email.processedAt,
      tool_name: email.saas.toolName,
      amount: email.saas.amount ?? '',
      currency: email.saas.currency,
      billing_cycle: email.saas.billingCycle,
      renewal_date: email.saas.renewalDate ?? '',
      action: email.saas.action,
      subject: email.subject,
    });
  }

  await markProcessed(email.emailId);
  logger.debug(`Saved email ${email.emailId} → ${email.category}`);
}

// ─── Query helpers (for report building) ─────────────────────────────────────

export async function getEmailEventsSince(sinceDate: Date): Promise<Record<string, string>[]> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle[SHEETS.EMAIL_EVENTS];
  const rows = await sheet.getRows();
  return rows
    .filter((r) => new Date(r.get('processed_at')) >= sinceDate)
    .map((r) => rowToObject(r, HEADERS[SHEETS.EMAIL_EVENTS]));
}

export async function getPaymentsSince(sinceDate: Date): Promise<Record<string, string>[]> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle[SHEETS.PAYMENTS];
  const rows = await sheet.getRows();
  return rows
    .filter((r) => new Date(r.get('processed_at')) >= sinceDate)
    .map((r) => rowToObject(r, HEADERS[SHEETS.PAYMENTS]));
}

export async function getLeadsSince(sinceDate: Date): Promise<Record<string, string>[]> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle[SHEETS.LEADS];
  const rows = await sheet.getRows();
  return rows
    .filter((r) => new Date(r.get('processed_at')) >= sinceDate)
    .map((r) => rowToObject(r, HEADERS[SHEETS.LEADS]));
}

export async function getSaasSince(sinceDate: Date): Promise<Record<string, string>[]> {
  const doc = await getDoc();
  const sheet = doc.sheetsByTitle[SHEETS.SAAS];
  const rows = await sheet.getRows();
  return rows
    .filter((r) => new Date(r.get('processed_at')) >= sinceDate)
    .map((r) => rowToObject(r, HEADERS[SHEETS.SAAS]));
}

function rowToObject(row: GoogleSpreadsheetRow, headers: readonly string[]): Record<string, string> {
  const obj: Record<string, string> = {};
  for (const h of headers) obj[h] = row.get(h) ?? '';
  return obj;
}
