import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { ageOn, localDateKey } from '@linkedit/core';
import type { Store } from '@linkedit/store';
import Fastify, { type FastifyError, type FastifyReply, type FastifyRequest } from 'fastify';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import type { Config } from './config.js';
import { registerLearnerRoutes } from './learner-routes.js';
import { ProjectError } from './project-service.js';
import { QuizError } from './quiz-service.js';

import { SESSION_COOKIE } from './session.js';
const STATE_COOKIE = 'oauth_state';
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days, in seconds

export function buildApp(config: Config, store: Store) {
  const app = Fastify({ logger: config.NODE_ENV !== 'test' });
  const secure = config.NODE_ENV === 'production';
  const google = new OAuth2Client(config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET, config.GOOGLE_REDIRECT_URI);

  app.register(cookie, { secret: config.SESSION_SECRET });
  app.register(rateLimit, { max: 100, timeWindow: '1 minute' });

  const cookieOpts = { path: '/', httpOnly: true, sameSite: 'lax' as const, secure, signed: true };

  function sessionUserId(req: FastifyRequest): string | null {
    const raw = req.cookies[SESSION_COOKIE];
    if (!raw) return null;
    const res = req.unsignCookie(raw);
    return res.valid ? res.value : null;
  }

  async function requireUser(req: FastifyRequest, reply: FastifyReply) {
    const id = sessionUserId(req);
    const user = id ? store.users.rows.find((u) => u.id === id) : undefined;
    if (!user) {
      reply.code(401).send({ error: 'Not signed in' });
      return null;
    }
    return user;
  }

  app.get('/health', async () => ({ ok: true, app: config.APP_NAME }));

  // --- Google sign-in: name, email and profile picture only ---
  const appHost = new URL(config.APP_URL).host;
  /** The address the browser used: a proxy such as Vercel passes it in x-forwarded-host. */
  const publicHost = (req: FastifyRequest) => String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '').split(',')[0]!.trim();

  app.get('/auth/google', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    // Google returns to APP_URL, so the state cookie must be set there: start again on that address.
    if (secure && publicHost(req) !== appHost) return reply.redirect(`${config.APP_URL}/auth/google`);
    const state = randomBytes(16).toString('hex');
    reply.setCookie(STATE_COOKIE, state, { ...cookieOpts, maxAge: 600 });
    const url = google.generateAuthUrl({ scope: ['openid', 'email', 'profile'], state, prompt: 'select_account' });
    return reply.redirect(url);
  });

  app.get('/auth/google/callback', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { code, state } = z.object({ code: z.string(), state: z.string() }).parse(req.query);
    const stored = req.cookies[STATE_COOKIE] ? req.unsignCookie(req.cookies[STATE_COOKIE]!) : null;
    reply.clearCookie(STATE_COOKIE, { path: '/' });
    if (!stored?.valid || stored.value !== state) {
      // Expired, reused or started elsewhere: back to the start page to sign in again.
      req.log.warn('Sign-in state did not match');
      return reply.redirect(`${config.APP_URL}/?signin=retry`);
    }

    const { tokens } = await google.getToken(code);
    const ticket = await google.verifyIdToken({ idToken: tokens.id_token!, audience: config.GOOGLE_CLIENT_ID });
    const p = ticket.getPayload();
    if (!p?.sub || !p.email || !p.email_verified) return reply.code(400).send({ error: 'Google account email not verified' });

    let user = store.users.rows.find((u) => u.googleId === p.sub);
    if (user) {
      if (user.email !== p.email || user.pictureUrl !== (p.picture ?? null)) {
        user.email = p.email;
        user.pictureUrl = p.picture ?? null;
        store.users.save(user);
      }
    } else {
      user = {
        id: store.newId(),
        googleId: p.sub,
        email: p.email,
        name: p.name ?? p.email,
        pictureUrl: p.picture ?? null,
        role: 'learner',
        ageBand: null,
        onboardedAt: null,
        dateOfBirth: null,
        createdAt: new Date(),
      };
      store.users.insert(user);
    }

    reply.setCookie(SESSION_COOKIE, user.id, { ...cookieOpts, maxAge: SESSION_MAX_AGE });
    return reply.redirect(user.onboardedAt ? `${config.APP_URL}/` : `${config.APP_URL}/welcome`);
  });

  app.post('/auth/logout', async (_req, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  // --- API ---
  app.get('/api/me', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { id, email, name, pictureUrl, role, ageBand, onboardedAt, createdAt } = user;
    // The look saved to the account, so it follows the learner to a new device.
    const settings = store.settings.rows.find((s) => s.userId === id);
    const appearance = settings ? { theme: settings.theme, mode: settings.mode } : null;
    // Age on the learner's own calendar day; null for accounts made before the date of birth was kept.
    const today = new Date(`${localDateKey(new Date(), settings?.timeZone ?? 'Africa/Lagos')}T00:00:00Z`);
    const age = user.dateOfBirth ? ageOn(new Date(`${user.dateOfBirth}T00:00:00Z`), today) : null;
    return { id, email, name, pictureUrl, role, ageBand, onboarded: onboardedAt !== null, joinedAt: createdAt.toISOString(), age, appearance };
  });

  registerLearnerRoutes(app, store, requireUser);

  // --- Built web app (production image) ---
  if (config.WEB_DIST && existsSync(config.WEB_DIST)) {
    app.register(fastifyStatic, { root: config.WEB_DIST, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api') && !req.url.startsWith('/auth')) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'Not found' });
    });
  }

  app.setErrorHandler((err: FastifyError, req, reply) => {
    if (err instanceof z.ZodError) return reply.code(400).send({ error: 'Invalid request', issues: err.issues });
    if (err instanceof QuizError || err instanceof ProjectError) return reply.code(err.status).send({ error: err.code });
    req.log.error(err);
    return reply.code(err.statusCode ?? 500).send({ error: err.statusCode ? err.message : 'Something went wrong' });
  });

  return app;
}
