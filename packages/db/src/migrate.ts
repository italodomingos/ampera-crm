import './env';
import { resolve } from 'node:path';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { db, closeDb } from './client';

// Alternativa ao `drizzle-kit migrate` (que usa spawn e falha no Windows com EPERM).
await migrate(db(), { migrationsFolder: resolve(process.cwd(), 'drizzle') });
console.log('migrations aplicadas');
await closeDb();
