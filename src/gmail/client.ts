/**
 * Gmail API client — fetch, parse, label emails.
 */
import { google, gmail_v1 } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { getGmailAuth } from './auth';
import { config } from '../config';
import { logger } from '../logger';

export interface RawEmail {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  body: string;  // plain text, truncated to 4000 chars
  labelIds: string[];
}

let _auth: OAuth2Client | null = null;

async function getClient(): Promise<gmail_v1.Gmail> {
  if (!_auth) _auth = await getGmailAuth();
  return google.gmail({ version: 'v1', auth: _auth });
}

/**
 * Fetch unread emails since last known message ID (or last N hours).
 */
export async function fetchUnreadEmails(sinceHistoryId?: string): Promise<RawEmail[]> {
  const gmail = await getClient();

  const query = 'is:unread -category:promotions -category:social';
  const res = await gmail.users.messages.list({
    userId: 'me',
    q: query,
    maxResults: config.gmail.maxEmailsPerPoll,
  });

  const messages = res.data.messages ?? [];
  if (messages.length === 0) {
    logger.debug('No new unread emails');
    return [];
  }

  const emails: RawEmail[] = [];
  for (const msg of messages) {
    if (!msg.id) continue;
    try {
      const full = await gmail.users.messages.get({
        userId: 'me',
        id: msg.id,
        format: 'full',
      });
      const parsed = parseMessage(full.data);
      if (parsed) emails.push(parsed);
    } catch (err) {
      logger.error(`Failed to fetch email ${msg.id}`, { err });
    }
  }

  logger.info(`Fetched ${emails.length} unread emails`);
  return emails;
}

/**
 * Mark email as read (removes UNREAD label).
 */
export async function markAsRead(emailId: string): Promise<void> {
  const gmail = await getClient();
  await gmail.users.messages.modify({
    userId: 'me',
    id: emailId,
    requestBody: { removeLabelIds: ['UNREAD'] },
  });
}

/**
 * Apply a Gmail label by name (creates if not exists).
 */
export async function applyLabel(emailId: string, labelName: string): Promise<void> {
  const gmail = await getClient();

  // Get or create label
  const labelsRes = await gmail.users.labels.list({ userId: 'me' });
  let label = labelsRes.data.labels?.find((l) => l.name === labelName);
  if (!label) {
    const created = await gmail.users.labels.create({
      userId: 'me',
      requestBody: {
        name: labelName,
        labelListVisibility: 'labelShow',
        messageListVisibility: 'show',
      },
    });
    label = created.data;
  }

  if (!label.id) return;
  await gmail.users.messages.modify({
    userId: 'me',
    id: emailId,
    requestBody: { addLabelIds: [label.id] },
  });
}

// ─── Parsing helpers ──────────────────────────────────────────────────────────

function parseMessage(msg: gmail_v1.Schema$Message): RawEmail | null {
  if (!msg.id || !msg.payload) return null;

  const headers = msg.payload.headers ?? [];
  const get = (name: string) =>
    headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? '';

  const body = extractBody(msg.payload);

  return {
    id: msg.id,
    threadId: msg.threadId ?? '',
    subject: get('Subject'),
    from: get('From'),
    to: get('To'),
    date: get('Date'),
    snippet: msg.snippet ?? '',
    body: body.slice(0, 4000),  // cap to 4k chars for AI prompt
    labelIds: msg.labelIds ?? [],
  };
}

function extractBody(payload: gmail_v1.Schema$MessagePart): string {
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return Buffer.from(payload.body.data, 'base64').toString('utf8');
  }

  if (payload.parts) {
    // Prefer text/plain, fallback to text/html stripped
    for (const part of payload.parts) {
      if (part.mimeType === 'text/plain' && part.body?.data) {
        return Buffer.from(part.body.data, 'base64').toString('utf8');
      }
    }
    for (const part of payload.parts) {
      const nested = extractBody(part);
      if (nested) return nested;
    }
  }

  return '';
}
