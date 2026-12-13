import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, eq, gte, lte, or, sql } from 'drizzle-orm';
import { db, contasPagar, pessoas, statusTitulo } from '@ampera/db';
import { contem, count, decPositivo, empresaDe, pageQuery, paged, paginate, uuidParam } from '../lib/http.js';
import { RegraNegocio } from '../lib/errors.js';
import { fromUnits, toUnits } from '../lib/dinheiro.js';
import { hojeBR, proximoNumero } from '../lib/numeracao.js';

const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)), 'data inválida');
const FORMAS = ['DINHEIRO', 'PIX', 'DEBITO', 'CREDITO', 'BOLETO', 'CHEQUE', 'TRANSFERENCIA'] as const;

const listQuery = pageQuery.extend({
  status: z.enum(statusTitulo).optional(),
  credorId: z.string().uuid().optional(),
  busca: z.string().trim().min(1).optional(),
  vencimentoDe: dataISO.optional(),
  vencimentoAte: dataISO.optional(),
  vencidas: z.enum(['true']).optional(),
});
const novoBody = z.object({
  credorId: z.string().uuid(),
  titulo: z.string().min(2),
  valor: decPositivo,
  vencimento: dataISO,
  formaPagamento: z.enum(FORMAS).optional(),
});
const baixaBody = z.object({
  valor: decPositivo.optional(), // padrão: o que falta
  formaPagamento: z.enum(FORMAS),
});

