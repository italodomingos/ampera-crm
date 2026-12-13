import { pgTable, uuid, text, timestamp, boolean, uniqueIndex, check, index, numeric, integer } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { empresas } from './empresas';
import { usuarios } from './usuarios';

export const tipoProduto = ['MERCEARIA', 'SERVICO', 'BATERIA', 'SUCATA'] as const;
export type TipoProduto = (typeof tipoProduto)[number];

/**
 * Produto (bateria, acessórios, serviço). `ncm` + `cst` alimentam a NF-e;
 * `bateria` carrega os campos do domínio (marca, grupo, garantia padrão).
 */
export const produtos = pgTable(
  'produtos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    codigo: text('codigo').notNull(), // código interno (pode vir do sistema legado)
    codigoBarras: text('codigo_barras'),
    tipo: text('tipo').notNull().$type<TipoProduto>().default('MERCEARIA'),
    descricao: text('descricao').notNull(),
    unidade: text('unidade').notNull().default('UN'), // UN | KG | CX | PAR
    marca: text('marca'),
    grupo: text('grupo'), // Grupo de Produto (bateria)
    ncm: text('ncm'),
    cnae: text('cnae'),
    cst: text('cst'),
    cfopPadrao: text('cfop_padrao'),
    tributado: boolean('tributado').notNull().default(true),
    ativo: boolean('ativo').notNull().default(true),
    precoCusto: numeric('preco_custo', { precision: 14, scale: 4 }).default('0'),
    precoVendaPadrao: numeric('preco_venda_padrao', { precision: 14, scale: 4 }),
    // domínio bateria
    garantiaMeses: integer('garantia_meses'),
    voltagem: text('voltagem'),
    ampereHora: numeric('ampere_hora', { precision: 6, scale: 1 }),
    obs: text('obs'),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_produtos_empresa_codigo').on(t.empresaId, t.codigo),
    index('ix_produtos_empresa').on(t.empresaId),
    index('ix_produtos_tipo').on(t.tipo),
    index('ix_produtos_nem').on(t.ncm),
  ],
);

/** Locais de estoque (Local de Estoque do sistema legado). */
export const locaisEstoque = pgTable(
  'locais_estoque',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    codigo: text('codigo').notNull(),
    nome: text('nome').notNull(),
    ativo: boolean('ativo').notNull().default(true),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('uk_locais_empresa_codigo').on(t.empresaId, t.codigo)],
);

/** Saldo em estoque por produto/local (espelho de alta performance). */
export const estoqueSaldo = pgTable(
  'estoque_saldo',
  {
    produtoId: uuid('produto_id').references((): AnyPgColumn => produtos.id, { onDelete: 'cascade' }).notNull(),
    localId: uuid('local_id').references((): AnyPgColumn => locaisEstoque.id, { onDelete: 'restrict' }).notNull(),
    quantidade: numeric('quantidade', { precision: 16, scale: 4 }).notNull().default('0'),
    reservado: numeric('reservado', { precision: 16, scale: 4 }).notNull().default('0'),
    custoMedio: numeric('custo_medio', { precision: 14, scale: 4 }).default('0'),
    atualizadoEm: timestamp('atualizado_em').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('uk_estoque_produto_local').on(t.produtoId, t.localId)],
);

/** Movimentação de estoque (ENTRADA | SAIDA | AJUSTE | DEVOLUCAO | TRANSFERENCIA). */
export const estoqueMovimentacoes = pgTable(
  'estoque_movimentacoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    produtoId: uuid('produto_id').references((): AnyPgColumn => produtos.id, { onDelete: 'restrict' }).notNull(),
    localId: uuid('local_id').references((): AnyPgColumn => locaisEstoque.id, { onDelete: 'restrict' }).notNull(),
    tipo: text('tipo').notNull(), // ENTRADA | SAIDA | AJUSTE | DEVOLUCAO | TRANSFERENCIA
    quantidade: numeric('quantidade', { precision: 16, scale: 4 }).notNull(), // negativo = saída
    custoUnitario: numeric('custo_unitario', { precision: 14, scale: 4 }),
    documentoOrigem: text('documento_origem'), // ex: nota_id
    motivo: text('motivo'),
    responsavelId: uuid('responsavel_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [
    index('ix_estmov_produto').on(t.produtoId),
    index('ix_estmov_empresa').on(t.empresaId),
    index('ix_estmov_doc').on(t.documentoOrigem),
  ],
);

/** Tabela de preço (Tabela de Preço do sistema legado). */
export const tabelasPreco = pgTable(
  'tabelas_preco',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    nome: text('nome').notNull(),
    ativa: boolean('ativa').notNull().default(true),
    criadaEm: timestamp('criada_em').notNull().defaultNow(),
  },
  (t) => [index('ix_tabela_empresa').on(t.empresaId)],
);

/** Itens da tabela (produto × preço × validade). */
export const tabelaPrecoItens = pgTable(
  'tabela_preco_itens',
  {
    tabelaId: uuid('tabela_id').references((): AnyPgColumn => tabelasPreco.id, { onDelete: 'cascade' }).notNull(),
    produtoId: uuid('produto_id').references((): AnyPgColumn => produtos.id, { onDelete: 'restrict' }).notNull(),
    preco: numeric('preco', { precision: 14, scale: 4 }).notNull(),
    validoAte: timestamp('valido_ate'),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('uk_tabela_item').on(t.tabelaId, t.produtoId)],
);
