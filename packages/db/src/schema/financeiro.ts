import { pgTable, uuid, text, timestamp, boolean, uniqueIndex, check, index, numeric, date, integer } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { empresas } from './empresas';
import { pessoas } from './pessoas';

export const statusTitulo = ['ABERTO', 'PAGO', 'BAIXADO', 'ESTORNADO', 'CANCELADO'] as const;
export type StatusTitulo = (typeof statusTitulo)[number];

/**
 * Conta a Receber (título a receber). Origem: venda, boleto, serviços avulsos.
 * `origem_ref` referencia a venda/nota que originou o título (polimórfico).
 */
export const contasReceber = pgTable(
  'contas_receber',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    numero: text('numero').notNull(),
    devedorId: uuid('devedor_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'restrict' }).notNull(), // pessoa
    origem: text('origem').notNull().default('VENDA'), // VENDA | SERVICIO | OUTRO
    origemRef: uuid('origem_ref'), // venda_id ou nota_id
    titulo: text('titulo'), // descrição do título
    valor: numeric('valor', { precision: 16, scale: 4 }).notNull(),
    vencimento: date('vencimento').notNull(),
    status: text('status').notNull().$type<StatusTitulo>().default('ABERTO'),
    pagoEm: timestamp('pago_em'),
    pagoValor: numeric('pago_valor', { precision: 16, scale: 4 }).default('0'),
    formaPagamento: text('forma_pagamento'),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_receber_empresa_numero').on(t.empresaId, t.numero),
    index('ix_receber_devedor').on(t.devedorId),
    index('ix_receber_status').on(t.status),
    index('ix_receber_vencimento').on(t.vencimento),
  ],
);

/** Conta a Pagar (título a pagar). Origem: compra, despesa. */
export const contasPagar = pgTable(
  'contas_pagar',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    numero: text('numero').notNull(),
    credorId: uuid('credor_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'restrict' }).notNull(), // pessoa (fornecedor)
    origem: text('origem').notNull().default('COMPRA'), // COMPRA | DESPESA | OUTRO
    origemRef: uuid('origem_ref'),
    titulo: text('titulo'),
    valor: numeric('valor', { precision: 16, scale: 4 }).notNull(),
    vencimento: date('vencimento').notNull(),
    status: text('status').notNull().$type<StatusTitulo>().default('ABERTO'),
    pagoEm: timestamp('pago_em'),
    pagoValor: numeric('pago_valor', { precision: 16, scale: 4 }).default('0'),
    formaPagamento: text('forma_pagamento'),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_pagar_empresa_numero').on(t.empresaId, t.numero),
    index('ix_pagar_credor').on(t.credorId),
    index('ix_pagar_status').on(t.status),
    index('ix_pagar_vencimento').on(t.vencimento),
  ],
);

/** Conta Corrente (do sistema legado — módulo Contas Correntes). */
export const contasCorrentes = pgTable(
  'contas_correntes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    banco: text('banco').notNull(),
    agencia: text('agencia'),
    conta: text('conta'),
    dvConta: text('dv_conta'),
    titular: text('titular'),
    saldoAbertura: numeric('saldo_abertura', { precision: 16, scale: 4 }).default('0'),
    ativa: boolean('ativa').notNull().default(true),
    criadaEm: timestamp('criada_em').notNull().defaultNow(),
  },
  (t) => [index('ix_cc_empresa').on(t.empresaId)],
);

/** Lançamento em conta corrente (débito/crédito) — conciliação manual. */
export const contaCorrenteLancamentos = pgTable(
  'conta_corrente_lancamentos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id').references((): AnyPgColumn => contasCorrentes.id, { onDelete: 'cascade' }).notNull(),
    tipo: text('tipo').notNull(), // DEBITO | CREDITO | TRANSFERENCIA
    valor: numeric('valor', { precision: 16, scale: 4 }).notNull(),
    data: date('data').notNull(),
    descricao: text('descricao').notNull(),
    documentoOrigem: text('documento_origem'), // conta_receber_id / conta_pagar_id
    origem: text('origem').notNull().default('MANUAL'), // MANUAL | BOLETO | TRANSF | OUTRO
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [
    index('ix_ccl_conta').on(t.contaId),
    index('ix_ccl_data').on(t.data),
  ],
);

/** Cheques (módulo Cheques do sistema legado) — cheque emitido ou recebido. */
export const cheques = pgTable(
  'cheques',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    numero: text('numero').notNull(),
    tipo: text('tipo').notNull(), // RECEBIDO | EMITIDO
    banco: text('banco').notNull(),
    agencia: text('agencia'),
    conta: text('conta'),
    favorecido: text('favorecido'),
    valor: numeric('valor', { precision: 16, scale: 4 }).notNull(),
    emissao: date('emissao').notNull(),
    vencimento: date('vencimento'),
    status: text('status').notNull().default('EM_ABERTO'), // EM_ABERTO | COMPENSADO | DEVOLVIDO | CANCELADO
    tituloId: uuid('titulo_id'), // vinculo com conta_receber/pagar
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_cheques_empresa_numero').on(t.empresaId, t.numero),
    index('ix_cheques_status').on(t.status),
  ],
);
