import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, eq, or } from 'drizzle-orm';
import { db, produtos, tipoProduto } from '@ampera/db';
import { contem, count, dec, empresaDe, pageQuery, paged, paginate, uuidParam } from '../lib/http.js';

const base = z.object({
  codigo: z.string().trim().min(1),
  codigoBarras: z.string().optional(),
  tipo: z.enum(tipoProduto).default('MERCEARIA'),
  descricao: z.string().min(2),
  unidade: z.enum(['UN', 'KG', 'CX', 'PAR', 'LT', 'MT']).default('UN'),
  marca: z.string().optional(),
  grupo: z.string().optional(),
  ncm: z.string().regex(/^\d{8}$/, 'NCM deve ter 8 dígitos').optional(),
  cnae: z.string().optional(),
  cst: z.string().optional(),
  cfopPadrao: z.string().regex(/^\d{4}$/, 'CFOP deve ter 4 dígitos').optional(),
  tributado: z.boolean().default(true),
  ativo: z.boolean().default(true),
  precoCusto: dec.optional(),
  precoVendaPadrao: dec.optional(),
  garantiaMeses: z.number().int().min(0).max(120).optional(),
  voltagem: z.string().optional(),
  ampereHora: dec.optional(),
  obs: z.string().optional(),
});
const updateProduto = base.partial();

const listQuery = pageQuery.extend({
  busca: z.string().trim().min(1).optional(),
  tipo: z.enum(tipoProduto).optional(),
  ativo: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

export async function registerProdutoRoutes(app: FastifyInstance) {
  const d = () => db();

  async function produtoDaEmpresa(id: string, empresaId: string) {
    const [p] = await d().select().from(produtos).where(and(eq(produtos.id, id), eq(produtos.empresaId, empresaId))).limit(1);
    if (!p) throw app.httpErrors.notFound('produto não encontrado');
    return p;
  }

  app.get('/produtos', async (req) => {
    const q = listQuery.parse(req.query);
    const where = and(
      eq(produtos.empresaId, empresaDe(req)),
      q.tipo ? eq(produtos.tipo, q.tipo) : undefined,
      q.ativo !== undefined ? eq(produtos.ativo, q.ativo) : undefined,
      q.busca
        ? or(contem(produtos.descricao, q.busca), contem(produtos.codigo, q.busca), contem(produtos.codigoBarras, q.busca))
        : undefined,
    );
    const [rows, [tot]] = await Promise.all([
      d().select().from(produtos).where(where).orderBy(asc(produtos.descricao)).limit(paginate(q).limit).offset(paginate(q).offset),
      d().select({ n: count() }).from(produtos).where(where),
    ]);
    return paged(rows, tot!.n, q);
  });

  app.post('/produtos', async (req, reply) => {
    const [row] = await d().insert(produtos).values({ ...base.parse(req.body), empresaId: empresaDe(req) }).returning();
    return reply.code(201).send(row);
  });

  app.get('/produtos/:id', async (req) => produtoDaEmpresa(uuidParam.parse(req.params).id, empresaDe(req)));

  app.patch('/produtos/:id', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const body = updateProduto.parse(req.body);
    await produtoDaEmpresa(id, empresaDe(req));
    const [row] = await d().update(produtos).set({ ...body, atualizadoEm: new Date() }).where(eq(produtos.id, id)).returning();
    return row;
  });

  // Produto tem histórico de estoque/vendas: inativa em vez de apagar.
  app.delete('/produtos/:id', async (req) => {
    const { id } = uuidParam.parse(req.params);
    await produtoDaEmpresa(id, empresaDe(req));
    const [row] = await d().update(produtos).set({ ativo: false, atualizadoEm: new Date() }).where(eq(produtos.id, id)).returning();
    return row;
  });
}
