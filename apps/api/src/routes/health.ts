import type { FastifyInstance } from 'fastify';
import { db, sql } from '@ampera/db';

export async function registerHealth(app: FastifyInstance) {
  app.get('/health', async (_req, reply) => {
    let dbOk = false;
    try {
      await db().execute(sql`SELECT 1`);
      dbOk = true;
    } catch {
      dbOk = false;
    }
    const status = dbOk ? 'ok' : 'degraded';
    return reply.code(dbOk ? 200 : 503).send({
      status,
      db: dbOk,
      uptimeS: Math.round(process.uptime()),
      ts: new Date().toISOString(),
    });
  });
}
