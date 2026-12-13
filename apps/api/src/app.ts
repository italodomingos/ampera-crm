import Fastify from 'fastify';
import cors from '@fastify/cors';
import sensible from '@fastify/sensible';
import jwt from '@fastify/jwt';
import { ZodError } from 'zod';
import { registerAuthRoutes } from './routes/auth.js';
import { registerEmpresaRoutes } from './routes/empresas.js';
import { registerHealth } from './routes/health.js';
import { registerPessoaRoutes } from './routes/pessoas.js';
import { registerProdutoRoutes } from './routes/produtos.js';
import { registerEstoqueRoutes } from './routes/estoque.js';
import { registerTabelaPrecoRoutes } from './routes/tabelas-preco.js';
import { registerVendaRoutes } from './routes/vendas.js';
import { registerContasReceberRoutes } from './routes/contas-receber.js';
import { registerCompraRoutes } from './routes/compras.js';
import { registerContasPagarRoutes } from './routes/contas-pagar.js';
import { registerGarantiaRoutes } from './routes/garantias.js';
import { registerOrdemServicoRoutes } from './routes/ordens-servico.js';
import { EstoqueInsuficiente } from './services/estoque.js';
import { RegraNegocio } from './lib/errors.js';

export async function buildApp() {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      transport:
        process.env.NODE_ENV === 'development'
          ? { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } }
          : undefined,
    },
  });

  await app.register(cors, { origin: true, credentials: true });
  await app.register(sensible);
  await app.register(jwt, {
    secret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
    sign: { expiresIn: process.env.JWT_EXPIRES ?? '8h' },
  });

  app.decorateRequest('empresaId', undefined);
  app.decorateRequest('auth', undefined);

  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof ZodError) return reply.code(422).send({ error: 'invalid_input', issues: err.issues });
    if (err instanceof RegraNegocio) return reply.code(err.statusCode).send({ error: err.code, message: err.message, detail: err.detail });
    if (err instanceof EstoqueInsuficiente) return reply.code(409).send({ error: 'estoque_insuficiente' });
    // Erros do Postgres (direto do postgres.js ou embrulhados em `cause` por versões novas do drizzle)
    const pg = err?.code && /^\d{5}$/.test(err.code) ? err : err?.cause;
    switch (pg?.code) {
      case '23505': return reply.code(409).send({ error: 'conflict', detail: pg.constraint_name ?? pg.detail });
      case '23503': return reply.code(409).send({ error: 'reference_violation', detail: pg.constraint_name ?? pg.detail });
      case '23514': return reply.code(422).send({ error: 'check_violation', detail: pg.constraint_name });
    }
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.message });
    req.log.error(err);
    return reply.code(500).send({ error: 'internal_error' });
  });

  app.get('/', async () => ({ name: 'Ampera API', version: '0.0.0', health: '/health' }));

  await registerHealth(app);
  await registerAuthRoutes(app);
  await registerEmpresaRoutes(app);
  await registerPessoaRoutes(app);
  await registerProdutoRoutes(app);
  await registerEstoqueRoutes(app);
  await registerTabelaPrecoRoutes(app);
  await registerVendaRoutes(app);
  await registerContasReceberRoutes(app);
  await registerCompraRoutes(app);
  await registerContasPagarRoutes(app);
  await registerGarantiaRoutes(app);
  await registerOrdemServicoRoutes(app);

  return app;
}
