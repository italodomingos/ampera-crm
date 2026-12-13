import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import {
  db, garantias, garantiaEventos, ordensServico, vendas, vendaItens, produtos, pessoas, usuarios, statusGarantia, type StatusGarantia,
} from '@ampera/db';
import { contem, count, empresaDe, pageQuery, paged, paginate, uuidParam } from '../lib/http.js';
import { RegraNegocio } from '../lib/errors.js';
import { toUnits } from '../lib/dinheiro.js';
import { brData, dataBR, hojeBRiso, somaMeses } from '../lib/datas.js';
import { proximoCodigoGarantia, proximoNumero } from '../lib/numeracao.js';
import { EstoqueInsuficiente, movimentarEm, type Tx } from '../services/estoque.js';

type D = ReturnType<typeof db>;
const asDb = (tx: Tx) => tx as unknown as D;

/** Máquina de estados: só estas passagens são válidas. */
export const TRANSICOES: Record<StatusGarantia, StatusGarantia[]> = {
  ATIVA: ['EM_ANALISE', 'APROVADA', 'NEGADA'],
  EM_ANALISE: ['APROVADA', 'NEGADA'],
  APROVADA: ['ENCERRADA', 'EM_CONCERTO'],
  NEGADA: ['DEVOLVIDA'],
  EM_CONCERTO: ['ENCERRADA', 'APROVADA'], // APROVADA = concerto cancelado, volta para decidir troca
  DEVOLVIDA: [],
  ENCERRADA: [],
};
const ROTULO: Record<StatusGarantia, string> = {
  ATIVA: 'aberta', EM_ANALISE: 'em análise', APROVADA: 'aprovada', NEGADA: 'negada', EM_CONCERTO: 'em concerto', DEVOLVIDA: 'devolvida ao cliente', ENCERRADA: 'encerrada',
};

const abrirBody = z.object({ vendaId: z.string().uuid(), produtoId: z.string().uuid(), defeito: z.string().trim().min(5, 'descreva o defeito'), obs: z.string().optional() });
const analisarBody = z.object({ tecnico: z.string().trim().optional() });
const decidirBody = z.object({ decisao: z.enum(['APROVAR', 'NEGAR']), laudoTecnico: z.string().trim().min(5, 'registre o laudo técnico'), autorizarForaDoPrazo: z.boolean().default(false) });
const resolverBody = z.discriminatedUnion('desfecho', [
  z.object({ desfecho: z.literal('TROCA'), produtoTrocadoId: z.string().uuid(), localId: z.string().uuid(), obs: z.string().optional() }),
  z.object({ desfecho: z.literal('CONCERTO'), tecnico: z.string().trim().optional(), prioridade: z.enum(['BAIXA', 'NORMAL', 'ALTA', 'URGENTE']).default('NORMAL'), obs: z.string().optional() }),
  z.object({ desfecho: z.literal('DEVOLUCAO'), obs: z.string().optional() }),
]);
const listQuery = pageQuery.extend({
  status: z.enum(statusGarantia).optional(),
  andamento: z.enum(['true']).optional(), // tudo que ainda não terminou
  clienteId: z.string().uuid().optional(),
  busca: z.string().trim().min(1).optional(),
});

