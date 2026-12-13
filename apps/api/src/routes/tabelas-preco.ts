import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, eq } from 'drizzle-orm';
import { db, tabelasPreco, tabelaPrecoItens, produtos } from '@ampera/db';
import { decPositivo, empresaDe, uuidParam } from '../lib/http.js';

const tabelaBody = z.object({ nome: z.string().min(2), ativa: z.boolean().default(true) });
const itemBody = z.object({ preco: decPositivo, validoAte: z.coerce.date().optional() });
const itemParams = z.object({ id: z.string().uuid(), produtoId: z.string().uuid() });

export async function registerTabelaPrecoRoutes(app: FastifyInstance) {
  const d = () => db();

  async function tabelaDaEmpresa(id: string, empresaId: string) {
    const [t] = await d().select().from(tabelasPreco).where(and(eq(tabelasPreco.id, id), eq(tabelasPreco.empresaId, empresaId))).limit(1);
    if (!t) throw app.httpErrors.notFound('tabela não encontrada');
    return t;
  }

  app.get('/tabelas-preco', async (req) =>
    d().select().from(tabelasPreco).where(eq(tabelasPreco.empresaId, empresaDe(req))).orderBy(asc(tabelasPreco.nome)),
  );

  app.post('/tabelas-preco', async (req, reply) => {
    const [row] = await d().insert(tabelasPreco).values({ ...tabelaBody.parse(req.body), empresaId: empresaDe(req) }).returning();
    return reply.code(201).send(row);
  });

  app.patch('/tabelas-preco/:id', async (req) => {
    const { id } = uuidParam.parse(req.params);
    await tabelaDaEmpresa(id, empresaDe(req));
    const [row] = await d().update(tabelasPreco).set(tabelaBody.partial().parse(req.body)).where(eq(tabelasPreco.id, id)).returning();
    return row;
  });

  app.get('/tabelas-preco/:id/itens', async (req) => {
    const { id } = uuidParam.parse(req.params);
    await tabelaDaEmpresa(id, empresaDe(req));
    return d()
      .select({ produtoId: tabelaPrecoItens.produtoId, codigo: produtos.codigo, descricao: produtos.descricao, preco: tabelaPrecoItens.preco, validoAte: tabelaPrecoItens.validoAte })
      .from(tabelaPrecoItens)
      .innerJoin(produtos, eq(produtos.id, tabelaPrecoItens.produtoId))
      .where(eq(tabelaPrecoItens.tabelaId, id))
      .orderBy(asc(produtos.descricao));
  });

  // upsert do preço de um produto na tabela
  app.put('/tabelas-preco/:id/itens/:produtoId', async (req) => {
    const { id, produtoId } = itemParams.parse(req.params);
    const empresaId = empresaDe(req);
    await tabelaDaEmpresa(id, empresaId);
    const [prod] = await d().select({ id: produtos.id }).from(produtos).where(and(eq(produtos.id, produtoId), eq(produtos.empresaId, empresaId))).limit(1);
    if (!prod) throw app.httpErrors.notFound('produto não encontrado');
    const body = itemBody.parse(req.body);
    const [row] = await d()
      .insert(tabelaPrecoItens)
      .values({ tabelaId: id, produtoId, preco: body.preco, validoAte: body.validoAte })
      .onConflictDoUpdate({ target: [tabelaPrecoItens.tabelaId, tabelaPrecoItens.produtoId], set: { preco: body.preco, validoAte: body.validoAte ?? null } })
      .returning();
    return row;
  });

  app.delete('/tabelas-preco/:id/itens/:produtoId', async (req, reply) => {
    const { id, produtoId } = itemParams.parse(req.params);
    await tabelaDaEmpresa(id, empresaDe(req));
    const r = await d().delete(tabelaPrecoItens).where(and(eq(tabelaPrecoItens.tabelaId, id), eq(tabelaPrecoItens.produtoId, produtoId))).returning({ p: tabelaPrecoItens.produtoId });
    return r.length ? reply.code(204).send() : reply.code(404).send({ error: 'not_found' });
  });
}
