import { defineConfig } from 'vitest/config';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Carrega ../../.env e aponta os testes para um banco SEPARADO (<db>_test); o banco de desenvolvimento nunca é tocado.
const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);
const dev = new URL(process.env.DATABASE_URL ?? 'postgres://ampera:ampera@localhost:5434/ampera');
const testDb = `${dev.pathname.slice(1).replace(/_test$/, '')}_test`;
dev.pathname = `/${testDb}`;
process.env.DATABASE_URL = dev.toString(); // vale para o globalSetup (processo principal) e herdado pelos workers

export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.ts'],
    env: { DATABASE_URL: dev.toString(), JWT_SECRET: 'test-secret', LOG_LEVEL: 'silent' },
    fileParallelism: false, // todos os arquivos compartilham o mesmo banco de teste
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
