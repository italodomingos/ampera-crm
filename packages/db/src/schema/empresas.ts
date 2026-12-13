import { pgTable, uuid, text, varchar, timestamp, boolean, uniqueIndex, check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const empresaStatus = ['ATIVA', 'INATIVA', 'BLOQUEADA'] as const;
export type EmpresaStatus = (typeof empresaStatus)[number];

/**
 * Empresa (CNPJ). Toda tabela de negócio leva `empresa_id` — regra multiempresa.
 * CNPJ guardado como 14 dígitos (sem pontuação), validado por regex.
 */
export const empresas = pgTable(
  'empresas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    razaoSocial: text('razao_social').notNull(),
    nomeFantasia: text('nome_fantasia'),
    cnpj: text('cnpj').notNull(),
    ie: text('ie'), // inscrição estadual
    cnae: text('cnae'),
    regimeTributario: text('regime_tributario').notNull().default('SIMPLES_NACIONAL'),
    uf: varchar('uf', { length: 2 }).notNull(), // UF da sede (define a SEFAZ da NF-e)
    cnaeTributavel: boolean('cnae_tributavel').notNull().default(true),
    status: text('status').notNull().$type<EmpresaStatus>().default('ATIVA'),
    criadaEm: timestamp('criada_em').notNull().defaultNow(),
    atualizadaEm: timestamp('atualizada_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_empresas_cnpj').on(t.cnpj),
    check('ck_empresas_cnpj_digits', sql`${t.cnpj} ~ '^[0-9]{14}$'`),
    check('ck_empresas_uf', sql`${t.uf} ~ '^[A-Z]{2}$'`),
  ],
);
