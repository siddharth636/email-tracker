/**
 * WhatsApp message formatters.
 * All messages are founder-grade: concise, signal-only, action-first.
 *
 * Format spec:
 * - No fluff lines ("Hope this helps!")
 * - Emojis used sparingly as visual anchors, not decoration
 * - Every message ends with a clear action or "No action needed"
 */

import type { ClassifiedEmail } from '../classifier/types';

// ─── INSTANT ALERT (sent immediately on shouldAlert=true) ────────────────────

export function formatCriticalAlert(email: ClassifiedEmail): string {
  const urgencyEmoji = { HIGH: '🔴', MEDIUM: '🟡', LOW: '🟢' }[email.urgency];
  const catEmoji = {
    CRITICAL: '⚠️', PAYMENT: '💰', LEAD: '🎯',
    SAAS: '🔧', TASK: '📋', INFO: 'ℹ️', NOISE: '🔇',
  }[email.category];

  let lines = [
    `${urgencyEmoji} *${email.category}* ${catEmoji}`,
    `*From:* ${stripEmailBrackets(email.from)}`,
    `*Re:* ${truncate(email.subject, 60)}`,
    ``,
    `${email.summary}`,
    ``,
    `*→ Action:* ${email.actionRequired}`,
  ];

  if (email.payment) {
    const p = email.payment;
    const amt = p.amount ? `${p.currency} ${formatAmount(p.amount)}` : 'amount unknown';
    lines.push(`💳 ${p.direction === 'INBOUND' ? 'Incoming' : 'Outgoing'}: ${amt} — ${p.vendor} [${p.status}]`);
    if (p.dueDate) lines.push(`📅 Due: ${p.dueDate}`);
  }

  if (email.lead) {
    const l = email.lead;
    const val = l.estimatedValue ? ` | Est. ${l.currency} ${formatAmount(l.estimatedValue)}` : '';
    lines.push(`🎯 ${l.companyOrPerson} [${l.stage}]${val}`);
    if (l.followUpDate) lines.push(`📅 Follow-up: ${l.followUpDate}`);
  }

  if (email.critical) {
    const c = email.critical;
    lines.push(`⚠️ ${c.issueType}${c.requiresLawyerOrCA ? ' — needs CA/Lawyer' : ''}`);
    if (c.deadlineDate) lines.push(`🚨 Deadline: ${c.deadlineDate}`);
  }

  return lines.join('\n');
}

// ─── DAILY BRIEF (8 AM every morning) ───────────────────────────────────────

export interface DailyBriefData {
  date: string;
  totalEmails: number;
  criticalCount: number;
  criticalItems: { subject: string; action: string }[];
  paymentsInbound: { vendor: string; amount: number | null; currency: string; status: string }[];
  paymentsOutbound: { vendor: string; amount: number | null; currency: string; status: string }[];
  newLeads: { name: string; stage: string; value: string }[];
  followUps: { name: string; date: string }[];
  saasCosts: { tool: string; amount: number | null; currency: string; action: string }[];
  pendingTasks: { subject: string; from: string }[];
}

export function formatDailyBrief(data: DailyBriefData): string {
  const lines: string[] = [
    `📊 *FOUNDER BRIEF — ${data.date}*`,
    `${data.totalEmails} emails processed`,
    ``,
  ];

  // Critical
  if (data.criticalCount > 0) {
    lines.push(`🔴 *CRITICAL (${data.criticalCount})*`);
    for (const c of data.criticalItems) {
      lines.push(`• ${truncate(c.subject, 50)}`);
      lines.push(`  → ${c.action}`);
    }
    lines.push('');
  }

  // Payments
  const allPayments = [...data.paymentsInbound, ...data.paymentsOutbound];
  if (allPayments.length > 0) {
    lines.push(`💰 *PAYMENTS*`);
    for (const p of data.paymentsInbound) {
      const amt = p.amount ? `${p.currency} ${formatAmount(p.amount)}` : '?';
      lines.push(`  ↓ IN  ${p.vendor} — ${amt} [${p.status}]`);
    }
    for (const p of data.paymentsOutbound) {
      const amt = p.amount ? `${p.currency} ${formatAmount(p.amount)}` : '?';
      lines.push(`  ↑ OUT ${p.vendor} — ${amt} [${p.status}]`);
    }
    lines.push('');
  }

  // Leads
  if (data.newLeads.length > 0) {
    lines.push(`🎯 *LEADS (${data.newLeads.length})*`);
    for (const l of data.newLeads) {
      lines.push(`• ${l.name} [${l.stage}]${l.value ? ` — ${l.value}` : ''}`);
    }
    lines.push('');
  }

  // Follow-ups due
  if (data.followUps.length > 0) {
    lines.push(`📅 *FOLLOW-UPS DUE*`);
    for (const f of data.followUps) {
      lines.push(`• ${f.name} → ${f.date}`);
    }
    lines.push('');
  }

  // SaaS
  if (data.saasCosts.length > 0) {
    lines.push(`🔧 *SAAS*`);
    for (const s of data.saasCosts) {
      const amt = s.amount ? `${s.currency} ${formatAmount(s.amount)}` : '?';
      lines.push(`• ${s.tool} — ${amt} [${s.action}]`);
    }
    lines.push('');
  }

  // Pending tasks
  if (data.pendingTasks.length > 0) {
    lines.push(`📋 *TASKS (${data.pendingTasks.length})*`);
    for (const t of data.pendingTasks.slice(0, 5)) {
      lines.push(`• ${truncate(t.subject, 45)} ← ${stripEmailBrackets(t.from).split('@')[0]}`);
    }
    if (data.pendingTasks.length > 5) lines.push(`  …and ${data.pendingTasks.length - 5} more`);
    lines.push('');
  }

  if (data.criticalCount === 0 && allPayments.length === 0 && data.newLeads.length === 0) {
    lines.push(`✅ Clean inbox — no critical items`);
  }

  return lines.join('\n').trim();
}

