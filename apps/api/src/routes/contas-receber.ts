import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, eq, gte, lte, or, sql } from 'drizzle-orm';
import { db, contasReceber, pessoas, statusTitulo } from '@ampera/db';
import { contem, count, decPositivo, empresaDe, pageQuery, paged, paginate, uuidParam } from '../lib/http.js';
import { RegraNegocio } from '../lib/errors.js';
import { fromUnits, toUnits } from '../lib/dinheiro.js';
import { hojeBR, proximoNumero } from '../lib/numeracao.js';

const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)), 'data inválida');
const FORMAS = ['DINHEIRO', 'PIX', 'DEBITO', 'CREDITO', 'BOLETO', 'CHEQUE', 'TRANSFERENCIA'] as const;

const listQuery = pageQuery.extend({
  status: z.enum(statusTitulo).optional(),
  devedorId: z.string().uuid().optional(),
  busca: z.string().trim().min(1).optional(),
  vencimentoDe: dataISO.optional(),
  vencimentoAte: dataISO.optional(),
  vencidas: z.enum(['true']).optional(),
});
const novoBody = z.object({
  devedorId: z.string().uuid(),
  titulo: z.string().min(2),
  valor: decPositivo,
  vencimento: dataISO,
  formaPagamento: z.enum(FORMAS).optional(),
});
const baixaBody = z.object({
  valor: decPositivo.optional(), // padrão: o que falta
  formaPagamento: z.enum(FORMAS),
});