/** Trava a garantia, valida a passagem de estado e grava o evento. Roda dentro de uma transação. */
export async function moverGarantia(tx: Tx, id: string, empresaId: string, para: StatusGarantia, evento: { tipo: string; texto?: string; usuarioId: string }, extra: Partial<typeof garantias.$inferInsert> = {}) {
  const t = asDb(tx);
  const [g] = await t.select().from(garantias).where(and(eq(garantias.id, id), eq(garantias.empresaId, empresaId))).for('update').limit(1);
  if (!g) throw new RegraNegocio(404, 'nao_encontrada', 'Garantia não encontrada.');
  return aplicarTransicao(tx, g, para, evento, extra);
}
export async function aplicarTransicao(tx: Tx, g: typeof garantias.$inferSelect, para: StatusGarantia, evento: { tipo: string; texto?: string; usuarioId: string }, extra: Partial<typeof garantias.$inferInsert> = {}) {
  const t = asDb(tx);
  if (!TRANSICOES[g.status].includes(para)) {
    throw new RegraNegocio(409, 'transicao_invalida', `Não é possível passar a garantia de "${ROTULO[g.status]}" para "${ROTULO[para]}".`, { de: g.status, para, permitidos: TRANSICOES[g.status] });
  }
  await t.update(garantias).set({ ...extra, status: para, atualizadoEm: new Date() }).where(eq(garantias.id, g.id));
  await t.insert(garantiaEventos).values({ garantiaId: g.id, tipo: evento.tipo, statusDe: g.status, statusPara: para, texto: evento.texto, usuarioId: evento.usuarioId });
  return g;
}


