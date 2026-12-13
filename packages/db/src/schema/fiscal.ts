import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, varchar, timestamp, boolean, uniqueIndex, check, index, numeric, date, integer, jsonb } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { produtos } from './catalogo';
import { vendas } from './comercial';
import { compras } from './compras';
import { empresas } from './empresas';
import { pessoas } from './pessoas';
import { usuarios } from './usuarios';

export const tipoNota = ['NFE', 'NFCE', 'NFS', 'CTE', 'MDFE'] as const;
export type TipoNota = (typeof tipoNota)[number];

export const statusAutorizacao = ['ENVIADA', 'AUTORIZADA', 'REJEITADA', 'CANCELADA', 'INAPROPRIADA'] as const;
export type StatusAutorizacao = (typeof statusAutorizacao)[number];

/**
 * Documento fiscal (NF-e, NFC-e, NFS-e, CT-e, MDF-e).
 * `protocolo` + `xmlAssinado` guardam o retorno da SEFAZ.
 * `venda_id`/`compra_id` vinculam ao documento comercial de origem.
 */
export const notas = pgTable(
  'notas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    numero: text('numero').notNull(), // numeração SEFAZ (000001, 000002…)
    serie: text('serie').notNull().default('1'),
    tipo: text('tipo').notNull().$type<TipoNota>().default('NFE'),
    modelo: text('modelo').notNull(), // 55 | 65 | 66 | 57 | 58
    naturezaOperacao: text('natureza_operacao').notNull(),
    cfop: text('cfop').notNull(),
    // destinatário (pessoa) — cliente para NF-e de saída
    pessoaDestinatarioId: uuid('pessoa_destinatario_id').references((): AnyPgColumn => pessoas.id, { onDelete: 'set null' }),
    // vínculo comercial
    vendaId: uuid('venda_id').references((): AnyPgColumn => vendas.id, { onDelete: 'set null' }),
    compraId: uuid('compra_id').references((): AnyPgColumn => compras.id, { onDelete: 'set null' }),
    // totalizadores
    valorTotal: numeric('valor_total', { precision: 16, scale: 4 }).notNull().default('0'),
    valorIcms: numeric('valor_icms', { precision: 16, scale: 4 }).default('0'),
    valorIcmsSt: numeric('valor_icms_st', { precision: 16, scale: 4 }).default('0'),
    valorIss: numeric('valor_iss', { precision: 16, scale: 4 }).default('0'),
    valorPis: numeric('valor_pis', { precision: 16, scale: 4 }).default('0'),
    valorCofins: numeric('valor_cofins', { precision: 16, scale: 4 }).default('0'),
    valorFrete: numeric('valor_frete', { precision: 16, scale: 4 }).default('0'),
    // chave/autenticação
    chaveAcesso: text('chave_acesso'), // 44 dígitos
    protocolo: text('protocolo'),
    status: text('status').notNull().$type<StatusAutorizacao>().default('ENVIADA'),
    xmlAssinado: text('xml_assinado'), // XML assinado (base64 ou texto)
    xmlRetorno: text('xml_retorno'), // XML de resposta SEFAZ
    dataEmissoao: timestamp('data_emissao').notNull().defaultNow(),
    dataAutorizacao: timestamp('data_autorizacao'),
    dataCancelamento: timestamp('data_cancelamento'),
    motivoCancelamento: text('motivo_cancelamento'),
    // flags do negócio
    baseTroca: boolean('base_troca').notNull().default(false),
    consignacao: boolean('consignacao').notNull().default(false),
    // ambiente
    ambiente: text('ambiente').notNull().default('PRODUCAO'), // HOMOLOGACAO | PRODUCAO
    ufEmissao: varchar('uf_emissao', { length: 2 }).notNull(),
    ufDestino: varchar('uf_destino', { length: 2 }),
    criadoPorId: uuid('criado_por_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
    atualizadoEm: timestamp('atualizado_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_notas_empresa_tipo_numero_serie').on(t.empresaId, t.tipo, t.numero, t.serie),
    index('ix_notas_venda').on(t.vendaId),
    index('ix_notas_pessoa').on(t.pessoaDestinatarioId),
    index('ix_notas_status').on(t.status),
    index('ix_notas_emissao').on(t.dataEmissoao),
    check('ck_notas_chave_44', sql`(${t.chaveAcesso} IS NULL OR ${t.chaveAcesso} ~ '^[0-9]{44}$')`),
  ],
);

/** Itens da nota fiscal (espelho para emissão e relatórios). */
export const notaItens = pgTable(
  'nota_itens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    notaId: uuid('nota_id').references((): AnyPgColumn => notas.id, { onDelete: 'cascade' }).notNull(),
    produtoId: uuid('produto_id').references((): AnyPgColumn => produtos.id, { onDelete: 'set null' }),
    codigoItem: text('codigo_item').notNull(),
    descricao: text('descricao').notNull(),
    ncm: text('ncm'),
    cst: text('cst'),
    cfop: text('cfop'),
    quantidade: numeric('quantidade', { precision: 16, scale: 4 }).notNull(),
    unidade: text('unidade').notNull().default('UN'),
    valorUnitario: numeric('valor_unitario', { precision: 14, scale: 4 }).notNull(),
    valorTotal: numeric('valor_total', { precision: 16, scale: 4 }).notNull(),
    valorIcms: numeric('valor_icms', { precision: 16, scale: 4 }).default('0'),
    icmsAl: numeric('icms_al', { precision: 8, scale: 4 }),
    valorIpi: numeric('valor_ipi', { precision: 16, scale: 4 }).default('0'),
    valorPis: numeric('valor_pis', { precision: 16, scale: 4 }).default('0'),
    valorCofins: numeric('valor_cofins', { precision: 16, scale: 4 }).default('0'),
    linha: integer('linha').notNull().default(1),
  },
  (t) => [index('ix_nota_itens_nota').on(t.notaId)],
);

/**
 * Registro de transação com a SEFAZ (auditoria de cada envio/autorização).
 * Guarda o XML solicitado, o XML retornado, o protocolo e o timestamp.
 */
export const sefazAuditoria = pgTable(
  'sefaz_auditoria',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    notaId: uuid('nota_id').references((): AnyPgColumn => notas.id, { onDelete: 'set null' }),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    operacao: text('operacao').notNull(), // AUTH1 | CONSULTA | CANCELA | EVENTO
    ambiente: text('ambiente').notNull().default('HOMOLOGACAO'),
    uf: varchar('uf', { length: 2 }).notNull(),
    xmlSolicitacao: text('xml_solicitacao'),
    xmlResposta: text('xml_resposta'),
    protocolo: text('protocolo'),
    statusRetorno: text('status_retorno'), // ok | erro | timeout
    duracaoMs: integer('duracao_ms'),
    erro: text('erro'),
    criadoEm: timestamp('criado_em').notNull().defaultNow(),
  },
  (t) => [
    index('ix_sefaz_nota').on(t.notaId),
    index('ix_sefaz_empresa').on(t.empresaId),
    index('ix_sefaz_operacao').on(t.operacao),
  ],
);