export async function registerContasPagarRoutes(app: FastifyInstance) {
  const d = () => db();
  const restante = (c: { valor: string; pagoValor: string | null }) => toUnits(c.valor) - toUnits(c.pagoValor ?? '0');

  app.get('/contas-pagar', async (req) => {
    const q = listQuery.parse(req.query);
    const where = and(
      eq(contasPagar.empresaId, empresaDe(req)),
      q.status ? eq(contasPagar.status, q.status) : undefined,
      q.credorId ? eq(contasPagar.credorId, q.credorId) : undefined,
      q.vencimentoDe ? gte(contasPagar.vencimento, q.vencimentoDe) : undefined,
      q.vencimentoAte ? lte(contasPagar.vencimento, q.vencimentoAte) : undefined,
      q.vencidas ? and(eq(contasPagar.status, 'ABERTO'), sql`${contasPagar.vencimento} < ${hojeBR}`) : undefined,
      q.busca ? or(contem(contasPagar.numero, q.busca), contem(contasPagar.titulo, q.busca), contem(pessoas.razaoSocial, q.busca)) : undefined,
    );
    const [rows, [tot]] = await Promise.all([
      d().select({
        id: contasPagar.id, numero: contasPagar.numero, credorId: contasPagar.credorId, credorNome: pessoas.razaoSocial, origem: contasPagar.origem,
        origemRef: contasPagar.origemRef, titulo: contasPagar.titulo, valor: contasPagar.valor, pagoValor: contasPagar.pagoValor, vencimento: contasPagar.vencimento,
        status: contasPagar.status, pagoEm: contasPagar.pagoEm, formaPagamento: contasPagar.formaPagamento,
        vencido: sql<boolean>`(${contasPagar.status} = 'ABERTO' and ${contasPagar.vencimento} < ${hojeBR})`,
      })
        .from(contasPagar).innerJoin(pessoas, eq(pessoas.id, contasPagar.credorId)).where(where)
        .orderBy(asc(contasPagar.vencimento), asc(contasPagar.numero)).limit(paginate(q).limit).offset(paginate(q).offset),
      d().select({ n: count() }).from(contasPagar).innerJoin(pessoas, eq(pessoas.id, contasPagar.credorId)).where(where),
    ]);
    return paged(rows, tot!.n, q);
  });

  // Totais para o painel (valores exatos calculados no banco).
  app.get('/contas-pagar/resumo', async (req) => {
    const empresaId = empresaDe(req);
    const [r] = await d().select({
      emAberto: sql<string>`coalesce(sum(${contasPagar.valor} - coalesce(${contasPagar.pagoValor}, 0)) filter (where ${contasPagar.status} = 'ABERTO'), 0)::text`,
      vencido: sql<string>`coalesce(sum(${contasPagar.valor} - coalesce(${contasPagar.pagoValor}, 0)) filter (where ${contasPagar.status} = 'ABERTO' and ${contasPagar.vencimento} < ${hojeBR}), 0)::text`,
      vence7dias: sql<string>`coalesce(sum(${contasPagar.valor} - coalesce(${contasPagar.pagoValor}, 0)) filter (where ${contasPagar.status} = 'ABERTO' and ${contasPagar.vencimento} between ${hojeBR} and ${hojeBR} + 7), 0)::text`,
      qtdVencidos: sql<number>`count(*) filter (where ${contasPagar.status} = 'ABERTO' and ${contasPagar.vencimento} < ${hojeBR})::int`,
    }).from(contasPagar).where(eq(contasPagar.empresaId, empresaId));
    return r;
  });

  // Título avulso (despesa fora de compra).
  app.post('/contas-pagar', async (req, reply) => {
    const b = novoBody.parse(req.body);
    const empresaId = empresaDe(req);
    const row = await d().transaction(async (tx) => {
      const [dev] = await tx.select({ id: pessoas.id }).from(pessoas).where(and(eq(pessoas.id, b.credorId), eq(pessoas.empresaId, empresaId))).limit(1);
      if (!dev) throw new RegraNegocio(422, 'fornecedor_invalido', 'Fornecedor não encontrado nesta empresa.');
      const numero = await proximoNumero(tx, empresaId, 'contas_pagar');
      const [c] = await tx.insert(contasPagar).values({ empresaId, numero, credorId: b.credorId, origem: 'DESPESA', titulo: b.titulo, valor: b.valor, vencimento: b.vencimento, formaPagamento: b.formaPagamento }).returning();
      return c!;
    });
    return reply.code(201).send(row);
  });

  /** Carrega o título já travado (FOR UPDATE) para alterar com segurança. */
  async function travar(tx: Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0], id: string, empresaId: string) {
    const [c] = await tx.select().from(contasPagar).where(and(eq(contasPagar.id, id), eq(contasPagar.empresaId, empresaId))).for('update').limit(1);
    if (!c) throw app.httpErrors.notFound('título não encontrado');
    return c;
  }

  app.post('/contas-pagar/:id/baixar', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const b = baixaBody.parse(req.body);
    const empresaId = empresaDe(req);
    return d().transaction(async (tx) => {
      const c = await travar(tx, id, empresaId);
      if (c.status !== 'ABERTO') throw new RegraNegocio(409, 'titulo_nao_aberto', `Este título está ${c.status.toLowerCase()}.`);
      const falta = restante(c);
      const valor = b.valor ? toUnits(b.valor) : falta;
      if (valor > falta) throw new RegraNegocio(422, 'valor_maior_que_saldo', `O valor informado é maior que o saldo do título (${fromUnits(falta)}).`, { saldo: fromUnits(falta) });
      const pago = toUnits(c.pagoValor ?? '0') + valor;
      const quitado = pago === toUnits(c.valor);
      const [row] = await tx.update(contasPagar).set({
        pagoValor: fromUnits(pago), formaPagamento: b.formaPagamento, status: quitado ? 'PAGO' : 'ABERTO', pagoEm: quitado ? new Date() : null, atualizadoEm: new Date(),
      }).where(eq(contasPagar.id, id)).returning();
      return row!;
    });
  });

  app.post('/contas-pagar/:id/estornar', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const empresaId = empresaDe(req);
    return d().transaction(async (tx) => {
      const c = await travar(tx, id, empresaId);
      if (c.status === 'CANCELADO') throw new RegraNegocio(409, 'titulo_cancelado', 'Título cancelado não pode ser estornado.');
      if (toUnits(c.pagoValor ?? '0') === 0n) throw new RegraNegocio(409, 'sem_pagamento', 'Este título não tem pagamentos para estornar.');
      const [row] = await tx.update(contasPagar).set({ pagoValor: '0', status: 'ABERTO', pagoEm: null, atualizadoEm: new Date() }).where(eq(contasPagar.id, id)).returning();
      return row!;
    });
  });

  app.post('/contas-pagar/:id/cancelar', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const empresaId = empresaDe(req);
    return d().transaction(async (tx) => {
      const c = await travar(tx, id, empresaId);
      if (c.status !== 'ABERTO' || toUnits(c.pagoValor ?? '0') > 0n) throw new RegraNegocio(409, 'titulo_nao_cancelavel', 'Só títulos em aberto e sem pagamentos podem ser cancelados.');
      const [row] = await tx.update(contasPagar).set({ status: 'CANCELADO', atualizadoEm: new Date() }).where(eq(contasPagar.id, id)).returning();
      return row!;
    });
  });
}
