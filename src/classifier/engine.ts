/**
 * AI classification engine.
 * Calls OpenAI with structured output enforcement via response_format.
 */
import OpenAI from 'openai';
import { z } from 'zod';
import { config } from '../config';
import { logger } from '../logger';
import { SYSTEM_PROMPT, buildUserMessage } from './prompt';
import type { RawEmail } from '../gmail/client';
import type { ClassifiedEmail } from './types';

const openai = new OpenAI({ apiKey: config.openai.apiKey });

// ─── Zod schema for runtime validation ───────────────────────────────────────

const PaymentSchema = z.object({
  direction: z.enum(['INBOUND', 'OUTBOUND']),
  amount: z.number().nullable(),
  currency: z.string(),
  vendor: z.string(),
  dueDate: z.string().nullable(),
  status: z.enum(['PENDING', 'RECEIVED', 'OVERDUE', 'CANCELLED']),
}).nullable();

const LeadSchema = z.object({
  companyOrPerson: z.string(),
  stage: z.enum(['NEW', 'WARM', 'PROPOSAL', 'NEGOTIATION', 'CLOSED_WON', 'CLOSED_LOST']),
  followUpNeeded: z.boolean(),
  followUpDate: z.string().nullable(),
  estimatedValue: z.number().nullable(),
  currency: z.string(),
  notes: z.string(),
}).nullable();

const SaasSchema = z.object({
  toolName: z.string(),
  amount: z.number().nullable(),
  currency: z.string(),
  billingCycle: z.enum(['MONTHLY', 'ANNUAL', 'ONE_TIME', 'UNKNOWN']),
  renewalDate: z.string().nullable(),
  action: z.enum(['RENEWING', 'CANCELLED', 'UPGRADED', 'DOWNGRADED', 'NEW']),
}).nullable();

const CriticalSchema = z.object({
  issueType: z.enum(['COMPLIANCE', 'LEGAL', 'SECURITY', 'INFRASTRUCTURE', 'FINANCIAL_RISK', 'OTHER']),
  summary: z.string(),
  deadlineDate: z.string().nullable(),
  requiresLawyerOrCA: z.boolean(),
}).nullable();

const ClassificationResultSchema = z.object({
  category: z.enum(['CRITICAL', 'PAYMENT', 'LEAD', 'SAAS', 'TASK', 'INFO', 'NOISE']),
  urgency: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  summary: z.string(),
  actionRequired: z.string(),
  shouldAlert: z.boolean(),
  labelApplied: z.string(),
  payment: PaymentSchema.default(null),
  lead: LeadSchema.default(null),
  saas: SaasSchema.default(null),
  critical: CriticalSchema.default(null),
});

// ─── Main classify function ───────────────────────────────────────────────────

export async function classifyEmail(email: RawEmail): Promise<ClassifiedEmail> {
  const userMessage = buildUserMessage(
    email.subject,
    email.from,
    email.date,
    email.snippet,
    email.body,
  );

  let rawJson: string;

  try {
    const response = await openai.chat.completions.create({
      model: config.openai.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userMessage },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.1,   // low temp = consistent structured output
      max_tokens: 800,
    });

    rawJson = response.choices[0]?.message?.content ?? '{}';
  } catch (err) {
    logger.error('OpenAI API call failed', { emailId: email.id, err });
    return buildFallbackResult(email);
  }

  try {
    const parsed = JSON.parse(rawJson);
    const validated = ClassificationResultSchema.parse(parsed);

    return {
      emailId: email.id,
      threadId: email.threadId,
      processedAt: new Date().toISOString(),
      subject: email.subject,
      from: email.from,
      date: email.date,
      ...validated,
    };
  } catch (err) {
    logger.error('Classification parse/validation failed', { emailId: email.id, rawJson, err });
    return buildFallbackResult(email);
  }
}

/**
 * Batch classify with concurrency limit to avoid rate-limit bursts.
 */
export async function classifyBatch(
  emails: RawEmail[],
  concurrency = 5,
): Promise<ClassifiedEmail[]> {
  const results: ClassifiedEmail[] = [];

  for (let i = 0; i < emails.length; i += concurrency) {
    const chunk = emails.slice(i, i + concurrency);
    const classified = await Promise.all(chunk.map(classifyEmail));
    results.push(...classified);
    logger.info(`Classified ${Math.min(i + concurrency, emails.length)}/${emails.length} emails`);
  }

  return results;
}

// ─── Fallback (graceful degradation on API failure) ───────────────────────────

function buildFallbackResult(email: RawEmail): ClassifiedEmail {
  return {
    emailId: email.id,
    threadId: email.threadId,
    processedAt: new Date().toISOString(),
    subject: email.subject,
    from: email.from,
    date: email.date,
    category: 'INFO',
    urgency: 'LOW',
    summary: 'Classification failed — manual review needed.',
    actionRequired: 'Review email manually.',
    shouldAlert: false,
    labelApplied: 'FI/Info',
    payment: null,
    lead: null,
    saas: null,
    critical: null,
  };
}
