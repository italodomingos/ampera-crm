import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db, ordensServico, garantias, pessoas, produtos, statusAssistencia, type StatusAssistencia } from '@ampera/db';
import { contem, count, empresaDe, pageQuery, paged, paginate, uuidParam } from '../lib/http.js';
import { RegraNegocio } from '../lib/errors.js';
import { hojeBRiso } from '../lib/datas.js';
import { proximoNumero } from '../lib/numeracao.js';
import { dec } from '../lib/http.js';
import type { Tx } from '../services/estoque.js';
import { moverGarantia } from './garantias.js';

const TRANSICOES: Record<StatusAssistencia, StatusAssistencia[]> = {
  ABERTA: ['EM_ATENDIMENTO', 'CANCELADA'],
  EM_ATENDIMENTO: ['AGUARDANDO_PECA', 'CONCLUIDA', 'CANCELADA'],
  AGUARDANDO_PECA: ['EM_ATENDIMENTO', 'CANCELADA'],
  CONCLUIDA: [],
  CANCELADA: [],
};
const ROTULO: Record<StatusAssistencia, string> = { ABERTA: 'aberta', EM_ATENDIMENTO: 'em atendimento', AGUARDANDO_PECA: 'aguardando peça', CONCLUIDA: 'concluída', CANCELADA: 'cancelada' };

const criarBody = z.object({
  clienteId: z.string().uuid(), produtoId: z.string().uuid().optional(), descricao: z.string().trim().min(5, 'descreva o serviço'),
  prioridade: z.enum(['BAIXA', 'NORMAL', 'ALTA', 'URGENTE']).default('NORMAL'), tecnico: z.string().trim().optional(), obs: z.string().optional(),
});
const statusBody = z.object({ status: z.enum(statusAssistencia), custo: dec.optional(), obs: z.string().optional() });
const listQuery = pageQuery.extend({ status: z.enum(statusAssistencia).optional(), andamento: z.enum(['true']).optional(), busca: z.string().trim().min(1).optional() });

