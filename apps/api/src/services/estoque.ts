import { and, eq, sql } from 'drizzle-orm';
import { db, estoqueSaldo, estoqueMovimentacoes, produtos, locaisEstoque } from '@ampera/db';

export type Tx = Parameters<Parameters<ReturnType<typeof db>['transaction']>[0]>[0];

export class EstoqueInsuficiente extends Error {
  constructor() {
    super('estoque insuficiente');
  }
}

export class RecursoInvalido extends Error {
  statusCode = 422;
}

export type TipoMov = 'ENTRADA' | 'SAIDA' | 'AJUSTE' | 'DEVOLUCAO' | 'TRANSFERENCIA';

export interface MovimentoInput {
  empresaId: string;
  produtoId: string;
  localId: string;
  tipo: TipoMov;
  /** ENTRADA/SAIDA/DEVOLUCAO/TRANSFERENCIA: positivo. AJUSTE: com sinal (negativo = baixa). */
  quantidade: string;
  custoUnitario?: string;
  localDestinoId?: string;
  documentoOrigem?: string;
  motivo?: string;
  responsavelId?: string;
}

const neg = (q: string) => (q.startsWith('-') ? q.slice(1) : `-${q}`);

/** Aplica um delta no saldo de forma atômica. Delta negativo nunca passa do disponível (qtd - reservado). */
async function aplicarDelta(tx: Tx, p: { produtoId: string; localId: string; delta: string; custoUnitario?: string }) {
  if (p.delta.startsWith('-')) {
    const r = await tx
      .update(estoqueSaldo)
      .set({ quantidade: sql`${estoqueSaldo.quantidade} + ${p.delta}::numeric`, atualizadoEm: new Date() })
      .where(
        and(
          eq(estoqueSaldo.produtoId, p.produtoId),
          eq(estoqueSaldo.localId, p.localId),
          sql`${estoqueSaldo.quantidade} - ${estoqueSaldo.reservado} + ${p.delta}::numeric >= 0`,
        ),
      )
      .returning({ q: estoqueSaldo.quantidade });
    if (r.length === 0) throw new EstoqueInsuficiente();
    return;
  }
  const custo = p.custoUnitario;
  await tx
    .insert(estoqueSaldo)
    .values({ produtoId: p.produtoId, localId: p.localId, quantidade: p.delta, custoMedio: custo ?? '0' })
    .onConflictDoUpdate({
      target: [estoqueSaldo.produtoId, estoqueSaldo.localId],
      set: {
        // custo médio ponderado só quando a entrada informa custo
        custoMedio:
          custo === undefined
            ? estoqueSaldo.custoMedio
            : sql`case when ${estoqueSaldo.quantidade} + ${p.delta}::numeric > 0
                 then (${estoqueSaldo.quantidade} * coalesce(${estoqueSaldo.custoMedio}, 0) + ${p.delta}::numeric * ${custo}::numeric)
                      / (${estoqueSaldo.quantidade} + ${p.delta}::numeric)
                 else ${estoqueSaldo.custoMedio} end`,
        quantidade: sql`${estoqueSaldo.quantidade} + ${p.delta}::numeric`,
        atualizadoEm: new Date(),
      },
    });
}

/** Produto e local(is) precisam ser da empresa — a FK sozinha não isola tenants. */
async function validarEscopo(tx: Tx, i: MovimentoInput) {
  const [prod] = await tx.select({ id: produtos.id }).from(produtos).where(and(eq(produtos.id, i.produtoId), eq(produtos.empresaId, i.empresaId))).limit(1);
  if (!prod) throw new RecursoInvalido('produto inválido para esta empresa');
  for (const localId of [i.localId, i.localDestinoId].filter((x): x is string => !!x)) {
    const [loc] = await tx.select({ id: locaisEstoque.id }).from(locaisEstoque).where(and(eq(locaisEstoque.id, localId), eq(locaisEstoque.empresaId, i.empresaId))).limit(1);
    if (!loc) throw new RecursoInvalido('local de estoque inválido para esta empresa');
  }
}

/** Executa a movimentação dentro de uma transação já aberta (venda, compra...), para ser tudo-ou-nada. */
export async function movimentarEm(tx: Tx, i: MovimentoInput) {
  {
    await validarEscopo(tx, i);
    const base = {
      empresaId: i.empresaId,
      produtoId: i.produtoId,
      documentoOrigem: i.documentoOrigem,
      motivo: i.motivo,
      responsavelId: i.responsavelId,
    };

    if (i.tipo === 'TRANSFERENCIA') {
      if (!i.localDestinoId) throw new RecursoInvalido('localDestinoId obrigatório na transferência');
      if (i.localDestinoId === i.localId) throw new RecursoInvalido('origem e destino iguais');
      await aplicarDelta(tx, { produtoId: i.produtoId, localId: i.localId, delta: neg(i.quantidade) });
      // custo da transferência: o custo médio da origem acompanha a mercadoria
      const [orig] = await tx.select({ cm: estoqueSaldo.custoMedio }).from(estoqueSaldo).where(and(eq(estoqueSaldo.produtoId, i.produtoId), eq(estoqueSaldo.localId, i.localId))).limit(1);
      const custo = orig?.cm ?? undefined;
      await aplicarDelta(tx, { produtoId: i.produtoId, localId: i.localDestinoId, delta: i.quantidade, custoUnitario: custo ?? undefined });
      return tx
        .insert(estoqueMovimentacoes)
        .values([
          { ...base, localId: i.localId, tipo: 'TRANSFERENCIA', quantidade: neg(i.quantidade), custoUnitario: custo },
          { ...base, localId: i.localDestinoId, tipo: 'TRANSFERENCIA', quantidade: i.quantidade, custoUnitario: custo },
        ])
        .returning();
    }

    const delta = i.tipo === 'SAIDA' ? neg(i.quantidade) : i.quantidade;
    await aplicarDelta(tx, { produtoId: i.produtoId, localId: i.localId, delta, custoUnitario: i.custoUnitario });
    return tx
      .insert(estoqueMovimentacoes)
      .values({ ...base, localId: i.localId, tipo: i.tipo, quantidade: delta, custoUnitario: i.custoUnitario })
      .returning();
  }
}

export const movimentar = (i: MovimentoInput) => db().transaction((tx) => movimentarEm(tx, i));
