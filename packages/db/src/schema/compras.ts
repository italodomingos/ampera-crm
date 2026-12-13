import { pgTable, uuid, text, timestamp, boolean, uniqueIndex, index, numeric, date, integer } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { locaisEstoque, produtos } from './catalogo';
import { empresas } from './empresas';
import { notas } from './fiscal';
import { pessoas } from './pessoas';
import { usuarios } from './usuarios';

export const statusCompra = ['ABERTA', 'PARCIAL', 'RECEBIDA', 'CANCELADA'] as const;
export type StatusCompra = (typeof statusCompra)[number];

/**
 * Compra / Ordem de Compra (módulo Entradas + Compras do sistema legado).
 * Representa o documento de entrada: recebimento de mercadoria de fornecedor.
 */
export const compras = pgTable(
  'compras',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    numero: text('numero').notNull(),
    fornecedorId: uuid('fornecedor_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'restrict' }).notNull(),
    status: text('status').notNull().$type<StatusCompra>().default('ABERTA'),
    condicaoPagamento: text('condicao_pagamento'),
    localRecebimentoId: uuid('local_recebimento_id').references((): AnyPgColumn => locaisEstoque.id, { onDelete: 'set null' }),
    totalValor: numeric('total_valor', { precision: 16, scale: 4 }).default('0'),
    totalFrete: numeric('total_frete', { precision: 16, scale: 4 }).default('0'),
    totalDespesa: numeric('total_despesa', { precision: 16, scale: 4 }).default('0'),
    notaEntradaId: uuid('nota_entrada_id').references((): AnyPgColumn => notas.id, { onDelete: 'set null' }), // vínculo fiscal (CT-e / NF-e de entrada)
    obs: text('obs'),
    criadaEm: timestamp('criada_em').notNull().defaultNow(),
    atualizadaEm: timestamp('atualizada_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_compras_empresa_numero').on(t.empresaId, t.numero),
    index('ix_compras_fornecedor').on(t.fornecedorId),
    index('ix_compras_status').on(t.status),
  ],
);

/** Itens da compra. */
export const compraItens = pgTable(
  'compra_itens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    compraId: uuid('compra_id').references((): AnyPgColumn => compras.id, { onDelete: 'cascade' }).notNull(),
    produtoId: uuid('produto_id').references((): AnyPgColumn => produtos.id, { onDelete: 'restrict' }).notNull(),
    quantidade: numeric('quantidade', { precision: 16, scale: 4 }).notNull(),
    quantidadeRecebida: numeric('quantidade_recebida', { precision: 16, scale: 4 }).default('0'),
    unidade: text('unidade').notNull().default('UN'),
    custoUnitario: numeric('custo_unitario', { precision: 14, scale: 4 }).notNull(),
    subtotal: numeric('subtotal', { precision: 16, scale: 4 }).notNull(),
    linha: integer('linha').notNull().default(1),
    obs: text('obs'),
  },
  (t) => [index('ix_compra_itens_compra').on(t.compraId), index('ix_compra_itens_produto').on(t.produtoId)],
);

/**
 * Entradas (baixa de NF-e de entrada → atualização de estoque).
 * Tabela de auditoria de recebimento: o que entrou, quando, de quem.
 */
export const entradas = pgTable(
  'entradas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    numero: text('numero').notNull(),
    compraId: uuid('compra_id').references((): AnyPgColumn => compras.id, { onDelete: 'set null' }),
    fornecedorId: uuid('fornecedor_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'restrict' }).notNull(),
    localEstoqueId: uuid('local_estoque_id').references((): AnyPgColumn => locaisEstoque.id, { onDelete: 'set null' }),
    tipo: text('tipo').notNull().default('MERCEARIA'), // MERCEARIA | SERVICIO | DEVOLUCAO
    dataEntrada: date('data_entrada').notNull().defaultNow(),
    totalValor: numeric('total_valor', { precision: 16, scale: 4 }).default('0'),
    obs: text('obs'),
    status: text('status').notNull().default('ATIVA'), // ATIVA | ESTORNADA
    estornadaEm: timestamp('estornada_em'),
    criadaPorId: uuid('criada_por_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'set null' }),
    criadaEm: timestamp('criada_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_entradas_empresa_numero').on(t.empresaId, t.numero),
    index('ix_entradas_fornecedor').on(t.fornecedorId),
    index('ix_entradas_data').on(t.dataEntrada),
  ],
);

export const entradaItens = pgTable(
  'entrada_itens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entradaId: uuid('entrada_id').references((): AnyPgColumn => entradas.id, { onDelete: 'cascade' }).notNull(),
    compraItemId: uuid('compra_item_id').references((): AnyPgColumn => compraItens.id, { onDelete: 'set null' }), // linha da compra atendida
    produtoId: uuid('produto_id').references((): AnyPgColumn => produtos.id, { onDelete: 'restrict' }).notNull(),
    quantidade: numeric('quantidade', { precision: 16, scale: 4 }).notNull(),
    custoUnitario: numeric('custo_unitario', { precision: 14, scale: 4 }).notNull(),
    subtotal: numeric('subtotal', { precision: 16, scale: 4 }).notNull(),
    linha: integer('linha').notNull().default(1),
  },
  (t) => [index('ix_entrada_itens_entrada').on(t.entradaId), index('ix_entrada_itens_produto').on(t.produtoId)],
);

/** Como a entrada foi paga (à vista ou a prazo) — o a prazo também gera títulos em contas a pagar. */
export const entradaPagamentos = pgTable(
  'entrada_pagamentos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    entradaId: uuid('entrada_id').references((): AnyPgColumn => entradas.id, { onDelete: 'cascade' }).notNull(),
    forma: text('forma').notNull(), // DINHEIRO | PIX | DEBITO | CREDITO | BOLETO | CHEQUE | A_VENCER
    valor: numeric('valor', { precision: 16, scale: 4 }).notNull(),
    vencimento: date('vencimento'),
    parcela: integer('parcela'),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [index('ix_entradapag_entrada').on(t.entradaId)],
);
