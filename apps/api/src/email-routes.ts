import type { FastifyInstance } from 'fastify';
import type { Store } from '@linkedit/store';
import { z } from 'zod';
import type { Config } from './config.js';
import { readReportLink, readStopToken } from './email-links.js';
import { reportHistory, weeklyReport } from './report-service.js';

// The pages the scheduled emails link to: stopping an email, and the parent's full report.
// Anyone holding a link may use it, signed in or not, so every route checks the signature first.

const tokenParams = z.object({ token: z.string().min(10).max(400) });
const linkLimit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

export function registerEmailRoutes(app: FastifyInstance, store: Store, config: Config) {
  const secret = config.SESSION_SECRET;

  /** Who a stop link is for, and whether that email is already off. Null for a forged link or a deleted account. */
  function stopTarget(token: string) {
    const found = readStopToken(secret, token);
    if (!found) return null;
    const user = store.users.rows.find((u) => u.id === found.userId);
    if (!user) return null;
    const student = store.students.rows.find((s) => s.userId === user.id);
    const firstName = student?.firstName || user.name.split(' ')[0]!;
    if (found.kind === 'report') {
      if (!found.emailKey) return null;
      const key = found.emailKey;
      const stopped = store.sends.rows.some((r) => r.kind === 'report-stopped' && r.userId === user.id && r.key === key);
      return { ...found, user, firstName, settings: null, stopped };
    }
    const settings = store.settings.rows.find((s) => s.userId === user.id);
    if (!settings) return null;
    const stopped = found.kind === 'morning' ? !settings.morningReminder : !settings.eveningNudge;
    return { ...found, user, firstName, settings, stopped };
  }

  app.get('/api/stop/:token', linkLimit, async (req, reply) => {
    const target = stopTarget(tokenParams.parse(req.params).token);
    if (!target) return reply.code(404).send({ error: 'invalid_link' });
    return { kind: target.kind, firstName: target.firstName, stopped: target.stopped };
  });

  app.post('/api/stop/:token', linkLimit, async (req, reply) => {
    const target = stopTarget(tokenParams.parse(req.params).token);
    if (!target) return reply.code(404).send({ error: 'invalid_link' });
    if (!target.stopped) {
      if (target.kind === 'report') {
        store.sends.insert({ kind: 'report-stopped', userId: target.user.id, forDate: '', key: target.emailKey!, at: new Date() });
      } else {
        const settings = target.settings!;
        if (target.kind === 'morning') settings.morningReminder = false;
        else settings.eveningNudge = false;
        store.settings.save(settings);
      }
    }
    return { ok: true };
  });

  app.get('/api/report/:token', linkLimit, async (req, reply) => {
    const now = new Date();
    const found = readReportLink(secret, tokenParams.parse(req.params).token, now, (id) => store.students.rows.find((s) => s.userId === id));
    if (found === 'expired') return reply.code(410).send({ error: 'expired' });
    const user = found === 'invalid' ? undefined : store.users.rows.find((u) => u.id === found.student.userId);
    if (!user) return reply.code(404).send({ error: 'invalid_link' });
    return { report: weeklyReport(store, user, now), history: reportHistory(store, user, now) };
  });
}
