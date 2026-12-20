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

  it('rejects a callback whose state does not match, sending the browser back to sign in again', async () => {
    const res = await app.inject('/auth/google/callback?code=abc&state=forged');
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('http://localhost:5173/?signin=retry');
    expect(String(res.headers['set-cookie'])).not.toContain('sid=');
  });

  describe('in production behind a proxy', () => {
    const prod = buildApp(
      loadConfig({
        NODE_ENV: 'production',
        SHEET_ID: 'test-sheet',
        GOOGLE_SERVICE_ACCOUNT_JSON: '{}',
        SESSION_SECRET: 'x'.repeat(32),
        GOOGLE_CLIENT_ID: 'test-client',
        GOOGLE_CLIENT_SECRET: 'test-secret',
        APP_URL: 'https://app.example.test',
        GOOGLE_REDIRECT_URI: 'https://app.example.test/auth/google/callback',
      }),
      new Store(new MemorySheetClient()),
    );

    it('moves a sign-in started on another address to the app address, setting no cookie there', async () => {
      const res = await prod.inject({ url: '/auth/google', headers: { host: 'api.example.test' } });
      expect(res.statusCode).toBe(302);
      expect(res.headers.location).toBe('https://app.example.test/auth/google');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('starts sign-in when the proxy says the browser is on the app address', async () => {
      const res = await prod.inject({ url: '/auth/google', headers: { host: 'api.example.test', 'x-forwarded-host': 'app.example.test' } });
      expect(new URL(res.headers.location as string).hostname).toBe('accounts.google.com');
      expect(String(res.headers['set-cookie'])).toContain('oauth_state=');
    });
  });

  it('refuses /api/me without a session', async () => {
    const res = await app.inject('/api/me');
    expect(res.statusCode).toBe(401);
  });
});
