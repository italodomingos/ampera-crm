import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { desc, eq, inArray } from 'drizzle-orm';
import { db, empresas, usuarioEmpresas } from '@ampera/db';
import { documentoSchema, uuidParam } from '../lib/http.js';

const createEmpresa = z.object({
  razaoSocial: z.string().min(3),
  nomeFantasia: z.string().optional(),
  cnpj: documentoSchema.refine((d) => d.length === 14, 'CNPJ inválido'),
  ie: z.string().optional(),
  cnae: z.string().optional(),
  regimeTributario: z.enum(['SIMPLES_NACIONAL', 'REGIME_NORMAL', 'MEI']).default('SIMPLES_NACIONAL'),
  uf: z.string().regex(/^[A-Z]{2}$/),
});

export async function registerEmpresaRoutes(app: FastifyInstance) {
  // Só as empresas às quais o usuário tem acesso.
  app.get('/empresas', async (req) =>
    db().select().from(empresas).where(inArray(empresas.id, req.auth!.empresas)).orderBy(desc(empresas.criadaEm)),
  );

  app.post('/empresas', async (req, reply) => {
    const body = createEmpresa.parse(req.body);
    const row = await db().transaction(async (tx) => {
      const [e] = await tx.insert(empresas).values(body).returning();
      // quem cria passa a ter acesso à nova empresa (vale a partir do próximo login)
      await tx.insert(usuarioEmpresas).values({ usuarioId: req.auth!.sub, empresaId: e!.id });
      return e!;
    });
    return reply.code(201).send(row);
  });

  app.get('/empresas/:id', async (req, reply) => {
    const { id } = uuidParam.parse(req.params);
    if (!req.auth!.empresas.includes(id)) return reply.code(404).send({ error: 'not_found' });
    const [row] = await db().select().from(empresas).where(eq(empresas.id, id)).limit(1);
    return row ?? reply.code(404).send({ error: 'not_found' });
  });
}
