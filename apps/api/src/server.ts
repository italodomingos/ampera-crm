import 'dotenv/config';
import { buildApp } from './app.js';
import { closeDb } from '@ampera/db';

const port = Number(process.env.API_PORT ?? 4000);
const host = process.env.API_HOST ?? '0.0.0.0';

const app = await buildApp();

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

// Shutdown limpo: para de aceitar conexões e fecha o pool do Postgres.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    app.log.info(`${signal} recebido, encerrando…`);
    await app.close();
    await closeDb();
    process.exit(0);
  });
}
