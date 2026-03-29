/**
 * Daily brief builder.
 * Pulls last 24h data from Sheets, assembles DailyBriefData, formats message.
 */
import { format, subDays, startOfDay } from 'date-fns';
import {
  getEmailEventsSince,
  getPaymentsSince,
  getLeadsSince,
  getSaasSince,
} from '../database/sheets';
import { formatDailyBrief, type DailyBriefData } from '../whatsapp/formatter';
import { logger } from '../logger';

export async function buildDailyBrief(): Promise<string> {
  const since = startOfDay(new Date()); // from midnight today
  const dateLabel = format(new Date(), 'EEE MMM d, yyyy');

  logger.info('Building daily brief...');

  const [events, payments, leads, saas] = await Promise.all([
    getEmailEventsSince(since),
    getPaymentsSince(since),
    getLeadsSince(since),
    getSaasSince(since),
  ]);

  // Critical items
  const criticals = events.filter((e) => e.category === 'CRITICAL');

  // Payments
  const paymentsInbound = payments
    .filter((p) => p.direction === 'INBOUND')
    .map((p) => ({
      vendor: p.vendor,
      amount: p.amount ? parseFloat(p.amount) : null,
      currency: p.currency || 'INR',
      status: p.status,
    }));

  const paymentsOutbound = payments
    .filter((p) => p.direction === 'OUTBOUND')
    .map((p) => ({
      vendor: p.vendor,
      amount: p.amount ? parseFloat(p.amount) : null,
      currency: p.currency || 'INR',
      status: p.status,
    }));

  // Leads
  const newLeads = leads.map((l) => ({
    name: l.company_or_person,
    stage: l.stage,
    value: l.estimated_value
      ? `${l.currency} ${parseFloat(l.estimated_value).toLocaleString('en-IN')}`
      : '',
  }));

  // Follow-ups due today or overdue
  const followUps = leads
    .filter((l) => l.follow_up_needed === 'TRUE' && l.follow_up_date)
    .map((l) => ({ name: l.company_or_person, date: l.follow_up_date }));

  // SaaS
  const saasCosts = saas.map((s) => ({
    tool: s.tool_name,
    amount: s.amount ? parseFloat(s.amount) : null,
    currency: s.currency || 'USD',
    action: s.action,
  }));

  // Tasks
  const pendingTasks = events
    .filter((e) => e.category === 'TASK')
    .map((e) => ({ subject: e.subject, from: e.from }));

  const data: DailyBriefData = {
    date: dateLabel,
    totalEmails: events.length,
    criticalCount: criticals.length,
    criticalItems: criticals.map((c) => ({
      subject: c.subject,
      action: c.action_required,
    })),
    paymentsInbound,
    paymentsOutbound,
    newLeads,
    followUps,
    saasCosts,
    pendingTasks,
  };

  return formatDailyBrief(data);
}
