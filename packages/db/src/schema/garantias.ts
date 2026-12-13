import { pgTable, uuid, text, timestamp, boolean, uniqueIndex, check, index, date, integer } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { produtos } from './catalogo';
import { vendas } from './comercial';
import { empresas } from './empresas';
import { pessoas } from './pessoas';
import { usuarios } from './usuarios';

export const statusGarantia = ['ATIVA', 'EM_ANALISE', 'APROVADA', 'NEGADA', 'EM_CONCERTO', 'DEVOLVIDA', 'ENCERRADA'] as const;
export type StatusGarantia = (typeof statusGarantia)[number];

export const statusAssistencia = ['ABERTA', 'EM_ATENDIMENTO', 'AGUARDANDO_PECA', 'CONCLUIDA', 'CANCELADA'] as const;
export type StatusAssistencia = (typeof statusAssistencia)[number];

/**
 * Garantia de bateria (Assistência Técnica do sistema legado).
 * Cria-se a partir de uma venda; guarda o produto original, o defeito,
 * o parecer técnico e o desfecho (troca, concerto, rejeição).
 */
export const garantias = pgTable(
  'garantias',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    codigo: text('codigo').notNull(), // código de garantia (ex: GAR-2026-000123)
    vendaId: uuid('venda_id').references((): AnyPgColumn => vendas.id, { onDelete: 'restrict' }).notNull(),
    produtoId: uuid('produto_id').references((): AnyPgColumn => produtos.id, { onDelete: 'restrict' }).notNull(),
    clienteId: uuid('cliente_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'restrict' }).notNull(),
    dataVenda: date('data_venda').notNull(),
    validadeAte: date('validade_ate').notNull(), // dataVenda + garantiaMeses
    defeito: text('defeito').notNull(),
    laudoTecnico: text('laudo_tecnico'),
    status: text('status').notNull().$type<StatusGarantia>().default('ATIVA'),
    dataAbertura: date('data_abertura').notNull().defaultNow(),
    dataEncerramento: date('data_encerramento'),
    produtoTrocadoId: uuid('produto_trocado_id').references((): AnyPgColumn => produtos.id, { onDelete: 'set null' }), // se houve troca
    obs: text('obs'),
    criadoPorId: uuid('criado_por_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_garantias_empresa_codigo').on(t.empresaId, t.codigo),
    index('ix_garantias_venda').on(t.vendaId),
    index('ix_garantias_cliente').on(t.clienteId),
    index('ix_garantias_status').on(t.status),
    index('ix_garantias_validade').on(t.validadeAte),
  ],
);

/** Ordem de serviço (Assistência Técnica — concerto fora de garantia, serviço). */
export const ordensServico = pgTable(
  'ordens_servico',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    numero: text('numero').notNull(),
    clienteId: uuid('cliente_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'restrict' }).notNull(),
    garantiaId: uuid('garantia_id').references((): AnyPgColumn => garantias.id, { onDelete: 'set null' }),
    produtoId: uuid('produto_id').references((): AnyPgColumn => produtos.id, { onDelete: 'set null' }),
    descricao: text('descricao').notNull(),
    status: text('status').notNull().$type<StatusAssistencia>().default('ABERTA'),
    prioridade: text('prioridade').notNull().default('NORMAL'), // BAIXA | NORMAL | ALTA | URGENTE
    tecnico: text('tecnico'),
    dataAbertura: date('data_abertura').notNull().defaultNow(),
    dataConclusao: date('data_conclusao'),
    custo: text('custo'),
    obs: text('obs'),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_ordens_empresa_numero').on(t.empresaId, t.numero),
    index('ix_ordens_cliente').on(t.clienteId),
    index('ix_ordens_status').on(t.status),
  ],
);

/** Linha do tempo da garantia: quem fez o quê e quando (auditoria de aprovações, trocas e concertos). */
export const garantiaEventos = pgTable(
  'garantia_eventos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    garantiaId: uuid('garantia_id').references((): AnyPgColumn => garantias.id, { onDelete: 'cascade' }).notNull(),
    tipo: text('tipo').notNull(), // ABERTURA | ANALISE | APROVACAO | NEGACAO | TROCA | CONCERTO | CONCLUSAO_CONCERTO | DEVOLUCAO
    statusDe: text('status_de'),
    statusPara: text('status_para').notNull(),
    texto: text('texto'),
    usuarioId: uuid('usuario_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [index('ix_garantia_eventos_garantia').on(t.garantiaId)],
);