export async function registerContasReceberRoutes(app: FastifyInstance) {
  const d = () => db();
  const restante = (c: { valor: string; pagoValor: string | null }) => toUnits(c.valor) - toUnits(c.pagoValor ?? '0');

  app.get('/contas-receber', async (req) => {
    const q = listQuery.parse(req.query);
    const where = and(
      eq(contasReceber.empresaId, empresaDe(req)),
      q.status ? eq(contasReceber.status, q.status) : undefined,
      q.devedorId ? eq(contasReceber.devedorId, q.devedorId) : undefined,
      q.vencimentoDe ? gte(contasReceber.vencimento, q.vencimentoDe) : undefined,
      q.vencimentoAte ? lte(contasReceber.vencimento, q.vencimentoAte) : undefined,
      q.vencidas ? and(eq(contasReceber.status, 'ABERTO'), sql`${contasReceber.vencimento} < ${hojeBR}`) : undefined,
      q.busca ? or(contem(contasReceber.numero, q.busca), contem(contasReceber.titulo, q.busca), contem(pessoas.razaoSocial, q.busca)) : undefined,
    );
    const [rows, [tot]] = await Promise.all([
      d().select({
        id: contasReceber.id, numero: contasReceber.numero, devedorId: contasReceber.devedorId, devedorNome: pessoas.razaoSocial, origem: contasReceber.origem,
        origemRef: contasReceber.origemRef, titulo: contasReceber.titulo, valor: contasReceber.valor, pagoValor: contasReceber.pagoValor, vencimento: contasReceber.vencimento,
        status: contasReceber.status, pagoEm: contasReceber.pagoEm, formaPagamento: contasReceber.formaPagamento,
        vencido: sql<boolean>`(${contasReceber.status} = 'ABERTO' and ${contasReceber.vencimento} < ${hojeBR})`,
      })
        .from(contasReceber).innerJoin(pessoas, eq(pessoas.id, contasReceber.devedorId)).where(where)
        .orderBy(asc(contasReceber.vencimento), asc(contasReceber.numero)).limit(paginate(q).limit).offset(paginate(q).offset),
      d().select({ n: count() }).from(contasReceber).innerJoin(pessoas, eq(pessoas.id, contasReceber.devedorId)).where(where),
    ]);
    return paged(rows, tot!.n, q);
  });

  // Totais para o painel (valores exatos calculados no banco).
  app.get('/contas-receber/resumo', async (req) => {
    const empresaId = empresaDe(req);
    const [r] = await d().select({
      emAberto: sql<string>`coalesce(sum(${contasReceber.valor} - coalesce(${contasReceber.pagoValor}, 0)) filter (where ${contasReceber.status} = 'ABERTO'), 0)::text`,
      vencido: sql<string>`coalesce(sum(${contasReceber.valor} - coalesce(${contasReceber.pagoValor}, 0)) filter (where ${contasReceber.status} = 'ABERTO' and ${contasReceber.vencimento} < ${hojeBR}), 0)::text`,
      vence7dias: sql<string>`coalesce(sum(${contasReceber.valor} - coalesce(${contasReceber.pagoValor}, 0)) filter (where ${contasReceber.status} = 'ABERTO' and ${contasReceber.vencimento} between ${hojeBR} and ${hojeBR} + 7), 0)::text`,
      qtdVencidos: sql<number>`count(*) filter (where ${contasReceber.status} = 'ABERTO' and ${contasReceber.vencimento} < ${hojeBR})::int`,
    }).from(contasReceber).where(eq(contasReceber.empresaId, empresaId));
    return r;
  });

  // Título avulso (fora de venda).
  app.post('/contas-receber', async (req, reply) => {
    const b = novoBody.parse(req.body);
    const empresaId = empresaDe(req);
    const row = await d().transaction(async (tx) => {
      const [dev] = await tx.select({ id: pessoas.id }).from(pessoas).where(and(eq(pessoas.id, b.devedorId), eq(pessoas.empresaId, empresaId))).limit(1);
      if (!dev) throw new RegraNegocio(422, 'cliente_invalido', 'Cliente não encontrado nesta empresa.');
      const numero = await proximoNumero(tx, empresaId, 'contas_receber');
      const [c] = await tx.insert(contasReceber).values({ empresaId, numero, devedorId: b.devedorId, origem: 'OUTRO', titulo: b.titulo, valor: b.valor, vencimento: b.vencimento, formaPagamento: b.formaPagamento }).returning();
      return c!;
    });
    return reply.code(201).send(row);
  });

  /** Carrega o título já travado (FOR UPDATE) para alterar com segurança. */
  async function travar(tx: Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0], id: string, empresaId: string) {
    const [c] = await tx.select().from(contasReceber).where(and(eq(contasReceber.id, id), eq(contasReceber.empresaId, empresaId))).for('update').limit(1);
    if (!c) throw app.httpErrors.notFound('título não encontrado');
    return c;
  }

  app.post('/contas-receber/:id/baixar', async (req) => {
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
      const [row] = await tx.update(contasReceber).set({
        pagoValor: fromUnits(pago), formaPagamento: b.formaPagamento, status: quitado ? 'PAGO' : 'ABERTO', pagoEm: quitado ? new Date() : null, atualizadoEm: new Date(),
      }).where(eq(contasReceber.id, id)).returning();
      return row!;
    });
  });

  app.post('/contas-receber/:id/estornar', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const empresaId = empresaDe(req);
    return d().transaction(async (tx) => {
      const c = await travar(tx, id, empresaId);
      if (c.status === 'CANCELADO') throw new RegraNegocio(409, 'titulo_cancelado', 'Título cancelado não pode ser estornado.');
      if (toUnits(c.pagoValor ?? '0') === 0n) throw new RegraNegocio(409, 'sem_recebimento', 'Este título não tem recebimentos para estornar.');
      const [row] = await tx.update(contasReceber).set({ pagoValor: '0', status: 'ABERTO', pagoEm: null, atualizadoEm: new Date() }).where(eq(contasReceber.id, id)).returning();
      return row!;
    });
  });

  app.post('/contas-receber/:id/cancelar', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const empresaId = empresaDe(req);
    return d().transaction(async (tx) => {
      const c = await travar(tx, id, empresaId);
      if (c.status !== 'ABERTO' || toUnits(c.pagoValor ?? '0') > 0n) throw new RegraNegocio(409, 'titulo_nao_cancelavel', 'Só títulos em aberto e sem recebimentos podem ser cancelados.');
      const [row] = await tx.update(contasReceber).set({ status: 'CANCELADO', atualizadoEm: new Date() }).where(eq(contasReceber.id, id)).returning();
      return row!;
    });
  });
}
