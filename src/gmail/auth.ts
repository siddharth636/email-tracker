/**
 * Gmail OAuth2 authentication.
 * First run: opens browser for consent → saves token.
 * Subsequent runs: loads token from disk.
 */
import fs from 'fs';
import path from 'path';
import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { config } from '../config';
import { logger } from '../logger';

// Scopes needed: read-only is sufficient for classification
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.modify', // to mark as read / label
];

export async function getGmailAuth(): Promise<OAuth2Client> {
  const credentials = JSON.parse(fs.readFileSync(config.gmail.credentialsPath, 'utf8'));
  const { client_secret, client_id, redirect_uris } = credentials.installed ?? credentials.web;

  const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

  if (fs.existsSync(config.gmail.tokenPath)) {
    const token = JSON.parse(fs.readFileSync(config.gmail.tokenPath, 'utf8'));
    oAuth2Client.setCredentials(token);

    // Auto-refresh if expired
    oAuth2Client.on('tokens', (tokens) => {
      if (tokens.refresh_token) {
        const existing = JSON.parse(fs.readFileSync(config.gmail.tokenPath, 'utf8'));
        fs.writeFileSync(config.gmail.tokenPath, JSON.stringify({ ...existing, ...tokens }));
        logger.info('Gmail token refreshed and saved');
      }
    });

    return oAuth2Client;
  }

  // First-time: generate auth URL for manual flow
  const authUrl = oAuth2Client.generateAuthUrl({ access_type: 'offline', scope: SCOPES });
  logger.warn(`Gmail not authorized. Open this URL and paste code:\n${authUrl}`);
  throw new Error('Gmail token missing. Run: npm run auth:gmail');
}

/**
 * One-time CLI: exchange auth code for token and save.
 */
export async function saveGmailToken(code: string): Promise<void> {
  const credentials = JSON.parse(fs.readFileSync(config.gmail.credentialsPath, 'utf8'));
  const { client_secret, client_id, redirect_uris } = credentials.installed ?? credentials.web;
  const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

  const { tokens } = await oAuth2Client.getToken(code);
  oAuth2Client.setCredentials(tokens);

  const dir = path.dirname(config.gmail.tokenPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(config.gmail.tokenPath, JSON.stringify(tokens));
  logger.info(`Gmail token saved to ${config.gmail.tokenPath}`);
}
