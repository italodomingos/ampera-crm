import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import {
  db, vendas, vendaItens, vendaPagamentos, produtos, pessoas, locaisEstoque, tabelasPreco, tabelaPrecoItens, contasReceber,
} from '@ampera/db';
import { contem, count, dec, decPositivo, empresaDe, pageQuery, paged, paginate, uuidParam } from '../lib/http.js';
import { RegraNegocio } from '../lib/errors.js';
import { fromUnits, mul, round2, sum, toUnits } from '../lib/dinheiro.js';
import { proximoNumero } from '../lib/numeracao.js';
import { A_PRAZO, conferirPagamentos, dataISO, ordenarPagamentos, pagamentosSchema } from '../lib/pagamentos.js';
import { EstoqueInsuficiente, movimentarEm, type Tx } from '../services/estoque.js';

type D = ReturnType<typeof db>;
const asDb = (tx: Tx) => tx as unknown as D;

const naoNegativo = dec.refine((v) => Number(v) >= 0, 'não pode ser negativo');

const itemBody = z.object({
  produtoId: z.string().uuid(),
  quantidade: decPositivo,
  precoUnitario: naoNegativo.optional(),
  desconto: naoNegativo.default('0'),
  obs: z.string().optional(),
});
const vendaBody = z.object({
  clienteId: z.string().uuid(),
  localEntregaId: z.string().uuid(),
  tabelaPrecoId: z.string().uuid().optional(),
  condicaoPagamento: z.string().optional(),
  obs: z.string().optional(),
  baseTroca: z.boolean().default(false),
  codigoGarantia: z.string().optional(),
  itens: z.array(itemBody).min(1, 'a venda precisa de ao menos um item').max(200),
});
const finalizarBody = z.object({ pagamentos: pagamentosSchema });
const listQuery = pageQuery.extend({
  status: z.enum(['ABERTA', 'CONCLUIDA', 'CANCELADA']).optional(),
  clienteId: z.string().uuid().optional(),
  busca: z.string().trim().min(1).optional(),
  de: dataISO.optional(),
  ate: dataISO.optional(),
});

