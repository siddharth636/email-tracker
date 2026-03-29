# Founder Inbox System — Architecture

## System Overview

```
Gmail Inbox
    │
    ▼ (every 15 min, work hours)
┌─────────────────────┐
│  Gmail API Client   │  fetchUnreadEmails()
│  gmail/client.ts    │  markAsRead(), applyLabel()
└─────────────────────┘
    │ RawEmail[]
    ▼
┌─────────────────────┐
│  Dedup Check        │  isAlreadyProcessed()
│  database/sheets.ts │  processed_ids tab
└─────────────────────┘
    │ new emails only
    ▼
┌─────────────────────┐
│  AI Classifier      │  classifyBatch() → OpenAI GPT-4o-mini
│  classifier/engine  │  JSON response_format, Zod validation
└─────────────────────┘
    │ ClassifiedEmail[]
    ▼
┌─────────────────────┐
│  Google Sheets DB   │  saveClassifiedEmail()
│  database/sheets.ts │  email_events, payments, leads, saas_tools
└─────────────────────┘
    │
    ├── shouldAlert=true?
    │       ▼
    │  ┌─────────────────┐
    │  │ WhatsApp Alert  │  formatCriticalAlert() → sendWhatsApp()
    │  └─────────────────┘
    │
    └── applyLabel(), markAsRead()

Cron Jobs (node-cron):
  8:00 AM daily  → buildDailyBrief()  → sendWhatsApp()
  8:30 AM Monday → buildWeeklyReport() → sendWhatsApp()
```

---

## Data Model

### Sheet: email_events
| Field | Type | Description |
|-------|------|-------------|
| email_id | string | Gmail message ID (primary key) |
| thread_id | string | Gmail thread ID |
| processed_at | ISO datetime | When classified |
| category | enum | CRITICAL/PAYMENT/LEAD/SAAS/TASK/INFO/NOISE |
| urgency | enum | HIGH/MEDIUM/LOW |
| subject | string | Email subject |
| from | string | Sender |
| date | string | Email date |
| summary | string | 1-2 sentence AI summary |
| action_required | string | What to do (imperative) |
| should_alert | boolean | Was WhatsApp alert sent |
| label_applied | string | Gmail label applied |

### Sheet: payments
| Field | Type | Description |
|-------|------|-------------|
| email_id | string | FK → email_events |
| direction | INBOUND/OUTBOUND | Money flow |
| vendor | string | Company name |
| amount | number | Amount |
| currency | string | INR/USD/etc |
| status | enum | PENDING/RECEIVED/OVERDUE/CANCELLED |
| due_date | date | Payment due date |

### Sheet: leads
| Field | Type | Description |
|-------|------|-------------|
| email_id | string | FK → email_events |
| company_or_person | string | Lead name |
| stage | enum | NEW/WARM/PROPOSAL/NEGOTIATION/CLOSED_WON/CLOSED_LOST |
| estimated_value | number | Deal value |
| follow_up_needed | boolean | Needs follow-up |
| follow_up_date | date | When to follow up |
| notes | string | AI-extracted context |

### Sheet: saas_tools
| Field | Type | Description |
|-------|------|-------------|
| tool_name | string | Product name |
| amount | number | Cost |
| billing_cycle | enum | MONTHLY/ANNUAL/ONE_TIME |
| renewal_date | date | Renewal date |
| action | enum | RENEWING/CANCELLED/UPGRADED |

---

## Classification Categories

| Category | Trigger | Alert? |
|----------|---------|--------|
| CRITICAL | Compliance, legal, infra failure | Always |
| PAYMENT | Invoice, payment, subscription | If >₹10K or OVERDUE |
| LEAD | New inquiry, broker, demo request | If PROPOSAL/NEGOTIATION |
| SAAS | Tool renewal, cancellation | If >$100 or cancelled |
| TASK | Needs reply/review | No |
| INFO | FYI only | No |
| NOISE | Newsletters, promo | No (skipped) |

---

## WhatsApp Message Examples

### Critical Alert
```
🔴 CRITICAL ⚠️
From: GST Department
Re: Notice: Pending GST Return — Dec 2024

Your GST return for Dec 2024 is overdue. ₹25,000 penalty if not filed by Mar 31.

→ Action: File GST return immediately or engage CA

⚠️ COMPLIANCE — needs CA/Lawyer
🚨 Deadline: 2024-03-31
```

### Daily Brief
```
📊 FOUNDER BRIEF — Mon Mar 29, 2026
14 emails processed

🔴 CRITICAL (1)
• Notice: Pending GST Return — Dec 2024
  → File GST return immediately or engage CA

💰 PAYMENTS
  ↓ IN  Prestige Developers — INR 5L [RECEIVED]
  ↑ OUT AWS — USD 340 [PENDING]

🎯 LEADS (3)
• Brigade Group [PROPOSAL] — INR 12L
• Vatika Ltd [WARM]
• Nitin Sharma / Broker [NEW]

📅 FOLLOW-UPS DUE
• Brigade Group → 2026-03-30

🔧 SAAS
• GitHub Copilot — USD 19 [RENEWING]
```

### Weekly Report
```
📈 WEEKLY INTELLIGENCE — Mar 23 – Mar 29, 2026

Volume: 67 emails
PAYMENT:12 · LEAD:8 · SAAS:5 · TASK:9 · CRITICAL:2 · INFO:31

💰 FINANCIALS
  In:  INR 18.5L
  Out: INR 4.2L
  Net: INR 14.3L
  🔴 Overdue:
    • DLF Vendors — INR 2.5L

🎯 PIPELINE
  Active: 6 leads
  Value:  INR 45L
  Won: 1 · Lost: 0

🔧 SAAS BURN: USD 487/mo
  • Vercel — USD 200
  • Linear — USD 96
  • GitHub — USD 84

⚠️ RISKS
  • GST return overdue — penalty risk
  • AWS billing spike 40% MoM

✅ THIS WEEK — DO
1. Chase 1 overdue payment(s)
2. Follow up on 2 proposal(s) — decision pending
3. Resolve 2 critical issue(s) in inbox
```

---

## Scaling Path

| Stage | What changes |
|-------|-------------|
| MVP (now) | Google Sheets DB, Twilio sandbox, Railway |
| Month 2 | PostgreSQL (Supabase), proper Gmail webhook (push notifications vs. poll) |
| Month 3 | Multi-inbox support (team), web dashboard |
| Month 6 | Productize as "Primekit Intelligence" — sell to other founders |
