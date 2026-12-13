import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Carrega ../../.env (raiz do monorepo) sem depender de dotenv; não sobrescreve variáveis já definidas.
const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);
