/**
 * Canonical data types for classified email events.
 * Every classified email maps to one of these shapes.
 */

export type EmailCategory =
  | 'CRITICAL'    // compliance issues, failures, legal threats, server down
  | 'PAYMENT'     // invoices, payment received/due, subscription charges
  | 'LEAD'        // new prospect, deal enquiry, broker contact
  | 'SAAS'        // recurring tool cost, renewal, cancellation notice
  | 'TASK'        // action needed but not urgent (reply, review, sign)
  | 'INFO'        // FYI, receipts, read-later content
  | 'NOISE';      // newsletters, automated digests, promo — skip

export type Urgency = 'HIGH' | 'MEDIUM' | 'LOW';

export interface PaymentDetail {
  direction: 'INBOUND' | 'OUTBOUND';   // money coming in or going out
  amount: number | null;
  currency: string;                     // INR, USD, etc.
  vendor: string;
  dueDate: string | null;              // ISO date string
  status: 'PENDING' | 'RECEIVED' | 'OVERDUE' | 'CANCELLED';
}

export interface LeadDetail {
  companyOrPerson: string;
  stage: 'NEW' | 'WARM' | 'PROPOSAL' | 'NEGOTIATION' | 'CLOSED_WON' | 'CLOSED_LOST';
  followUpNeeded: boolean;
  followUpDate: string | null;
  estimatedValue: number | null;
  currency: string;
  notes: string;
}

export interface SaasDetail {
  toolName: string;
  amount: number | null;
  currency: string;
  billingCycle: 'MONTHLY' | 'ANNUAL' | 'ONE_TIME' | 'UNKNOWN';
  renewalDate: string | null;
  action: 'RENEWING' | 'CANCELLED' | 'UPGRADED' | 'DOWNGRADED' | 'NEW';
}

export interface CriticalDetail {
  issueType: 'COMPLIANCE' | 'LEGAL' | 'SECURITY' | 'INFRASTRUCTURE' | 'FINANCIAL_RISK' | 'OTHER';
  summary: string;
  deadlineDate: string | null;
  requiresLawyerOrCA: boolean;
}

export interface ClassifiedEmail {
  emailId: string;
  threadId: string;
  processedAt: string;             // ISO timestamp
  category: EmailCategory;
  urgency: Urgency;
  subject: string;
  from: string;
  date: string;
  actionRequired: string;          // single sentence, what to do
  summary: string;                 // 1-2 sentences, what happened
  payment: PaymentDetail | null;
  lead: LeadDetail | null;
  saas: SaasDetail | null;
  critical: CriticalDetail | null;
  shouldAlert: boolean;            // true = send WhatsApp immediately
  labelApplied: string;            // Gmail label
}
