import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import {
  db, compras, compraItens, entradas, entradaItens, entradaPagamentos, produtos, pessoas, locaisEstoque, contasPagar,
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

const itemBody = z.object({ produtoId: z.string().uuid(), quantidade: decPositivo, custoUnitario: naoNegativo.optional(), obs: z.string().optional() });
const compraBody = z.object({
  fornecedorId: z.string().uuid(),
  localRecebimentoId: z.string().uuid(),
  condicaoPagamento: z.string().optional(),
  obs: z.string().optional(),
  itens: z.array(itemBody).min(1, 'a compra precisa de ao menos um item').max(200),
});
const receberBody = z.object({
  /** omitido = recebe tudo o que ainda falta */
  itens: z.array(z.object({ compraItemId: z.string().uuid(), quantidade: decPositivo })).min(1).max(200).optional(),
  dataEntrada: dataISO.optional(),
  obs: z.string().optional(),
  pagamentos: pagamentosSchema,
});
const listQuery = pageQuery.extend({
  status: z.enum(['ABERTA', 'PARCIAL', 'RECEBIDA', 'CANCELADA']).optional(),
  fornecedorId: z.string().uuid().optional(),
  busca: z.string().trim().min(1).optional(),
  de: dataISO.optional(),
  ate: dataISO.optional(),
});

export async function registerCompraRoutes(app: FastifyInstance) {
  const d = () => db();

  async function montar(t: D, empresaId: string, b: z.infer<typeof compraBody>) {
    const [forn] = await t.select({ id: pessoas.id, status: pessoas.status, tipo: pessoas.tipo }).from(pessoas).where(and(eq(pessoas.id, b.fornecedorId), eq(pessoas.empresaId, empresaId))).limit(1);
    if (!forn) throw new RegraNegocio(422, 'fornecedor_invalido', 'Fornecedor não encontrado nesta empresa.');
    if (forn.tipo === 'CLIENTE') throw new RegraNegocio(422, 'fornecedor_invalido', 'Este cadastro é só de cliente; altere o tipo para comprar dele.');
    if (forn.status !== 'ATIVO') throw new RegraNegocio(422, 'fornecedor_inativo', 'O fornecedor está inativo.');
    const [loc] = await t.select({ ativo: locaisEstoque.ativo }).from(locaisEstoque).where(and(eq(locaisEstoque.id, b.localRecebimentoId), eq(locaisEstoque.empresaId, empresaId))).limit(1);
    if (!loc || !loc.ativo) throw new RegraNegocio(422, 'local_invalido', 'Local de estoque inválido ou inativo.');

    const ids = [...new Set(b.itens.map((i) => i.produtoId))];
    const prods = await t.select().from(produtos).where(and(inArray(produtos.id, ids), eq(produtos.empresaId, empresaId)));
    const porId = new Map(prods.map((p) => [p.id, p]));
    const linhas = b.itens.map((it, idx) => {
      const p = porId.get(it.produtoId);
      if (!p) throw new RegraNegocio(422, 'produto_invalido', 'Produto não encontrado nesta empresa.');
      if (!p.ativo) throw new RegraNegocio(422, 'produto_inativo', `O produto "${p.descricao}" está inativo.`);
      // o cadastro grava custo 0 quando não informado: só vale como custo se for maior que zero (custo 0 explícito = bonificação)
      const custoStr = it.custoUnitario ?? (p.precoCusto !== null && Number(p.precoCusto) > 0 ? p.precoCusto : null);
      if (custoStr === null || custoStr === undefined) throw new RegraNegocio(422, 'custo_indefinido', `Informe o custo de "${p.descricao}" (o produto não tem custo cadastrado).`);
      const custo = toUnits(custoStr);
      const qtd = toUnits(it.quantidade);
      return { prod: p, linha: idx + 1, qtd: it.quantidade, custo, subtotal: round2(mul(qtd, custo)), obs: it.obs };
    });
    const total = sum(linhas.map((l) => l.subtotal));
    if (total <= 0n) throw new RegraNegocio(422, 'total_zerado', 'O total da compra precisa ser maior que zero.');
    return { linhas, total };
  }
  type Montado = Awaited<ReturnType<typeof montar>>;
  const itensRows = (compraId: string, m: Montado) =>
    m.linhas.map((l) => ({ compraId, produtoId: l.prod.id, quantidade: l.qtd, unidade: l.prod.unidade, custoUnitario: fromUnits(l.custo), subtotal: fromUnits(l.subtotal), linha: l.linha, obs: l.obs }));

  async function detalhe(t: D, id: string, empresaId: string) {
    const [c] = await t
      .select({ compra: compras, fornecedorNome: pessoas.razaoSocial, fornecedorDocumento: pessoas.documento, localNome: locaisEstoque.nome })
      .from(compras)
      .innerJoin(pessoas, eq(pessoas.id, compras.fornecedorId))
      .leftJoin(locaisEstoque, eq(locaisEstoque.id, compras.localRecebimentoId))
      .where(and(eq(compras.id, id), eq(compras.empresaId, empresaId)))
      .limit(1);
    if (!c) throw app.httpErrors.notFound('compra não encontrada');
    const [itens, ents] = await Promise.all([
      t.select({ id: compraItens.id, linha: compraItens.linha, produtoId: compraItens.produtoId, codigo: produtos.codigo, descricao: produtos.descricao, unidade: compraItens.unidade, quantidade: compraItens.quantidade, quantidadeRecebida: compraItens.quantidadeRecebida, custoUnitario: compraItens.custoUnitario, subtotal: compraItens.subtotal, obs: compraItens.obs })
        .from(compraItens).innerJoin(produtos, eq(produtos.id, compraItens.produtoId)).where(eq(compraItens.compraId, id)).orderBy(asc(compraItens.linha)),
      t.select().from(entradas).where(and(eq(entradas.compraId, id), eq(entradas.empresaId, empresaId))).orderBy(asc(entradas.criadaEm)),
    ]);
    const entIds = ents.map((e) => e.id);
    const [pags, tits] = entIds.length
      ? await Promise.all([
          t.select().from(entradaPagamentos).where(inArray(entradaPagamentos.entradaId, entIds)).orderBy(sql`${entradaPagamentos.vencimento} asc nulls first`, asc(entradaPagamentos.criadoEm)),
          t.select().from(contasPagar).where(and(eq(contasPagar.empresaId, empresaId), eq(contasPagar.origem, 'COMPRA'), inArray(contasPagar.origemRef, entIds))).orderBy(asc(contasPagar.vencimento)),
        ])
      : [[], []];
    return {
      ...c.compra, fornecedorNome: c.fornecedorNome, fornecedorDocumento: c.fornecedorDocumento, localNome: c.localNome,
      itens: itens.map((i) => ({ ...i, pendente: fromUnits(toUnits(i.quantidade) - toUnits(i.quantidadeRecebida ?? '0')) })),
      entradas: ents.map((e) => ({ ...e, pagamentos: pags.filter((p) => p.entradaId === e.id), titulos: tits.filter((x) => x.origemRef === e.id) })),
    };
  }

  // ---------- consulta ----------
  app.get('/compras', async (req) => {
    const q = listQuery.parse(req.query);
    const dia = sql`(${compras.criadaEm} at time zone 'UTC' at time zone 'America/Sao_Paulo')::date`;
    const where = and(
      eq(compras.empresaId, empresaDe(req)),
      q.status ? eq(compras.status, q.status) : undefined,
      q.fornecedorId ? eq(compras.fornecedorId, q.fornecedorId) : undefined,
      q.de ? gte(dia, sql`${q.de}::date`) : undefined,
      q.ate ? lte(dia, sql`${q.ate}::date`) : undefined,
      q.busca ? or(contem(compras.numero, q.busca), contem(pessoas.razaoSocial, q.busca)) : undefined,
    );
    const [rows, [tot]] = await Promise.all([
      d().select({ id: compras.id, numero: compras.numero, status: compras.status, fornecedorId: compras.fornecedorId, fornecedorNome: pessoas.razaoSocial, totalValor: compras.totalValor, criadaEm: compras.criadaEm })
        .from(compras).innerJoin(pessoas, eq(pessoas.id, compras.fornecedorId)).where(where)
        .orderBy(desc(compras.criadaEm)).limit(paginate(q).limit).offset(paginate(q).offset),
      d().select({ n: count() }).from(compras).innerJoin(pessoas, eq(pessoas.id, compras.fornecedorId)).where(where),
    ]);
    return paged(rows, tot!.n, q);
  });

  app.get('/compras/:id', async (req) => detalhe(d(), uuidParam.parse(req.params).id, empresaDe(req)));

  // ---------- rascunho ----------
  app.post('/compras', async (req, reply) => {
    const body = compraBody.parse(req.body);
    const empresaId = empresaDe(req);
    const id = await d().transaction(async (tx) => {
      const t = asDb(tx);
      const m = await montar(t, empresaId, body);
      const numero = await proximoNumero(tx, empresaId, 'compras');
      const [c] = await t.insert(compras).values({ empresaId, numero, fornecedorId: body.fornecedorId, localRecebimentoId: body.localRecebimentoId, condicaoPagamento: body.condicaoPagamento, obs: body.obs, totalValor: fromUnits(m.total) }).returning({ id: compras.id });
      await t.insert(compraItens).values(itensRows(c!.id, m));
      return c!.id;
    });
    return reply.code(201).send(await detalhe(d(), id, empresaId));
  });

  app.put('/compras/:id', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const body = compraBody.parse(req.body);
    const empresaId = empresaDe(req);
    await d().transaction(async (tx) => {
      const t = asDb(tx);
      const [c] = await t.select({ status: compras.status }).from(compras).where(and(eq(compras.id, id), eq(compras.empresaId, empresaId))).for('update').limit(1);
      if (!c) throw app.httpErrors.notFound('compra não encontrada');
      if (c.status !== 'ABERTA') throw new RegraNegocio(409, 'compra_nao_editavel', 'Só é possível editar compras em aberto, sem recebimentos.');
      const m = await montar(t, empresaId, body);
      await t.delete(compraItens).where(eq(compraItens.compraId, id));
      await t.insert(compraItens).values(itensRows(id, m));
      await t.update(compras).set({ fornecedorId: body.fornecedorId, localRecebimentoId: body.localRecebimentoId, condicaoPagamento: body.condicaoPagamento ?? null, obs: body.obs ?? null, totalValor: fromUnits(m.total), atualizadaEm: new Date() }).where(eq(compras.id, id));
    });
    return detalhe(d(), id, empresaId);
  });

  // ---------- receber mercadoria: entrada + estoque (custo médio) + contas a pagar, tudo ou nada ----------
  app.post('/compras/:id/receber', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const body = receberBody.parse(req.body);
    const empresaId = empresaDe(req);

    await d().transaction(async (tx) => {
      const t = asDb(tx);
      const [c] = await t.select().from(compras).where(and(eq(compras.id, id), eq(compras.empresaId, empresaId))).for('update').limit(1);
      if (!c) throw app.httpErrors.notFound('compra não encontrada');
      if (c.status !== 'ABERTA' && c.status !== 'PARCIAL') throw new RegraNegocio(409, 'compra_nao_recebivel', `Esta compra está ${c.status === 'RECEBIDA' ? 'totalmente recebida' : 'cancelada'}.`);
      if (!c.localRecebimentoId) throw new RegraNegocio(422, 'local_invalido', 'A compra não tem local de recebimento.');

      const linhas = await t.select({ item: compraItens, descricao: produtos.descricao }).from(compraItens).innerJoin(produtos, eq(produtos.id, compraItens.produtoId)).where(eq(compraItens.compraId, id)).orderBy(asc(compraItens.linha));
      const pendente = (i: typeof compraItens.$inferSelect) => toUnits(i.quantidade) - toUnits(i.quantidadeRecebida ?? '0');
      const pedido = body.itens ?? linhas.filter((l) => pendente(l.item) > 0n).map((l) => ({ compraItemId: l.item.id, quantidade: fromUnits(pendente(l.item)) }));
      if (new Set(pedido.map((p) => p.compraItemId)).size !== pedido.length) throw new RegraNegocio(422, 'item_repetido', 'Cada item da compra só pode aparecer uma vez no recebimento.');

      const recebendo = pedido.map((p) => {
        const l = linhas.find((x) => x.item.id === p.compraItemId);
        if (!l) throw new RegraNegocio(422, 'item_invalido', 'Item não pertence a esta compra.');
        const qtd = toUnits(p.quantidade);
        if (qtd > pendente(l.item)) throw new RegraNegocio(422, 'quantidade_maior_que_pendente', `"${l.descricao}": você está recebendo mais do que falta (${fromUnits(pendente(l.item))}).`, { compraItemId: l.item.id, pendente: fromUnits(pendente(l.item)) });
        return { l, qtd, subtotal: round2(mul(qtd, toUnits(l.item.custoUnitario))) };
      });
      if (!recebendo.length) throw new RegraNegocio(422, 'nada_a_receber', 'Não há itens pendentes para receber.');

      const total = sum(recebendo.map((r) => r.subtotal));
      conferirPagamentos(body.pagamentos, total);

      const numero = await proximoNumero(tx, empresaId, 'entradas');
      const [ent] = await t.insert(entradas).values({
        empresaId, numero, compraId: id, fornecedorId: c.fornecedorId, localEstoqueId: c.localRecebimentoId, dataEntrada: body.dataEntrada, totalValor: fromUnits(total), obs: body.obs, criadaPorId: req.auth!.sub,
      }).returning();
      await t.insert(entradaItens).values(recebendo.map((r, i) => ({ entradaId: ent!.id, compraItemId: r.l.item.id, produtoId: r.l.item.produtoId, quantidade: fromUnits(r.qtd), custoUnitario: r.l.item.custoUnitario, subtotal: fromUnits(r.subtotal), linha: i + 1 })));

      for (const r of recebendo) {
        await movimentarEm(tx, { empresaId, produtoId: r.l.item.produtoId, localId: c.localRecebimentoId, tipo: 'ENTRADA', quantidade: fromUnits(r.qtd), custoUnitario: r.l.item.custoUnitario, documentoOrigem: `compra:${c.numero}`, motivo: 'Compra', responsavelId: req.auth!.sub });
        await t.update(compraItens).set({ quantidadeRecebida: fromUnits(toUnits(r.l.item.quantidadeRecebida ?? '0') + r.qtd) }).where(eq(compraItens.id, r.l.item.id));
      }
      const completa = linhas.every((l) => {
        const rec = recebendo.find((r) => r.l.item.id === l.item.id);
        return toUnits(l.item.quantidadeRecebida ?? '0') + (rec?.qtd ?? 0n) >= toUnits(l.item.quantidade);
      });
      await t.update(compras).set({ status: completa ? 'RECEBIDA' : 'PARCIAL', atualizadaEm: new Date() }).where(eq(compras.id, id));

      const ordenados = ordenarPagamentos(body.pagamentos);
      await t.insert(entradaPagamentos).values(ordenados.map((p, i) => ({ entradaId: ent!.id, forma: p.forma, valor: p.valor, vencimento: p.vencimento, parcela: p.parcela ?? i + 1 })));
      const prazo = ordenados.filter((p) => A_PRAZO.has(p.forma));
      let n = 0;
      for (const p of prazo) {
        n++;
        await t.insert(contasPagar).values({
          empresaId, numero: await proximoNumero(tx, empresaId, 'contas_pagar'), credorId: c.fornecedorId, origem: 'COMPRA', origemRef: ent!.id,
          titulo: `Compra ${c.numero} / Entrada ${ent!.numero} — parcela ${n}/${prazo.length}`, valor: p.valor, vencimento: p.vencimento!, formaPagamento: p.forma,
        });
      }
    });
    return detalhe(d(), id, empresaId);
  });

  // ---------- estornar um recebimento ----------
  app.post('/compras/:id/entradas/:entradaId/estornar', async (req) => {
    const { id, entradaId } = z.object({ id: z.string().uuid(), entradaId: z.string().uuid() }).parse(req.params);
    const empresaId = empresaDe(req);
    await d().transaction(async (tx) => {
      const t = asDb(tx);
      const [c] = await t.select().from(compras).where(and(eq(compras.id, id), eq(compras.empresaId, empresaId))).for('update').limit(1);
      if (!c) throw app.httpErrors.notFound('compra não encontrada');
      const [ent] = await t.select().from(entradas).where(and(eq(entradas.id, entradaId), eq(entradas.compraId, id), eq(entradas.empresaId, empresaId))).limit(1);
      if (!ent) throw app.httpErrors.notFound('entrada não encontrada');
      if (ent.status === 'ESTORNADA') throw new RegraNegocio(409, 'entrada_ja_estornada', 'Esta entrada já foi estornada.');

      const titulos = await t.select().from(contasPagar).where(and(eq(contasPagar.empresaId, empresaId), eq(contasPagar.origem, 'COMPRA'), eq(contasPagar.origemRef, entradaId)));
      if (titulos.some((x) => x.status === 'PAGO' || toUnits(x.pagoValor ?? '0') > 0n)) {
        throw new RegraNegocio(409, 'titulo_pago', 'Há pagamentos lançados para esta entrada. Estorne os pagamentos antes.');
      }
      if (!ent.localEstoqueId) throw new RegraNegocio(409, 'local_invalido', 'A entrada não tem local de estoque.');

      const itens = await t.select({ it: entradaItens, descricao: produtos.descricao }).from(entradaItens).innerJoin(produtos, eq(produtos.id, entradaItens.produtoId)).where(eq(entradaItens.entradaId, entradaId)).orderBy(asc(entradaItens.linha));
      for (const { it, descricao } of itens) {
        try {
          await movimentarEm(tx, { empresaId, produtoId: it.produtoId, localId: ent.localEstoqueId, tipo: 'SAIDA', quantidade: it.quantidade, documentoOrigem: `entrada:${ent.numero}`, motivo: 'Estorno de entrada de compra', responsavelId: req.auth!.sub });
        } catch (e) {
          if (e instanceof EstoqueInsuficiente) throw new RegraNegocio(409, 'estoque_insuficiente', `Não é possível estornar: parte de "${descricao}" já saiu do estoque.`, { produtoId: it.produtoId });
          throw e;
        }
        if (it.compraItemId) {
          const [ci] = await t.select({ q: compraItens.quantidadeRecebida }).from(compraItens).where(eq(compraItens.id, it.compraItemId)).limit(1);
          if (ci) await t.update(compraItens).set({ quantidadeRecebida: fromUnits(toUnits(ci.q ?? '0') - toUnits(it.quantidade)) }).where(eq(compraItens.id, it.compraItemId));
        }
      }
      await t.update(contasPagar).set({ status: 'CANCELADO', atualizadoEm: new Date() }).where(and(eq(contasPagar.empresaId, empresaId), eq(contasPagar.origem, 'COMPRA'), eq(contasPagar.origemRef, entradaId), eq(contasPagar.status, 'ABERTO')));
      await t.update(entradas).set({ status: 'ESTORNADA', estornadaEm: new Date() }).where(eq(entradas.id, entradaId));

      const restantes = await t.select({ q: compraItens.quantidade, r: compraItens.quantidadeRecebida }).from(compraItens).where(eq(compraItens.compraId, id));
      const nada = restantes.every((x) => toUnits(x.r ?? '0') === 0n);
      const tudo = restantes.every((x) => toUnits(x.r ?? '0') >= toUnits(x.q));
      await t.update(compras).set({ status: nada ? 'ABERTA' : tudo ? 'RECEBIDA' : 'PARCIAL', atualizadaEm: new Date() }).where(eq(compras.id, id));
    });
    return detalhe(d(), id, empresaId);
  });

  // ---------- cancelar a compra (só sem recebimentos ativos) ----------
  app.post('/compras/:id/cancelar', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const empresaId = empresaDe(req);
    await d().transaction(async (tx) => {
      const t = asDb(tx);
      const [c] = await t.select({ status: compras.status }).from(compras).where(and(eq(compras.id, id), eq(compras.empresaId, empresaId))).for('update').limit(1);
      if (!c) throw app.httpErrors.notFound('compra não encontrada');
      if (c.status === 'CANCELADA') throw new RegraNegocio(409, 'compra_ja_cancelada', 'Esta compra já está cancelada.');
      if (c.status !== 'ABERTA') throw new RegraNegocio(409, 'compra_com_entradas', 'Há mercadoria recebida desta compra. Estorne os recebimentos antes de cancelar.');
      await t.update(compras).set({ status: 'CANCELADA', atualizadaEm: new Date() }).where(eq(compras.id, id));
    });
    return detalhe(d(), id, empresaId);
  });
}