// ─── WEEKLY REPORT ───────────────────────────────────────────────────────────

export interface WeeklyReportData {
  weekRange: string;            // e.g. "Mar 24 – Mar 30"
  totalEmails: number;
  byCategory: Record<string, number>;
  totalInbound: number;
  totalOutbound: number;
  currency: string;
  overduePayments: { vendor: string; amount: number | null }[];
  leadsWon: number;
  leadsLost: number;
  activeLeads: number;
  pipelineValue: number;
  topSaasCost: number;
  topSaasTools: { tool: string; amount: number | null }[];
  biggestRisks: string[];
  recommendedActions: string[];
}

export function formatWeeklyReport(data: WeeklyReportData): string {
  const lines: string[] = [
    `📈 *WEEKLY INTELLIGENCE — ${data.weekRange}*`,
    ``,
  ];

  // Volume
  lines.push(`*Volume:* ${data.totalEmails} emails`);
  const cats = Object.entries(data.byCategory)
    .filter(([, v]) => v > 0)
    .sort(([, a], [, b]) => b - a)
    .map(([k, v]) => `${k}:${v}`)
    .join(' · ');
  lines.push(`${cats}`);
  lines.push('');

  // Financials
  lines.push(`💰 *FINANCIALS*`);
  lines.push(`  In:  ${data.currency} ${formatAmount(data.totalInbound)}`);
  lines.push(`  Out: ${data.currency} ${formatAmount(data.totalOutbound)}`);
  lines.push(`  Net: ${data.currency} ${formatAmount(data.totalInbound - data.totalOutbound)}`);
  if (data.overduePayments.length > 0) {
    lines.push(`  🔴 Overdue:`);
    for (const p of data.overduePayments) {
      const amt = p.amount ? `${data.currency} ${formatAmount(p.amount)}` : '?';
      lines.push(`    • ${p.vendor} — ${amt}`);
    }
  }
  lines.push('');

  // Pipeline
  lines.push(`🎯 *PIPELINE*`);
  lines.push(`  Active: ${data.activeLeads} leads`);
  lines.push(`  Value:  ${data.currency} ${formatAmount(data.pipelineValue)}`);
  lines.push(`  Won: ${data.leadsWon} · Lost: ${data.leadsLost}`);
  lines.push('');

  // SaaS burn
  if (data.topSaasTools.length > 0) {
    lines.push(`🔧 *SAAS BURN: ${data.currency} ${formatAmount(data.topSaasCost)}/mo*`);
    for (const s of data.topSaasTools.slice(0, 4)) {
      const amt = s.amount ? `${data.currency} ${formatAmount(s.amount)}` : '?';
      lines.push(`  • ${s.tool} — ${amt}`);
    }
    lines.push('');
  }

  // Risks
  if (data.biggestRisks.length > 0) {
    lines.push(`⚠️ *RISKS*`);
    for (const r of data.biggestRisks) {
      lines.push(`  • ${r}`);
    }
    lines.push('');
  }

  // Actions
  if (data.recommendedActions.length > 0) {
    lines.push(`✅ *THIS WEEK — DO*`);
    data.recommendedActions.forEach((a, i) => {
      lines.push(`${i + 1}. ${a}`);
    });
  }

  return lines.join('\n').trim();
}

// ─── Utility ──────────────────────────────────────────────────────────────────

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function formatAmount(n: number): string {
  if (n >= 10_000_000) return `${(n / 10_000_000).toFixed(1)}Cr`;
  if (n >= 100_000) return `${(n / 100_000).toFixed(1)}L`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString('en-IN');
}

function stripEmailBrackets(from: string): string {
  // "John Doe <john@example.com>" → "John Doe"
  const match = from.match(/^(.+?)\s*</);
  return match ? match[1].trim() : from.split('@')[0];
}
