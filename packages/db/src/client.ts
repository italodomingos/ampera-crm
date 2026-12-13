import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index';

export type Database = PostgresJsDatabase<typeof schema>;

let _client: Database | undefined;
let _sql: postgres.Sql | undefined;

/**
 * Cliente de banco (singleton). `DATABASE_URL` é injetado pelo docker-compose
 * ou pelo ambiente local. Em desenvolvimento o mesmo processo reusa a conexão.
 */
export function db(): Database {
  if (!_client) {
    const url = process.env.DATABASE_URL ?? 'postgres://ampera:ampera@localhost:5434/ampera';
    _sql = postgres(url, { max: 10, idle_timeout: 30, onnotice: () => {} });
    _client = drizzle(_sql, { schema });
  }
  return _client;
}

/** Fecha o pool de conexões (chamar no shutdown do processo). */
export async function closeDb(): Promise<void> {
  if (_sql) {
    await _sql.end({ timeout: 5 });
    _sql = undefined;
    _client = undefined;
  }
}

export { schema };
