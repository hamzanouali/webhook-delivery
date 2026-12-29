import Fastify from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';

const event = z.strictObject({
  type: z.string().trim().min(1).max(128),
  payload: z.record(z.string(), z.unknown()),
  destination: z.enum(['success', 'failure', 'slow']),
});

export function buildApi(db: Pick<Pool, 'query'>) {
  const app = Fastify({ bodyLimit: 64 * 1024 });

  app.get('/health', async () => {
    await db.query('SELECT 1');
    return { status: 'ok' };
  });

  app.post('/events', async (request, reply) => {
    const parsed = event.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ errors: parsed.error.issues });
    }

    const { type, payload, destination } = parsed.data;
    const { rows } = await db.query(
      'INSERT INTO deliveries (event_type, payload, destination) VALUES ($1, $2, $3) RETURNING id',
      [type, payload, destination],
    );
    const id: string = rows[0].id;
    return reply.code(202).header('Location', '/deliveries/' + id).send({ id });
  });

  app.get<{ Params: { id: string } }>('/deliveries/:id', async (request, reply) => {
    const id = z.uuid().safeParse(request.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid delivery ID' });

    const { rows } = await db.query(
      `SELECT id, event_type AS type, destination, created_at AS "createdAt",
              completed_at AS "completedAt", http_status AS "httpStatus", error,
              CASE WHEN completed_at IS NULL THEN 'pending'
                   WHEN http_status BETWEEN 200 AND 299 THEN 'delivered'
                   ELSE 'failed' END AS status
         FROM deliveries WHERE id = $1`,
      [id.data],
    );
    if (!rows.length) return reply.code(404).send({ error: 'Delivery not found' });
    return rows[0];
  });

  return app;
}
