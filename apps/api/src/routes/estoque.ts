import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, or } from 'drizzle-orm';
import { db, locaisEstoque, estoqueSaldo, estoqueMovimentacoes, produtos } from '@ampera/db';
import { contem, count, dec, empresaDe, pageQuery, paged, paginate, uuidParam } from '../lib/http.js';
import { movimentar } from '../services/estoque.js';

const localBody = z.object({ codigo: z.string().trim().min(1), nome: z.string().min(2), ativo: z.boolean().default(true) });

const movBody = z
  .object({
    tipo: z.enum(['ENTRADA', 'SAIDA', 'AJUSTE', 'DEVOLUCAO', 'TRANSFERENCIA']),
    produtoId: z.string().uuid(),
    localId: z.string().uuid(),
    localDestinoId: z.string().uuid().optional(),
    quantidade: dec,
    custoUnitario: dec.optional(),
    documentoOrigem: z.string().optional(),
    motivo: z.string().optional(),
  })
  .superRefine((m, ctx) => {
    const q = Number(m.quantidade);
    if (q === 0) ctx.addIssue({ code: 'custom', path: ['quantidade'], message: 'quantidade não pode ser zero' });
    if (m.tipo !== 'AJUSTE' && q < 0) ctx.addIssue({ code: 'custom', path: ['quantidade'], message: 'use quantidade positiva (o tipo define o sentido)' });
    if (m.tipo === 'AJUSTE' && !m.motivo) ctx.addIssue({ code: 'custom', path: ['motivo'], message: 'ajuste exige motivo' });
    if (m.tipo === 'TRANSFERENCIA' && !m.localDestinoId) ctx.addIssue({ code: 'custom', path: ['localDestinoId'], message: 'obrigatório na transferência' });
  });

export async function registerEstoqueRoutes(app: FastifyInstance) {
  const d = () => db();

  // ---- locais ----
  app.get('/locais-estoque', async (req) =>
    d().select().from(locaisEstoque).where(eq(locaisEstoque.empresaId, empresaDe(req))).orderBy(asc(locaisEstoque.codigo)),
  );

  app.post('/locais-estoque', async (req, reply) => {
    const [row] = await d().insert(locaisEstoque).values({ ...localBody.parse(req.body), empresaId: empresaDe(req) }).returning();
    return reply.code(201).send(row);
  });

  app.patch('/locais-estoque/:id', async (req, reply) => {
    const { id } = uuidParam.parse(req.params);
    const [row] = await d()
      .update(locaisEstoque)
      .set(localBody.partial().parse(req.body))
      .where(and(eq(locaisEstoque.id, id), eq(locaisEstoque.empresaId, empresaDe(req))))
      .returning();
    return row ?? reply.code(404).send({ error: 'not_found' });
  });

  // ---- saldos (saldo não tem empresa_id: o escopo vem do produto) ----
  app.get('/estoque/saldos', async (req) => {
    const q = pageQuery
      .extend({ produtoId: z.string().uuid().optional(), localId: z.string().uuid().optional(), busca: z.string().trim().min(1).optional() })
      .parse(req.query);
    const where = and(
      eq(produtos.empresaId, empresaDe(req)),
      q.produtoId ? eq(estoqueSaldo.produtoId, q.produtoId) : undefined,
      q.localId ? eq(estoqueSaldo.localId, q.localId) : undefined,
      q.busca ? or(contem(produtos.descricao, q.busca), contem(produtos.codigo, q.busca)) : undefined,
    );
    const join = (qb: any) => qb.innerJoin(produtos, eq(produtos.id, estoqueSaldo.produtoId)).innerJoin(locaisEstoque, eq(locaisEstoque.id, estoqueSaldo.localId));
    const [rows, [tot]] = await Promise.all([
      join(
        d().select({
          produtoId: estoqueSaldo.produtoId,
          codigo: produtos.codigo,
          descricao: produtos.descricao,
          localId: estoqueSaldo.localId,
          local: locaisEstoque.nome,
          quantidade: estoqueSaldo.quantidade,
          reservado: estoqueSaldo.reservado,
          custoMedio: estoqueSaldo.custoMedio,
        }).from(estoqueSaldo),
      )
        .where(where)
        .orderBy(asc(produtos.descricao))
        .limit(paginate(q).limit)
        .offset(paginate(q).offset),
      join(d().select({ n: count() }).from(estoqueSaldo)).where(where),
    ]);
    return paged(rows, (tot as { n: number }).n, q);
  });

  // ---- movimentações ----
  app.get('/estoque/movimentacoes', async (req) => {
    const q = pageQuery.extend({ produtoId: z.string().uuid().optional(), localId: z.string().uuid().optional() }).parse(req.query);
    const where = and(
      eq(estoqueMovimentacoes.empresaId, empresaDe(req)),
      q.produtoId ? eq(estoqueMovimentacoes.produtoId, q.produtoId) : undefined,
      q.localId ? eq(estoqueMovimentacoes.localId, q.localId) : undefined,
    );
    const [rows, [tot]] = await Promise.all([
      d()
        .select({
          id: estoqueMovimentacoes.id,
          produtoId: estoqueMovimentacoes.produtoId,
          produtoCodigo: produtos.codigo,
          produtoDescricao: produtos.descricao,
          localId: estoqueMovimentacoes.localId,
          localNome: locaisEstoque.nome,
          tipo: estoqueMovimentacoes.tipo,
          quantidade: estoqueMovimentacoes.quantidade,
          custoUnitario: estoqueMovimentacoes.custoUnitario,
          documentoOrigem: estoqueMovimentacoes.documentoOrigem,
          motivo: estoqueMovimentacoes.motivo,
          criadoEm: estoqueMovimentacoes.criadoEm,
        })
        .from(estoqueMovimentacoes)
        .innerJoin(produtos, eq(produtos.id, estoqueMovimentacoes.produtoId))
        .innerJoin(locaisEstoque, eq(locaisEstoque.id, estoqueMovimentacoes.localId))
        .where(where)
        .orderBy(desc(estoqueMovimentacoes.criadoEm))
        .limit(paginate(q).limit)
        .offset(paginate(q).offset),
      d().select({ n: count() }).from(estoqueMovimentacoes).where(where),
    ]);
    return paged(rows, tot!.n, q);
  });

  app.post('/estoque/movimentacoes', async (req, reply) => {
    const body = movBody.parse(req.body);
    const rows = await movimentar({ ...body, empresaId: empresaDe(req), responsavelId: req.auth!.sub });
    return reply.code(201).send(rows);
  });
}
