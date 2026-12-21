import type { Store, User } from '@linkedit/store';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { overview, userDetail, usersList } from './admin-service.js';

type RequireUser = (req: FastifyRequest, reply: FastifyReply) => Promise<User | null>;

const idParams = z.object({ id: z.string().min(1).max(64) });

/** The admin view: every account, their sign-ins and progress, and the app's totals. Admins only. */
export function registerAdminRoutes(app: FastifyInstance, store: Store, requireUser: RequireUser) {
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

  app.get('/api/admin/overview', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    return overview(store, new Date());
  });

  app.get('/api/admin/users', async (req, reply) => {
    if (!(await requireAdmin(req, reply))) return;
    return { users: usersList(store) };
  });

  app.get('/api/admin/users/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const user = target(req, reply);
    if (!user) return;
    return userDetail(store, admin, user, new Date());
  });
}
