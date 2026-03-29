# Founder Inbox System — Setup Guide

## Prerequisites
- Node.js 20+
- Google Cloud project (for Gmail + Sheets APIs)
- OpenAI API key
- Twilio account with WhatsApp sandbox activated

---

## Step 1 — Google Cloud Setup

### Gmail OAuth (read emails)
1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Create project → Enable **Gmail API**
3. Credentials → Create → OAuth 2.0 Client ID → Desktop App
4. Download JSON → save as `credentials/gmail-credentials.json`

### Google Sheets (Service Account)
1. Same project → Enable **Google Sheets API**
2. Credentials → Create Service Account → download JSON key
3. Save as `credentials/sheets-service-account.json`
4. Create a new Google Sheet → copy the spreadsheet ID from the URL
5. Share the sheet with the service account email (Editor access)

---

## Step 2 — Environment

```bash
cp .env.example .env
# Fill in all values in .env
```

---

## Step 3 — Install

```bash
npm install
```

---

## Step 4 — Gmail Authorization (one-time)

```bash
# This will print an auth URL
npm run dev -- --auth
# Open the URL → authorize → copy the code
# Paste it back:
npm run dev -- --auth <PASTE_CODE_HERE>
```

---

## Step 5 — Test

```bash
# Test one poll cycle
npm run dev -- --poll

# Test daily brief (sends to WhatsApp)
npm run dev -- --daily

# Test weekly report
npm run dev -- --weekly
```

---

## Step 6 — Deploy

### Railway (recommended — easiest)
```bash
# Install Railway CLI
npm i -g @railway/cli
railway login
railway init
railway up

# Set env vars in Railway dashboard
# Upload credentials as Railway volumes or encode as base64 env vars
```

### Render
```bash
# Push to GitHub
# Connect repo in render.com
# Set env vars in Render dashboard
```

### Manual (VPS/EC2)
```bash
npm run build
NODE_ENV=production node dist/index.js
# Use PM2 for process management:
pm2 start dist/index.js --name founder-inbox
pm2 save && pm2 startup
```

---

## Handling Credentials on Server

Option A (recommended): Base64-encode credential files and inject as env vars:
```bash
# Encode
base64 -i credentials/gmail-credentials.json

# In code, decode at startup:
# GMAIL_CREDENTIALS_B64=<base64string>
```

Option B: Use Railway/Render Volumes to mount credential files.

---

## Costs (Monthly Estimate)

| Service | Usage | Cost |
|---------|-------|------|
| OpenAI GPT-4o-mini | ~3000 emails/mo | ~$1.50 |
| Twilio WhatsApp | ~100 messages/mo | ~$1.00 |
| Railway/Render | Worker | ~$5.00 |
| Google Sheets API | Free tier | $0 |
| Gmail API | Free | $0 |
| **Total** | | **~$7–10/mo** |