export async function registerVendaRoutes(app: FastifyInstance) {
  const d = () => db();

  /** Valida cliente/local/tabela/produtos da empresa, resolve preços e calcula tudo em centavos exatos. */
  async function montar(t: D, empresaId: string, b: z.infer<typeof vendaBody>) {
    const [cli] = await t.select({ id: pessoas.id, status: pessoas.status, tipo: pessoas.tipo }).from(pessoas).where(and(eq(pessoas.id, b.clienteId), eq(pessoas.empresaId, empresaId))).limit(1);
    if (!cli) throw new RegraNegocio(422, 'cliente_invalido', 'Cliente não encontrado nesta empresa.');
    if (cli.tipo === 'FORNECEDOR') throw new RegraNegocio(422, 'cliente_invalido', 'Este cadastro é só de fornecedor; altere o tipo para vender a ele.');
    if (cli.status !== 'ATIVO') throw new RegraNegocio(422, 'cliente_inativo', 'O cliente está inativo.');
    const [loc] = await t.select({ id: locaisEstoque.id, ativo: locaisEstoque.ativo }).from(locaisEstoque).where(and(eq(locaisEstoque.id, b.localEntregaId), eq(locaisEstoque.empresaId, empresaId))).limit(1);
    if (!loc || !loc.ativo) throw new RegraNegocio(422, 'local_invalido', 'Local de estoque inválido ou inativo.');
    if (b.tabelaPrecoId) {
      const [tab] = await t.select({ id: tabelasPreco.id }).from(tabelasPreco).where(and(eq(tabelasPreco.id, b.tabelaPrecoId), eq(tabelasPreco.empresaId, empresaId))).limit(1);
      if (!tab) throw new RegraNegocio(422, 'tabela_invalida', 'Tabela de preço não encontrada.');
    }

    const ids = [...new Set(b.itens.map((i) => i.produtoId))];
    const prods = await t.select().from(produtos).where(and(inArray(produtos.id, ids), eq(produtos.empresaId, empresaId)));
    const porId = new Map(prods.map((p) => [p.id, p]));
    const daTabela = new Map<string, string>();
    if (b.tabelaPrecoId) {
      const rows = await t
        .select({ produtoId: tabelaPrecoItens.produtoId, preco: tabelaPrecoItens.preco })
        .from(tabelaPrecoItens)
        .where(and(eq(tabelaPrecoItens.tabelaId, b.tabelaPrecoId), inArray(tabelaPrecoItens.produtoId, ids), or(sql`${tabelaPrecoItens.validoAte} is null`, sql`${tabelaPrecoItens.validoAte} > now()`)));
      for (const r of rows) daTabela.set(r.produtoId, r.preco);
    }

    const linhas = b.itens.map((it, idx) => {
      const p = porId.get(it.produtoId);
      if (!p) throw new RegraNegocio(422, 'produto_invalido', 'Produto não encontrado nesta empresa.');
      if (!p.ativo) throw new RegraNegocio(422, 'produto_inativo', `O produto "${p.descricao}" está inativo.`);
      const precoStr = it.precoUnitario ?? daTabela.get(p.id) ?? p.precoVendaPadrao;
      if (precoStr === null || precoStr === undefined) throw new RegraNegocio(422, 'preco_indefinido', `O produto "${p.descricao}" não tem preço. Informe o preço ou cadastre um preço de venda.`);
      const qtd = toUnits(it.quantidade);
      const preco = toUnits(precoStr);
      const bruto = round2(mul(qtd, preco));
      const desconto = toUnits(it.desconto);
      if (desconto > bruto) throw new RegraNegocio(422, 'desconto_maior_que_item', `O desconto de "${p.descricao}" é maior que o valor do item.`);
      return { prod: p, linha: idx + 1, qtd: it.quantidade, preco, bruto, desconto, subtotal: bruto - desconto, obs: it.obs };
    });
    const bruto = sum(linhas.map((l) => l.bruto));
    const desconto = sum(linhas.map((l) => l.desconto));
    if (bruto - desconto <= 0n) throw new RegraNegocio(422, 'total_zerado', 'O total da venda precisa ser maior que zero.');
    return { linhas, bruto, desconto, liquido: bruto - desconto };
  }

  type Montado = Awaited<ReturnType<typeof montar>>;
  const itensRows = (vendaId: string, m: Montado) =>
    m.linhas.map((l) => ({
      vendaId,
      produtoId: l.prod.id,
      quantidade: l.qtd,
      unidade: l.prod.unidade,
      precoUnitario: fromUnits(l.preco),
      desconto: fromUnits(l.desconto),
      subtotal: fromUnits(l.subtotal),
      ncm: l.prod.ncm,
      cst: l.prod.cst,
      cfop: l.prod.cfopPadrao,
      linha: l.linha,
      obs: l.obs,
    }));

  async function detalhe(t: D, id: string, empresaId: string) {
    const [v] = await t
      .select({ venda: vendas, clienteNome: pessoas.razaoSocial, clienteDocumento: pessoas.documento, localNome: locaisEstoque.nome })
      .from(vendas)
      .innerJoin(pessoas, eq(pessoas.id, vendas.clienteId))
      .leftJoin(locaisEstoque, eq(locaisEstoque.id, vendas.localEntregaId))
      .where(and(eq(vendas.id, id), eq(vendas.empresaId, empresaId)))
      .limit(1);
    if (!v) throw app.httpErrors.notFound('venda não encontrada');
    const [itens, pagamentos, titulos] = await Promise.all([
      t.select({ id: vendaItens.id, linha: vendaItens.linha, produtoId: vendaItens.produtoId, codigo: produtos.codigo, descricao: produtos.descricao, unidade: vendaItens.unidade, quantidade: vendaItens.quantidade, precoUnitario: vendaItens.precoUnitario, desconto: vendaItens.desconto, subtotal: vendaItens.subtotal, obs: vendaItens.obs })
        .from(vendaItens).innerJoin(produtos, eq(produtos.id, vendaItens.produtoId)).where(eq(vendaItens.vendaId, id)).orderBy(asc(vendaItens.linha)),
      t.select().from(vendaPagamentos).where(eq(vendaPagamentos.vendaId, id)).orderBy(sql`${vendaPagamentos.vencimento} asc nulls first`, asc(vendaPagamentos.criadoEm)),
      t.select().from(contasReceber).where(and(eq(contasReceber.empresaId, empresaId), eq(contasReceber.origem, 'VENDA'), eq(contasReceber.origemRef, id))).orderBy(asc(contasReceber.vencimento)),
    ]);
    return { ...v.venda, clienteNome: v.clienteNome, clienteDocumento: v.clienteDocumento, localNome: v.localNome, itens, pagamentos, titulos };
  }

  // ---------- listagem ----------
  app.get('/vendas', async (req) => {
    const q = listQuery.parse(req.query);
    const dia = sql`(${vendas.criadoEm} at time zone 'UTC' at time zone 'America/Sao_Paulo')::date`;
    const where = and(
      eq(vendas.empresaId, empresaDe(req)),
      q.status ? eq(vendas.status, q.status) : undefined,
      q.clienteId ? eq(vendas.clienteId, q.clienteId) : undefined,
      q.de ? gte(dia, sql`${q.de}::date`) : undefined,
      q.ate ? lte(dia, sql`${q.ate}::date`) : undefined,
      q.busca ? or(contem(vendas.numero, q.busca), contem(pessoas.razaoSocial, q.busca)) : undefined,
    );
    const base = () => d().select({ n: count() }).from(vendas).innerJoin(pessoas, eq(pessoas.id, vendas.clienteId)).where(where);
    const [rows, [tot]] = await Promise.all([
      d().select({ id: vendas.id, numero: vendas.numero, status: vendas.status, clienteId: vendas.clienteId, clienteNome: pessoas.razaoSocial, totalLiquido: vendas.totalLiquido, criadoEm: vendas.criadoEm, emitidoEm: vendas.emitidoEm })
        .from(vendas).innerJoin(pessoas, eq(pessoas.id, vendas.clienteId)).where(where)
        .orderBy(desc(vendas.criadoEm)).limit(paginate(q).limit).offset(paginate(q).offset),
      base(),
    ]);
    return paged(rows, tot!.n, q);
  });

  app.get('/vendas/:id', async (req) => detalhe(d(), uuidParam.parse(req.params).id, empresaDe(req)));

  // ---------- rascunho ----------
  app.post('/vendas', async (req, reply) => {
    const body = vendaBody.parse(req.body);
    const empresaId = empresaDe(req);
    const id = await d().transaction(async (tx) => {
      const t = asDb(tx);
      const m = await montar(t, empresaId, body);
      const numero = await proximoNumero(tx, empresaId, 'vendas');
      const [v] = await t.insert(vendas).values({
        empresaId, numero, clienteId: body.clienteId, localEntregaId: body.localEntregaId, condicaoPagamento: body.condicaoPagamento, obs: body.obs,
        baseTroca: body.baseTroca, codigoGarantia: body.codigoGarantia, totalBruto: fromUnits(m.bruto), totalDesconto: fromUnits(m.desconto),
        totalLiquido: fromUnits(m.liquido), criadoPorId: req.auth!.sub,
      }).returning({ id: vendas.id });
      await t.insert(vendaItens).values(itensRows(v!.id, m));
      return v!.id;
    });
    return reply.code(201).send(await detalhe(d(), id, empresaId));
  });

  app.put('/vendas/:id', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const body = vendaBody.parse(req.body);
    const empresaId = empresaDe(req);
    await d().transaction(async (tx) => {
      const t = asDb(tx);
      const [v] = await t.select({ status: vendas.status }).from(vendas).where(and(eq(vendas.id, id), eq(vendas.empresaId, empresaId))).for('update').limit(1);
      if (!v) throw app.httpErrors.notFound('venda não encontrada');
      if (v.status !== 'ABERTA') throw new RegraNegocio(409, 'venda_nao_editavel', 'Só é possível editar vendas em aberto.');
      const m = await montar(t, empresaId, body);
      await t.delete(vendaItens).where(eq(vendaItens.vendaId, id));
      await t.insert(vendaItens).values(itensRows(id, m));
      await t.update(vendas).set({
        clienteId: body.clienteId, localEntregaId: body.localEntregaId, condicaoPagamento: body.condicaoPagamento ?? null, obs: body.obs ?? null,
        baseTroca: body.baseTroca, codigoGarantia: body.codigoGarantia ?? null, totalBruto: fromUnits(m.bruto), totalDesconto: fromUnits(m.desconto),
        totalLiquido: fromUnits(m.liquido), atualizadoEm: new Date(),
      }).where(eq(vendas.id, id));
    });
    return detalhe(d(), id, empresaId);
  });

  // ---------- finalizar: baixa estoque + registra pagamentos + gera títulos, tudo ou nada ----------
  app.post('/vendas/:id/finalizar', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const { pagamentos } = finalizarBody.parse(req.body);
    const empresaId = empresaDe(req);

    await d().transaction(async (tx) => {
      const t = asDb(tx);
      // Transição atômica: com duas requisições simultâneas, só uma vira CONCLUIDA; a outra espera o commit e vê 0 linhas.
      const [v] = await t
        .update(vendas)
        .set({ status: 'CONCLUIDA', emitidoEm: new Date(), atualizadoEm: new Date() })
        .where(and(eq(vendas.id, id), eq(vendas.empresaId, empresaId), eq(vendas.status, 'ABERTA')))
        .returning();
      if (!v) {
        const [ex] = await t.select({ status: vendas.status }).from(vendas).where(and(eq(vendas.id, id), eq(vendas.empresaId, empresaId))).limit(1);
        if (!ex) throw app.httpErrors.notFound('venda não encontrada');
        throw new RegraNegocio(409, 'venda_nao_aberta', `Esta venda já está ${ex.status === 'CONCLUIDA' ? 'concluída' : 'cancelada'}.`);
      }

      conferirPagamentos(pagamentos, toUnits(v.totalLiquido ?? '0'));

      const itens = await t.select({ produtoId: vendaItens.produtoId, quantidade: vendaItens.quantidade, descricao: produtos.descricao }).from(vendaItens).innerJoin(produtos, eq(produtos.id, vendaItens.produtoId)).where(eq(vendaItens.vendaId, id)).orderBy(asc(vendaItens.linha));
      if (!itens.length) throw new RegraNegocio(422, 'venda_sem_itens', 'A venda não tem itens.');
      if (!v.localEntregaId) throw new RegraNegocio(422, 'local_invalido', 'A venda não tem local de estoque.');

      for (const it of itens) {
        try {
          await movimentarEm(tx, { empresaId, produtoId: it.produtoId, localId: v.localEntregaId, tipo: 'SAIDA', quantidade: it.quantidade, documentoOrigem: `venda:${v.numero}`, motivo: 'Venda', responsavelId: req.auth!.sub });
        } catch (e) {
          if (e instanceof EstoqueInsuficiente) throw new RegraNegocio(409, 'estoque_insuficiente', `Estoque insuficiente de "${it.descricao}".`, { produtoId: it.produtoId });
          throw e;
        }
      }

      const ordenados = ordenarPagamentos(pagamentos);
      const prazo = ordenados.filter((p) => A_PRAZO.has(p.forma));
      await t.insert(vendaPagamentos).values(ordenados.map((p, i) => ({ vendaId: id, forma: p.forma, valor: p.valor, vencimento: p.vencimento, parcela: p.parcela ?? i + 1 })));
      let n = 0;
      for (const p of prazo) {
        n++;
        await t.insert(contasReceber).values({
          empresaId, numero: await proximoNumero(tx, empresaId, 'contas_receber'), devedorId: v.clienteId, origem: 'VENDA', origemRef: id,
          titulo: `Venda ${v.numero} — parcela ${n}/${prazo.length}`, valor: p.valor, vencimento: p.vencimento!, formaPagamento: p.forma,
        });
      }
    });
    return detalhe(d(), id, empresaId);
  });

  // ---------- cancelar ----------
  app.post('/vendas/:id/cancelar', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const empresaId = empresaDe(req);
    await d().transaction(async (tx) => {
      const t = asDb(tx);
      const [v] = await t.select().from(vendas).where(and(eq(vendas.id, id), eq(vendas.empresaId, empresaId))).for('update').limit(1);
      if (!v) throw app.httpErrors.notFound('venda não encontrada');
      if (v.status === 'CANCELADA') throw new RegraNegocio(409, 'venda_ja_cancelada', 'Esta venda já está cancelada.');
      if (v.status === 'CONCLUIDA') {
        if (v.notaId) throw new RegraNegocio(409, 'venda_com_nota', 'Venda com NF-e emitida não pode ser cancelada por aqui.');
        const titulos = await t.select().from(contasReceber).where(and(eq(contasReceber.empresaId, empresaId), eq(contasReceber.origem, 'VENDA'), eq(contasReceber.origemRef, id)));
        if (titulos.some((x) => x.status === 'PAGO' || toUnits(x.pagoValor ?? '0') > 0n)) {
          throw new RegraNegocio(409, 'titulo_pago', 'Há recebimentos lançados para esta venda. Estorne os recebimentos antes de cancelar.');
        }
        if (!v.localEntregaId) throw new RegraNegocio(409, 'local_invalido', 'A venda não tem local de estoque para devolver os itens.');
        await t.update(contasReceber).set({ status: 'CANCELADO', atualizadoEm: new Date() }).where(and(eq(contasReceber.empresaId, empresaId), eq(contasReceber.origem, 'VENDA'), eq(contasReceber.origemRef, id), inArray(contasReceber.status, ['ABERTO'])));
        const itens = await t.select({ produtoId: vendaItens.produtoId, quantidade: vendaItens.quantidade }).from(vendaItens).where(eq(vendaItens.vendaId, id));
        for (const it of itens) {
          await movimentarEm(tx, { empresaId, produtoId: it.produtoId, localId: v.localEntregaId, tipo: 'DEVOLUCAO', quantidade: it.quantidade, documentoOrigem: `venda:${v.numero}`, motivo: 'Cancelamento da venda', responsavelId: req.auth!.sub });
        }
      }
      await t.update(vendas).set({ status: 'CANCELADA', atualizadoEm: new Date() }).where(eq(vendas.id, id));
    });
    return detalhe(d(), id, empresaId);
  });
}
