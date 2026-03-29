/**
 * Weekly report builder.
 * Pulls last 7 days, computes financials, pipeline, SaaS burn, risks.
 */
import { format, subDays, startOfWeek } from 'date-fns';
import {
  getEmailEventsSince,
  getPaymentsSince,
  getLeadsSince,
  getSaasSince,
} from '../database/sheets';
import { formatWeeklyReport, type WeeklyReportData } from '../whatsapp/formatter';
import { logger } from '../logger';

export async function buildWeeklyReport(): Promise<string> {
  const since = subDays(new Date(), 7);
  const weekStart = format(since, 'MMM d');
  const weekEnd = format(new Date(), 'MMM d, yyyy');

  logger.info('Building weekly report...');

  const [events, payments, leads, saas] = await Promise.all([
    getEmailEventsSince(since),
    getPaymentsSince(since),
    getLeadsSince(since),
    getSaasSince(since),
  ]);

  // Email volume by category
  const byCategory: Record<string, number> = {};
  for (const e of events) {
    byCategory[e.category] = (byCategory[e.category] ?? 0) + 1;
  }

  // Financials — primary currency (INR assumed; adapt as needed)
  const primaryCurrency = 'INR';
  let totalInbound = 0;
  let totalOutbound = 0;
  const overduePayments: { vendor: string; amount: number | null }[] = [];

  for (const p of payments) {
    const amt = p.amount ? parseFloat(p.amount) : 0;
    if (p.direction === 'INBOUND') totalInbound += amt;
    else totalOutbound += amt;
    if (p.status === 'OVERDUE') overduePayments.push({ vendor: p.vendor, amount: amt || null });
  }

  // Pipeline
  const activeLeads = leads.filter((l) =>
    ['NEW', 'WARM', 'PROPOSAL', 'NEGOTIATION'].includes(l.stage),
  );
  const leadsWon = leads.filter((l) => l.stage === 'CLOSED_WON').length;
  const leadsLost = leads.filter((l) => l.stage === 'CLOSED_LOST').length;
  const pipelineValue = activeLeads.reduce(
    (sum, l) => sum + (l.estimated_value ? parseFloat(l.estimated_value) : 0),
    0,
  );

  // SaaS burn
  const saasToolMap: Record<string, number> = {};
  for (const s of saas) {
    const existing = saasToolMap[s.tool_name] ?? 0;
    saasToolMap[s.tool_name] = existing + (s.amount ? parseFloat(s.amount) : 0);
  }
  const topSaasTools = Object.entries(saasToolMap)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 6)
    .map(([tool, amount]) => ({ tool, amount }));
  const topSaasCost = topSaasTools.reduce((sum, s) => sum + (s.amount ?? 0), 0);

  // Risks — derive from criticals
  const criticals = events.filter((e) => e.category === 'CRITICAL');
  const biggestRisks = criticals.slice(0, 3).map((c) => c.summary);

  // Recommended actions — synthesized from overdue, high-urgency, follow-ups
  const recommendedActions: string[] = [];
  if (overduePayments.length > 0)
    recommendedActions.push(`Chase ${overduePayments.length} overdue payment(s)`);
  const proposalLeads = activeLeads.filter((l) => l.stage === 'PROPOSAL');
  if (proposalLeads.length > 0)
    recommendedActions.push(`Follow up on ${proposalLeads.length} proposal(s) — decision pending`);
  const dueFollowUps = leads.filter((l) => l.follow_up_needed === 'TRUE');
  if (dueFollowUps.length > 0)
    recommendedActions.push(`Schedule follow-ups: ${dueFollowUps.slice(0, 3).map((l) => l.company_or_person).join(', ')}`);
  if (criticals.length > 0)
    recommendedActions.push(`Resolve ${criticals.length} critical issue(s) in inbox`);

  const data: WeeklyReportData = {
    weekRange: `${weekStart} – ${weekEnd}`,
    totalEmails: events.length,
    byCategory,
    totalInbound,
    totalOutbound,
    currency: primaryCurrency,
    overduePayments,
    leadsWon,
    leadsLost,
    activeLeads: activeLeads.length,
    pipelineValue,
    topSaasCost,
    topSaasTools,
    biggestRisks,
    recommendedActions,
  };

  return formatWeeklyReport(data);
}
