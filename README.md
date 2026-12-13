# Ampera

Sistema de gestão para distribuidora de baterias (sucessor do sistema legado). Monorepo pnpm: `apps/api` (Fastify), `apps/web` (React + Vite), `packages/db` (Drizzle + Postgres).

## Rodar localmente

```bash
cp .env.example .env            # ajuste JWT_SECRET
docker compose up -d            # Postgres (porta 5434) e Redis (6379)
pnpm install
pnpm --filter @ampera/db db:migrate   # aplica as migrações
pnpm --filter @ampera/db db:seed      # cria empresa e admin (a senha é impressa uma vez)
pnpm --filter @ampera/db build        # a API consome o dist do pacote db

pnpm --filter @ampera/api dev         # API em http://127.0.0.1:4000
pnpm --filter @ampera/web dev         # Web em http://127.0.0.1:5173  <-- abra este
```

O front fala com a API por proxy (`/api` → `127.0.0.1:4000`), sem CORS.
Login do seed: `admin@ampera.local` (ou `SEED_ADMIN_EMAIL`); defina `SEED_ADMIN_PASSWORD` para escolher a senha.

## Testes

```bash
pnpm --filter @ampera/api test   # usa o banco separado <db>_test (criado sozinho)
pnpm --filter @ampera/web test
```
