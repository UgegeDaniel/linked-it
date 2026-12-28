import type { Store, User } from '@linkedit/store';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Config } from './config.js';
import type { Mailer } from './mailer.js';
import { minTestDays, scheduleBody, setMinTestDays, testDaysBody } from './schedule-service.js';
import { runDueEmails } from './scheduler.js';
import { defaultPassMark, passMarks, passMarksBody, setDefaultPassMark, setPassMarks, studentResults, unknownSubjects } from './results-service.js';
import { adminTest, deleteUserAsAdmin, editUser, EMAIL_KINDS, emailsSent, overview, testsList, userDetail, usersList } from './admin-service.js';
import { knownSubjects } from './learner-routes.js';

type RequireUser = (req: FastifyRequest, reply: FastifyReply) => Promise<User | null>;

const idParams = z.object({ id: z.string().min(1).max(64) });

const editBody = z
  .object({
    admin: z.boolean(),
    name: z.string().trim().min(1).max(80),
    firstName: z.string().trim().min(1).max(40),
    dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    parentEmail: z.string().trim().email().max(254),
    questionsPerDay: z.number().int().min(3).max(30),
    subjectIds: z.array(z.string()).min(1).max(10),
    testDays: testDaysBody,
    emails: scheduleBody,
  })
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');

/** The admin view: every account, their sign-ins and progress, and the app's totals. Admins only. */
export function registerAdminRoutes(app: FastifyInstance, store: Store, requireUser: RequireUser, email: { config: Config; mailer: Mailer | null }) {
  async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
    const user = await requireUser(req, reply);
    if (!user) return null;
    if (user.role !== 'admin') {
      reply.code(403).send({ error: 'not_an_admin' });
      return null;
    }
    return user;
  }

  function target(req: FastifyRequest, reply: FastifyReply): User | null {
    const { id } = idParams.parse(req.params);
    const user = store.users.rows.find((u) => u.id === id);
    if (!user) reply.code(404).send({ error: 'not_found' });
    return user ?? null;
  }

  // Sends whatever scheduled emails are due right now, as the 5-minute timer would. Works where the timer is off (local runs).
  app.post('/api/admin/emails/run', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    if (!email.mailer) return reply.code(503).send({ error: 'no_mailer' });
    return runDueEmails({ store, config: email.config, mailer: email.mailer, log: (msg) => req.log.info(msg) }, new Date());
  });

  // The outside scheduler's call (see CRON_SECRET in config.ts): keeps a free host awake and sends what's due.
  // runDueEmails never runs twice at once, so this can't race the built-in timer into a double send.
  const cronSecret = email.config.CRON_SECRET;
  if (cronSecret) {
    const digest = (s: string) => createHash('sha256').update(s).digest();
    const expected = digest(`Bearer ${cronSecret}`);
    // Its own scope, so it takes a POST with any content type (cron-job.org sends a form type) and ignores the body,
    // which it caps at 1 KB: nothing is read before the secret is checked.
    app.register(async (scope) => {
      scope.removeAllContentTypeParsers();
      scope.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: 1024 }, (_req, _body, done) => done(null, undefined));
      scope.post('/api/cron/emails', async (req, reply) => {
        const given = req.headers.authorization;
        if (typeof given !== 'string' || !timingSafeEqual(digest(given), expected)) return reply.code(401).send({ error: 'unauthorized' });
        if (!email.mailer) return reply.code(503).send({ error: 'no_mailer' });
        // Answer at once: cron-job.org gives up after 30 seconds, and a big batch can take longer.
        const log = req.log;
        runDueEmails({ store, config: email.config, mailer: email.mailer, log: (msg) => log.info(msg) }, new Date()).then(
          ({ sent, failed }) => (sent || failed) && log.info(`Scheduled emails (cron): ${sent} sent, ${failed} failed`),
          (err: Error) => log.error(`Scheduled emails (cron) stopped with an error: ${err.message}`),
        );
        return reply.code(202).send({ started: true });
      });
    });
  }

  // The fewest test days a week anyone may choose (the default is 4), and the default pass mark (50).
  const appConfig = () => ({ minTestDays: minTestDays(store), passMark: defaultPassMark(store) });

  app.get('/api/admin/config', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    return appConfig();
  });

  app.put('/api/admin/config', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const body = z
      .object({ minTestDays: z.number().int().min(1).max(7).optional(), passMark: z.number().int().min(1).max(100).optional() })
      .strict()
      .parse(req.body);
    if (body.minTestDays !== undefined) setMinTestDays(store, body.minTestDays);
    if (body.passMark !== undefined) setDefaultPassMark(store, body.passMark);
    return appConfig();
  });

  /** The target of a results or pass-marks route: a student, or 404. */
  function targetStudent(req: FastifyRequest, reply: FastifyReply): User | null {
    const user = target(req, reply);
    if (!user) return null;
    if (user.ageBand !== 'student' || !store.students.rows.some((s) => s.userId === user.id)) {
      reply.code(404).send({ error: 'not_found' });
      return null;
    }
    return user;
  }

  app.get('/api/admin/users/:id/results', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const user = targetStudent(req, reply);
    if (!user) return;
    const { range } = z.object({ range: z.enum(['30d', 'all']).default('30d') }).parse(req.query);
    return studentResults(store, user.id, new Date(), range);
  });

  app.get('/api/admin/users/:id/pass-marks', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const user = targetStudent(req, reply);
    if (!user) return;
    return passMarks(store, user.id);
  });

  app.put('/api/admin/users/:id/pass-marks', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const user = targetStudent(req, reply);
    if (!user) return;
    const body = passMarksBody.parse(req.body);
    if (unknownSubjects(store, body).length) return reply.code(400).send({ error: 'unknown_subjects' });
    setPassMarks(store, user.id, body, admin.id, new Date());
    return passMarks(store, user.id);
  });

  app.get('/api/admin/overview', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    return overview(store, new Date());
  });

  app.get('/api/admin/users', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    return { users: usersList(store, new Date()) };
  });

  app.get('/api/admin/tests', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const { range } = z.object({ range: z.enum(['week', 'all']).default('week') }).parse(req.query);
    return testsList(store, range, new Date());
  });

  app.get('/api/admin/tests/:id', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const test = adminTest(store, (req.params as { id: string }).id);
    if (!test) return reply.code(404).send({ error: 'not_found' });
    return test;
  });

  app.get('/api/admin/emails/:kind', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    const parsed = z.enum(EMAIL_KINDS).safeParse((req.params as { kind: string }).kind);
    if (!parsed.success) return reply.code(400).send({ error: 'bad_kind' });
    return { sends: emailsSent(store, parsed.data, new Date()) };
  });

  app.get('/api/admin/users/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const user = target(req, reply);
    if (!user) return;
    return userDetail(store, admin, user, new Date());
  });

  app.patch('/api/admin/users/:id', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const user = target(req, reply);
    if (!user) return;
    const now = new Date();
    const error = editUser(store, admin, user, editBody.parse(req.body), now, (ids) => knownSubjects(store, ids));
    if (error) return reply.code(400).send({ error });
    return userDetail(store, admin, user, now);
  });

  app.delete('/api/admin/users/:id', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const user = target(req, reply);
    if (!user) return;
    const error = deleteUserAsAdmin(store, admin, user, new Date());
    if (error) return reply.code(400).send({ error });
    return { ok: true };
  });
}