export async function registerGarantiaRoutes(app: FastifyInstance) {
  const d = () => db();

  async function detalhe(t: D, id: string, empresaId: string) {
    const [g] = await t
      .select({ g: garantias, clienteNome: pessoas.razaoSocial, clienteDocumento: pessoas.documento, produtoCodigo: produtos.codigo, produtoDescricao: produtos.descricao, vendaNumero: vendas.numero })
      .from(garantias)
      .innerJoin(pessoas, eq(pessoas.id, garantias.clienteId))
      .innerJoin(produtos, eq(produtos.id, garantias.produtoId))
      .innerJoin(vendas, eq(vendas.id, garantias.vendaId))
      .where(and(eq(garantias.id, id), eq(garantias.empresaId, empresaId)))
      .limit(1);
    if (!g) throw app.httpErrors.notFound('garantia não encontrada');
    const [eventos, ordens, trocado] = await Promise.all([
      t.select({ id: garantiaEventos.id, tipo: garantiaEventos.tipo, statusDe: garantiaEventos.statusDe, statusPara: garantiaEventos.statusPara, texto: garantiaEventos.texto, criadoEm: garantiaEventos.criadoEm, usuarioNome: usuarios.nome })
        .from(garantiaEventos).leftJoin(usuarios, eq(usuarios.id, garantiaEventos.usuarioId)).where(eq(garantiaEventos.garantiaId, id)).orderBy(asc(garantiaEventos.criadoEm)),
      t.select({ id: ordensServico.id, numero: ordensServico.numero, status: ordensServico.status }).from(ordensServico).where(and(eq(ordensServico.garantiaId, id), eq(ordensServico.empresaId, empresaId))).orderBy(asc(ordensServico.criadoEm)),
      g.g.produtoTrocadoId ? t.select({ codigo: produtos.codigo, descricao: produtos.descricao }).from(produtos).where(eq(produtos.id, g.g.produtoTrocadoId)).limit(1) : Promise.resolve([]),
    ]);
    return {
      ...g.g, clienteNome: g.clienteNome, clienteDocumento: g.clienteDocumento, produtoCodigo: g.produtoCodigo, produtoDescricao: g.produtoDescricao, vendaNumero: g.vendaNumero,
      foraDoPrazo: g.g.dataAbertura > g.g.validadeAte, produtoTrocado: trocado[0] ?? null, eventos, ordens,
      proximos: TRANSICOES[g.g.status],
    };
  }

  // ---------- consulta ----------
  app.get('/garantias', async (req) => {
    const q = listQuery.parse(req.query);
    const where = and(
      eq(garantias.empresaId, empresaDe(req)),
      q.status ? eq(garantias.status, q.status) : undefined,
      q.andamento ? notInArray(garantias.status, ['ENCERRADA', 'DEVOLVIDA']) : undefined,
      q.clienteId ? eq(garantias.clienteId, q.clienteId) : undefined,
      q.busca ? sql`(${contem(garantias.codigo, q.busca)} or ${contem(pessoas.razaoSocial, q.busca)} or ${contem(produtos.descricao, q.busca)} or ${contem(vendas.numero, q.busca)})` : undefined,
    );
    const from = (qb: any) => qb.innerJoin(pessoas, eq(pessoas.id, garantias.clienteId)).innerJoin(produtos, eq(produtos.id, garantias.produtoId)).innerJoin(vendas, eq(vendas.id, garantias.vendaId));
    const [rows, [tot]] = await Promise.all([
      from(d().select({ id: garantias.id, codigo: garantias.codigo, status: garantias.status, clienteNome: pessoas.razaoSocial, produtoDescricao: produtos.descricao, vendaNumero: vendas.numero, defeito: garantias.defeito, validadeAte: garantias.validadeAte, dataAbertura: garantias.dataAbertura, foraDoPrazo: sql<boolean>`(${garantias.dataAbertura} > ${garantias.validadeAte})` }).from(garantias))
        .where(where).orderBy(desc(garantias.criadoEm)).limit(paginate(q).limit).offset(paginate(q).offset),
      from(d().select({ n: count() }).from(garantias)).where(where),
    ]);
    return paged(rows, (tot as { n: number }).n, q);
  });

  app.get('/garantias/resumo', async (req) => {
    const rows = await d().select({ status: garantias.status, n: count() }).from(garantias).where(eq(garantias.empresaId, empresaDe(req))).groupBy(garantias.status);
    const porStatus = Object.fromEntries(statusGarantia.map((s) => [s, rows.find((r) => r.status === s)?.n ?? 0])) as Record<StatusGarantia, number>;
    // negada ainda é pendência até a bateria voltar ao cliente (DEVOLVIDA)
    return { porStatus, emAndamento: porStatus.ATIVA + porStatus.EM_ANALISE + porStatus.APROVADA + porStatus.EM_CONCERTO + porStatus.NEGADA };
  });

  /** Itens da venda com prazo de garantia e quantas unidades ainda podem abrir garantia. */
  app.get('/garantias/venda/:id/itens', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const empresaId = empresaDe(req);
    const [v] = await d().select().from(vendas).where(and(eq(vendas.id, id), eq(vendas.empresaId, empresaId))).limit(1);
    if (!v) throw app.httpErrors.notFound('venda não encontrada');
    const itens = await d().select({ produtoId: vendaItens.produtoId, codigo: produtos.codigo, descricao: produtos.descricao, quantidade: sql<string>`sum(${vendaItens.quantidade})::text`, garantiaMeses: produtos.garantiaMeses })
      .from(vendaItens).innerJoin(produtos, eq(produtos.id, vendaItens.produtoId)).where(eq(vendaItens.vendaId, id)).groupBy(vendaItens.produtoId, produtos.codigo, produtos.descricao, produtos.garantiaMeses);
    const usadas = await d().select({ produtoId: garantias.produtoId, n: count() }).from(garantias).where(and(eq(garantias.vendaId, id), notInArray(garantias.status, ['NEGADA']))).groupBy(garantias.produtoId);
    const dataVenda = dataBR(v.emitidoEm ?? v.criadoEm);
    return {
      venda: { id: v.id, numero: v.numero, status: v.status, dataVenda },
      itens: itens.map((i) => {
        const validadeAte = i.garantiaMeses ? somaMeses(dataVenda, i.garantiaMeses) : null;
        const emUso = usadas.find((u) => u.produtoId === i.produtoId)?.n ?? 0;
        const total = Number(toUnits(i.quantidade) / 10_000n);
        return { ...i, validadeAte, vencida: validadeAte ? hojeBRiso() > validadeAte : null, garantiasAbertas: emUso, disponiveis: Math.max(0, total - emUso) };
      }),
    };
  });

  app.get('/garantias/:id', async (req) => detalhe(d(), uuidParam.parse(req.params).id, empresaDe(req)));

  // ---------- abrir ----------
  app.post('/garantias', async (req, reply) => {
    const b = abrirBody.parse(req.body);
    const empresaId = empresaDe(req);
    const id = await d().transaction(async (tx) => {
      const t = asDb(tx);
      const [v] = await t.select().from(vendas).where(and(eq(vendas.id, b.vendaId), eq(vendas.empresaId, empresaId))).limit(1);
      if (!v) throw new RegraNegocio(422, 'venda_invalida', 'Venda não encontrada nesta empresa.');
      if (v.status !== 'CONCLUIDA') throw new RegraNegocio(409, 'venda_nao_concluida', 'A garantia só pode ser aberta para uma venda concluída.');
      const [it] = await t.select({ qtd: sql<string>`sum(${vendaItens.quantidade})::text` }).from(vendaItens).where(and(eq(vendaItens.vendaId, b.vendaId), eq(vendaItens.produtoId, b.produtoId)));
      if (!it?.qtd) throw new RegraNegocio(422, 'produto_fora_da_venda', 'Este produto não faz parte da venda.');
      const [p] = await t.select({ garantiaMeses: produtos.garantiaMeses, descricao: produtos.descricao }).from(produtos).where(and(eq(produtos.id, b.produtoId), eq(produtos.empresaId, empresaId))).limit(1);
      if (!p?.garantiaMeses) throw new RegraNegocio(422, 'produto_sem_garantia', `"${p?.descricao ?? 'O produto'}" não tem prazo de garantia cadastrado. Informe os meses no cadastro do produto.`);

      // serializa as aberturas da mesma venda/produto para não passar da quantidade vendida
      await t.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`garantia-venda:${b.vendaId}:${b.produtoId}`}, 0))`);
      const [em] = await t.select({ n: count() }).from(garantias).where(and(eq(garantias.vendaId, b.vendaId), eq(garantias.produtoId, b.produtoId), notInArray(garantias.status, ['NEGADA'])));
      const vendidas = Number(toUnits(it.qtd) / 10_000n);
      if (em!.n >= vendidas) throw new RegraNegocio(409, 'garantias_excedem_quantidade', `Já existem ${em!.n} garantia(s) abertas para as ${vendidas} unidade(s) vendidas de "${p.descricao}".`);

      const dataVenda = dataBR(v.emitidoEm ?? v.criadoEm);
      const hoje = hojeBRiso();
      const codigo = await proximoCodigoGarantia(tx, empresaId, hoje.slice(0, 4));
      const [g] = await t.insert(garantias).values({
        empresaId, codigo, vendaId: b.vendaId, produtoId: b.produtoId, clienteId: v.clienteId, dataVenda, validadeAte: somaMeses(dataVenda, p.garantiaMeses),
        defeito: b.defeito, obs: b.obs, dataAbertura: hoje, criadoPorId: req.auth!.sub,
      }).returning({ id: garantias.id, validadeAte: garantias.validadeAte });
      await t.insert(garantiaEventos).values({
        garantiaId: g!.id, tipo: 'ABERTURA', statusPara: 'ATIVA', usuarioId: req.auth!.sub,
        texto: hoje > g!.validadeAte ? `Aberta FORA do prazo (venceu em ${brData(g!.validadeAte)}).` : `Aberta dentro do prazo (até ${brData(g!.validadeAte)}).`,
      });
      return g!.id;
    });
    return reply.code(201).send(await detalhe(d(), id, empresaId));
  });

  // ---------- fluxo ----------
  app.post('/garantias/:id/analisar', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const b = analisarBody.parse(req.body ?? {});
    const empresaId = empresaDe(req);
    await d().transaction((tx) => moverGarantia(tx, id, empresaId, 'EM_ANALISE', { tipo: 'ANALISE', texto: b.tecnico ? `Técnico: ${b.tecnico}` : undefined, usuarioId: req.auth!.sub }));
    return detalhe(d(), id, empresaId);
  });

  app.post('/garantias/:id/decidir', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const b = decidirBody.parse(req.body);
    const empresaId = empresaDe(req);
    await d().transaction(async (tx) => {
      const [g] = await asDb(tx).select().from(garantias).where(and(eq(garantias.id, id), eq(garantias.empresaId, empresaId))).for('update').limit(1);
      if (!g) throw app.httpErrors.notFound('garantia não encontrada');
      const aprovar = b.decisao === 'APROVAR';
      if (aprovar && g.dataAbertura > g.validadeAte && !b.autorizarForaDoPrazo) {
        throw new RegraNegocio(422, 'fora_do_prazo', `A garantia venceu em ${brData(g.validadeAte)}. Para aprovar mesmo assim, confirme a autorização de exceção.`, { validadeAte: g.validadeAte });
      }
      await aplicarTransicao(tx, g, aprovar ? 'APROVADA' : 'NEGADA', {
        tipo: aprovar ? 'APROVACAO' : 'NEGACAO', usuarioId: req.auth!.sub,
        texto: `${b.laudoTecnico}${aprovar && g.dataAbertura > g.validadeAte ? ' [exceção fora do prazo autorizada]' : ''}`,
      }, { laudoTecnico: b.laudoTecnico });
    });
    return detalhe(d(), id, empresaId);
  });

  app.post('/garantias/:id/resolver', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const b = resolverBody.parse(req.body);
    const empresaId = empresaDe(req);
    const usuarioId = req.auth!.sub;
    await d().transaction(async (tx) => {
      const t = asDb(tx);
      const [g] = await t.select().from(garantias).where(and(eq(garantias.id, id), eq(garantias.empresaId, empresaId))).for('update').limit(1);
      if (!g) throw app.httpErrors.notFound('garantia não encontrada');
      const hoje = hojeBRiso();

      if (b.desfecho === 'DEVOLUCAO') {
        await aplicarTransicao(tx, g, 'DEVOLVIDA', { tipo: 'DEVOLUCAO', texto: b.obs ?? 'Bateria devolvida ao cliente.', usuarioId }, { dataEncerramento: hoje });
      } else if (b.desfecho === 'TROCA') {
        const [novo] = await t.select({ id: produtos.id, descricao: produtos.descricao, ativo: produtos.ativo }).from(produtos).where(and(eq(produtos.id, b.produtoTrocadoId), eq(produtos.empresaId, empresaId))).limit(1);
        if (!novo || !novo.ativo) throw new RegraNegocio(422, 'produto_invalido', 'Produto de troca inválido ou inativo.');
        await aplicarTransicao(tx, g, 'ENCERRADA', { tipo: 'TROCA', texto: `Trocada por ${novo.descricao}.${b.obs ? ' ' + b.obs : ''}`, usuarioId }, { produtoTrocadoId: novo.id, dataEncerramento: hoje });
        try {
          await movimentarEm(tx, { empresaId, produtoId: novo.id, localId: b.localId, tipo: 'SAIDA', quantidade: '1', documentoOrigem: `garantia:${g.codigo}`, motivo: 'Troca em garantia', responsavelId: usuarioId });
        } catch (e) {
          if (e instanceof EstoqueInsuficiente) throw new RegraNegocio(409, 'estoque_insuficiente', `Sem estoque de "${novo.descricao}" para a troca.`, { produtoId: novo.id });
          throw e;
        }
      } else {
        await aplicarTransicao(tx, g, 'EM_CONCERTO', { tipo: 'CONCERTO', texto: b.obs ?? 'Encaminhada para concerto.', usuarioId });
        const numero = await proximoNumero(tx, empresaId, 'ordens_servico');
        await t.insert(ordensServico).values({
          empresaId, numero, clienteId: g.clienteId, garantiaId: g.id, produtoId: g.produtoId, descricao: `Garantia ${g.codigo}: ${g.defeito}`,
          prioridade: b.prioridade, tecnico: b.tecnico || null, obs: b.obs,
        });
      }
    });
    return detalhe(d(), id, empresaId);
  });
}

