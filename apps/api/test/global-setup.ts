import { resolve } from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

// Cria o banco de teste (se faltar) e aplica as migrações do pacote db.
export default async function setup() {
  const url = new URL(process.env.DATABASE_URL!);
  const name = url.pathname.slice(1);
  if (!name.endsWith('_test')) throw new Error(`recusando rodar testes em banco que não termina com _test: ${name}`);

  const admin = new URL(url);
  admin.pathname = '/postgres';
  const sql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
  const [exists] = await sql`select 1 from pg_database where datname = ${name}`;
  if (!exists) await sql.unsafe(`create database "${name}"`);
  await sql.end();

  const conn = postgres(url.toString(), { max: 1, onnotice: () => {} });
  await migrate(drizzle(conn), { migrationsFolder: resolve(process.cwd(), '../../packages/db/drizzle') });
  await conn.end();
}
