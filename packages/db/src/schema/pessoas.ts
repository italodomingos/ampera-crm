import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, varchar, timestamp, boolean, uniqueIndex, check, index, date } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { empresas } from './empresas';

export const tipoPessoa = ['CLIENTE', 'FORNECEDOR', 'AMBOS'] as const;
export type TipoPessoa = (typeof tipoPessoa)[number];

/**
 * Pessoa (cliente/fornecedor). `tipo` cobre os dois papéis do sistema legado
 * (Pesquisa de Clientes/Fornecedores é a mesma entidade lá).
 */
export const pessoas = pgTable(
  'pessoas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    tipo: text('tipo').notNull().$type<TipoPessoa>().default('AMBOS'),
    razaoSocial: text('razao_social').notNull(),
    nomeFantasia: text('nome_fantasia'),
    documento: text('documento').notNull(), // CNPJ 14 díg ou CPF 11
    tipoDocumento: text('tipo_documento').notNull().default('CNPJ'),
    ie: text('ie'), // inscrição estadual
    regimeTributario: text('regime_tributario'), // SIMPLES_NACIONAL | REGIME_NORMAL | MEI
    cnae: text('cnae'),
    // classificação comercial (do Cadastro de Cliente / Tipo de Acompanhamento)
    classificacao: text('classificacao'),
    grupoCliente: text('grupo_cliente'),
    status: text('status').notNull().default('ATIVO'),
    obs: text('obs'),
    criadaEm: timestamp('criada_em').notNull().defaultNow(),
    atualizadaEm: timestamp('atualizada_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_pessoas_empresa_documento').on(t.empresaId, t.documento),
    index('ix_pessoas_empresa').on(t.empresaId),
    index('ix_pessoas_tipo').on(t.tipo),
    check('ck_pessoas_doc_digits', sql`(${t.documento} ~ '^[0-9]{11}$' OR ${t.documento} ~ '^[0-9]{14}$')`),
  ],
);

/** Endereços de uma pessoa (cobertura: fiscal, entrega, cobrança). */
export const enderecos = pgTable(
  'enderecos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pessoaId: uuid('pessoa_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'cascade' }).notNull(),
    tipo: text('tipo').notNull().default('ENTREGA'), // FISCAL | ENTREGA | COBRANCA
    cep: text('cep'),
    logradouro: text('logradouro').notNull(),
    numero: text('numero'),
    complemento: text('complemento'),
    bairro: text('bairro'),
    cidade: text('cidade').notNull(),
    uf: varchar('uf', { length: 2 }).notNull(),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [index('ix_enderecos_pessoa').on(t.pessoaId), index('ix_enderecos_tipo').on(t.tipo)],
);

/** Contatos (tel/e-mail/pessoa) de uma pessoa. */
export const contatos = pgTable(
  'contatos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pessoaId: uuid('pessoa_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'cascade' }).notNull(),
    nome: text('nome'),
    telefone: text('telefone'),
    email: text('email'),
    cargo: text('cargo'),
    principal: boolean('principal').notNull().default(false),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [index('ix_contatos_pessoa').on(t.pessoaId)],
);

/** Bancos/contas para cobrança (do módulo financeiro do sistema legado). */
export const contasBancariasPessoa = pgTable(
  'contas_bancarias_pessoa',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pessoaId: uuid('pessoa_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'cascade' }).notNull(),
    banco: text('banco').notNull(),
    agencia: text('agencia'),
    conta: text('conta'),
    dvConta: text('dv_conta'),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [index('ix_cbp_pessoa').on(t.pessoaId)],
);