export async function registerOrdemServicoRoutes(app: FastifyInstance) {
  const d = () => db();
  const base = () => d().select({ o: ordensServico, clienteNome: pessoas.razaoSocial, produtoDescricao: produtos.descricao, garantiaCodigo: garantias.codigo })
    .from(ordensServico).innerJoin(pessoas, eq(pessoas.id, ordensServico.clienteId)).leftJoin(produtos, eq(produtos.id, ordensServico.produtoId)).leftJoin(garantias, eq(garantias.id, ordensServico.garantiaId));
  const flat = (r: { o: typeof ordensServico.$inferSelect; clienteNome: string; produtoDescricao: string | null; garantiaCodigo: string | null }) => ({ ...r.o, clienteNome: r.clienteNome, produtoDescricao: r.produtoDescricao, garantiaCodigo: r.garantiaCodigo, proximos: TRANSICOES[r.o.status] });

  app.get('/ordens-servico', async (req) => {
    const q = listQuery.parse(req.query);
    const where = and(
      eq(ordensServico.empresaId, empresaDe(req)),
      q.status ? eq(ordensServico.status, q.status) : undefined,
      q.andamento ? sql`${ordensServico.status} in ('ABERTA','EM_ATENDIMENTO','AGUARDANDO_PECA')` : undefined,
      q.busca ? sql`(${contem(ordensServico.numero, q.busca)} or ${contem(pessoas.razaoSocial, q.busca)} or ${contem(ordensServico.descricao, q.busca)})` : undefined,
    );
    const [rows, [tot]] = await Promise.all([
      base().where(where).orderBy(desc(ordensServico.criadoEm)).limit(paginate(q).limit).offset(paginate(q).offset),
      d().select({ n: count() }).from(ordensServico).innerJoin(pessoas, eq(pessoas.id, ordensServico.clienteId)).where(where),
    ]);
    return paged(rows.map(flat), tot!.n, q);
  });

  app.get('/ordens-servico/:id', async (req) => {
    const [r] = await base().where(and(eq(ordensServico.id, uuidParam.parse(req.params).id), eq(ordensServico.empresaId, empresaDe(req)))).limit(1);
    if (!r) throw app.httpErrors.notFound('ordem de serviço não encontrada');
    return flat(r);
  });

  app.post('/ordens-servico', async (req, reply) => {
    const b = criarBody.parse(req.body);
    const empresaId = empresaDe(req);
    const id = await d().transaction(async (tx) => {
      const t = tx as unknown as ReturnType<typeof d>;
      const [c] = await t.select({ tipo: pessoas.tipo, status: pessoas.status }).from(pessoas).where(and(eq(pessoas.id, b.clienteId), eq(pessoas.empresaId, empresaId))).limit(1);
      if (!c) throw new RegraNegocio(422, 'cliente_invalido', 'Cliente não encontrado nesta empresa.');
      if (c.tipo === 'FORNECEDOR') throw new RegraNegocio(422, 'cliente_invalido', 'Este cadastro é só de fornecedor.');
      if (b.produtoId) {
        const [p] = await t.select({ id: produtos.id }).from(produtos).where(and(eq(produtos.id, b.produtoId), eq(produtos.empresaId, empresaId))).limit(1);
        if (!p) throw new RegraNegocio(422, 'produto_invalido', 'Produto não encontrado nesta empresa.');
      }
      const numero = await proximoNumero(tx as Tx, empresaId, 'ordens_servico');
      const [o] = await t.insert(ordensServico).values({ empresaId, numero, clienteId: b.clienteId, produtoId: b.produtoId, descricao: b.descricao, prioridade: b.prioridade, tecnico: b.tecnico || null, obs: b.obs }).returning({ id: ordensServico.id });
      return o!.id;
    });
    const [r] = await base().where(eq(ordensServico.id, id)).limit(1);
    return reply.code(201).send(flat(r!));
  });

  /** Muda a situação. Concluir uma OS de garantia em concerto encerra a garantia junto (mesma transação). */
  app.post('/ordens-servico/:id/status', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const b = statusBody.parse(req.body);
    const empresaId = empresaDe(req);
    await d().transaction(async (tx) => {
      const t = tx as unknown as ReturnType<typeof d>;
      const [o] = await t.select().from(ordensServico).where(and(eq(ordensServico.id, id), eq(ordensServico.empresaId, empresaId))).for('update').limit(1);
      if (!o) throw new RegraNegocio(404, 'nao_encontrada', 'Ordem de serviço não encontrada.');
      if (!TRANSICOES[o.status].includes(b.status)) {
        throw new RegraNegocio(409, 'transicao_invalida', `Não é possível passar a ordem de "${ROTULO[o.status]}" para "${ROTULO[b.status]}".`, { de: o.status, para: b.status, permitidos: TRANSICOES[o.status] });
      }
      const fim = b.status === 'CONCLUIDA' || b.status === 'CANCELADA';
      await t.update(ordensServico).set({ status: b.status, dataConclusao: b.status === 'CONCLUIDA' ? hojeBRiso() : null, custo: b.custo ?? o.custo, obs: b.obs ?? o.obs, atualizadoEm: new Date() }).where(eq(ordensServico.id, id));
      if (o.garantiaId && fim) {
        const usuarioId = req.auth!.sub;
        if (b.status === 'CONCLUIDA') {
          await moverGarantia(tx as Tx, o.garantiaId, empresaId, 'ENCERRADA', { tipo: 'CONCLUSAO_CONCERTO', texto: `Concerto concluído (OS ${o.numero}).${b.obs ? ' ' + b.obs : ''}`, usuarioId }, { dataEncerramento: hojeBRiso() });
        } else {
          // concerto cancelado: a garantia volta para APROVADA e o gestor decide troca ou devolução
          await moverGarantia(tx as Tx, o.garantiaId, empresaId, 'APROVADA', { tipo: 'CONCERTO_CANCELADO', texto: `OS ${o.numero} cancelada.`, usuarioId });
        }
      }
    });
    const [r] = await base().where(eq(ordensServico.id, id)).limit(1);
    return flat(r!);
  });
}
