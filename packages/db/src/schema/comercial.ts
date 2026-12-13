import { pgTable, uuid, text, timestamp, boolean, uniqueIndex, check, index, numeric, date, integer } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { locaisEstoque, produtos, tabelasPreco } from './catalogo';
import { empresas } from './empresas';
import { notas } from './fiscal';
import { pessoas } from './pessoas';
import { usuarios } from './usuarios';

export const statusPedido = ['ABERTO', 'EMPRESTADO', 'APROVADO', 'EMITIDO', 'CANCELADO', 'DEVOLVIDO'] as const;
export type StatusPedido = (typeof statusPedido)[number];

export const statusVenda = ['ABERTA', 'PARCIAL', 'CONCLUIDA', 'CANCELADA', 'DEVOLVIDA'] as const;
export type StatusVenda = (typeof statusVenda)[number];

/**
 * Pedido (Pedido de Venda / Pedido Simplificado do sistema legado).
 * Pode virar Venda (Saída) — vínculo 1:N via `pedido_id` na venda.
 */
export const pedidos = pgTable(
  'pedidos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    numero: text('numero').notNull(), // sequencial por empresa
    tipo: text('tipo').notNull().default('VENDA'), // VENDA | ORCAMENTO | COMPRA
    clienteId: uuid('cliente_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'set null' }),
    pessoaId: uuid('pessoa_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'restrict' }).notNull(), // quem é o documento (cliente ou fornecedor)
    status: text('status').notNull().$type<StatusPedido>().default('ABERTO'),
    condicaoPagamento: text('condicao_pagamento'), // condição de parcelamento
    tabelaPrecoId: uuid('tabela_preco_id').references((): AnyPgColumn => tabelasPreco.id, { onDelete: 'set null' }),
    vendedorId: uuid('vendedor_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'set null' }),
    localEntregaId: uuid('local_entrega_id').references((): AnyPgColumn => locaisEstoque.id, { onDelete: 'set null' }), // local de estoque
    observacao: text('observacao'),
    totalBruto: numeric('total_bruto', { precision: 16, scale: 4 }).default('0'),
    totalDesconto: numeric('total_desconto', { precision: 16, scale: 4 }).default('0'),
    totalLiquido: numeric('total_liquido', { precision: 16, scale: 4 }).default('0'),
    emitidoEm: timestamp('emitido_em'),
    canceladoEm: timestamp('cancelado_em'),
    criadoPorId: uuid('criado_por_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_pedidos_empresa_numero').on(t.empresaId, t.numero),
    index('ix_pedidos_cliente').on(t.pessoaId),
    index('ix_pedidos_status').on(t.status),
  ],
);

/** Itens do pedido. */
export const pedidoItens = pgTable(
  'pedido_itens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pedidoId: uuid('pedido_id').references((): AnyPgColumn => pedidos.id, { onDelete: 'cascade' }).notNull(),
    produtoId: uuid('produto_id').references((): AnyPgColumn => produtos.id, { onDelete: 'restrict' }).notNull(),
    quantidade: numeric('quantidade', { precision: 16, scale: 4 }).notNull(),
    unidade: text('unidade').notNull().default('UN'),
    precoUnitario: numeric('preco_unitario', { precision: 14, scale: 4 }).notNull(),
    desconto: numeric('desconto', { precision: 14, scale: 4 }).default('0'),
    subtotal: numeric('subtotal', { precision: 16, scale: 4 }).notNull(),
    linha: integer('linha').notNull().default(1),
    obs: text('obs'),
  },
  (t) => [index('ix_pedido_itens_pedido').on(t.pedidoId), index('ix_pedido_itens_produto').on(t.produtoId)],
);

/**
 * Venda (Saída) — o documento comercial. Emitir NF-e é uma transição de estado
 * `status: ABERTA -> CONCLUIDA` com `nota_id` preenchido (idempotente).
 */
export const vendas = pgTable(
  'vendas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    numero: text('numero').notNull(),
    tipo: text('tipo').notNull().default('VENDA'), // VENDA | DEVOLUCAO | AMOSTRA | BASE_TROCA | CONSIGNACAO
    status: text('status').notNull().$type<StatusVenda>().default('ABERTA'),
    clienteId: uuid('cliente_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'restrict' }).notNull(),
    pedidoId: uuid('pedido_id').references((): AnyPgColumn => pedidos.id, { onDelete: 'set null' }),
    condicaoPagamento: text('condicao_pagamento'),
    localEntregaId: uuid('local_entrega_id').references((): AnyPgColumn => locaisEstoque.id, { onDelete: 'set null' }),
    totalBruto: numeric('total_bruto', { precision: 16, scale: 4 }).default('0'),
    totalDesconto: numeric('total_desconto', { precision: 16, scale: 4 }).default('0'),
    totalIcms: numeric('total_icms', { precision: 16, scale: 4 }).default('0'),
    totalLiquido: numeric('total_liquido', { precision: 16, scale: 4 }).default('0'),
    // vínculo fiscal
    notaId: uuid('nota_id').references((): AnyPgColumn => notas.id, { onDelete: 'set null' }),
    // domínio bateria
    baseTroca: boolean('base_troca').notNull().default(false),
    codigoGarantia: text('codigo_garantia'),
    obs: text('obs'),
    emitidoEm: timestamp('emitido_em'),
    criadoPorId: uuid('criado_por_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_vendas_empresa_numero').on(t.empresaId, t.numero),
    index('ix_vendas_cliente').on(t.clienteId),
    index('ix_vendas_status').on(t.status),
    index('ix_vendas_nota').on(t.notaId),
  ],
);

/** Itens da venda. */
export const vendaItens = pgTable(
  'venda_itens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    vendaId: uuid('venda_id').references((): AnyPgColumn => vendas.id, { onDelete: 'cascade' }).notNull(),
    produtoId: uuid('produto_id').references((): AnyPgColumn => produtos.id, { onDelete: 'restrict' }).notNull(),
    quantidade: numeric('quantidade', { precision: 16, scale: 4 }).notNull(),
    unidade: text('unidade').notNull().default('UN'),
    precoUnitario: numeric('preco_unitario', { precision: 14, scale: 4 }).notNull(),
    desconto: numeric('desconto', { precision: 14, scale: 4 }).default('0'),
    subtotal: numeric('subtotal', { precision: 16, scale: 4 }).notNull(),
    icmsAl: numeric('icms_al', { precision: 8, scale: 4 }),
    icmsValor: numeric('icms_valor', { precision: 16, scale: 4 }),
    cfop: text('cfop'),
    ncm: text('ncm'),
    cst: text('cst'),
    linha: integer('linha').notNull().default(1),
    obs: text('obs'),
  },
  (t) => [index('ix_venda_itens_venda').on(t.vendaId), index('ix_venda_itens_produto').on(t.produtoId)],
);

/** Formas de pagamento de uma venda (à vista, parcelado, cartão, cheque). */
export const vendaPagamentos = pgTable(
  'venda_pagamentos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    vendaId: uuid('venda_id').references((): AnyPgColumn => vendas.id, { onDelete: 'cascade' }).notNull(),
    forma: text('forma').notNull(), // DINHEIRO | PIX | DEBITO | CREDITO | BOLETO | CHEQUE | A_VENCER
    valor: numeric('valor', { precision: 16, scale: 4 }).notNull(),
    vencimento: date('vencimento'),
    parcela: integer('parcela'),
    cheques: text('cheques'), // num banco agência
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [index('ix_vendapag_venda').on(t.vendaId)],
);
