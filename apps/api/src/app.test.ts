import { MemorySheetClient, Store } from '@linkedit/store';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});
const app = buildApp(config, new Store(new MemorySheetClient()));

describe('api', () => {
  it('reports health', async () => {
    const res = await app.inject('/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, app: 'linkedIt' });
  });

  it('sends sign-in to Google with only basic scopes and a state cookie', async () => {
    const res = await app.inject('/auth/google');
    expect(res.statusCode).toBe(302);
    const url = new URL(res.headers.location as string);
    expect(url.hostname).toBe('accounts.google.com');
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    const setCookie = String(res.headers['set-cookie']);
    expect(setCookie).toContain('oauth_state=');
    expect(setCookie).toContain('HttpOnly');
  });

  it('rejects a callback whose state does not match', async () => {
    const res = await app.inject('/auth/google/callback?code=abc&state=forged');
    expect(res.statusCode).toBe(400);
  });

  it('refuses /api/me without a session', async () => {
    const res = await app.inject('/api/me');
    expect(res.statusCode).toBe(401);
  });
});
