import { pgTable, uuid, text, timestamp, boolean, uniqueIndex, check, index, date, integer } from 'drizzle-orm/pg-core';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { empresas } from './empresas';

export const usuarioStatus = ['ATIVO', 'INATIVO', 'BLOQUEADO'] as const;
export type UsuarioStatus = (typeof usuarioStatus)[number];

/**
 * Usuário do sistema (login). `empresa_id` define a empresa padrão do usuário;
 * o acesso a mais de uma empresa é via `usuario_empresas`.
 */
export const usuarios = pgTable(
  'usuarios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'restrict' }).notNull(),
    nome: text('nome').notNull(),
    email: text('email').notNull(),
    senhaHash: text('senha_hash').notNull(), // argon2id
    ativo: boolean('ativo').notNull().default(true),
    status: text('status').notNull().$type<UsuarioStatus>().default('ATIVO'),
    ultimoLoginEm: timestamp('ultimo_login_em'),
    mfaObrigatorio: boolean('mfa_obrigatorio').notNull().default(false),
    criadaEm: timestamp('criada_em').notNull().defaultNow(),
    atualizadaEm: timestamp('atualizada_em').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('uk_usuarios_email').on(t.email),
    index('ix_usuarios_empresa').on(t.empresaId),
  ],
);

/** Sessão ativa (token de acesso), para revogação. */
export const sessoes = pgTable(
  'sessoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'cascade' }).notNull(),
    tokenHash: text('token_hash').notNull(), // sha256 do token
    userAgent: text('user_agent'),
    ipOrigem: text('ip_origem'),
    expiraEm: timestamp('expira_em').notNull(),
    revogadaEm: timestamp('revogada_em'),
    criadaEm: timestamp('criada_em').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('uk_sessoes_token').on(t.tokenHash), index('ix_sessoes_usuario').on(t.usuarioId)],
);

/** Permissões por usuário/grupo (grupos são o próximo passo; usuário direto agora). */
export const permissoesUsuario = pgTable(
  'permissoes_usuario',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'cascade' }).notNull(),
    // Escopo: 'sistema' | 'modulo:<nome>' | 'acao:<modulo>.<acao>'
    escopo: text('escopo').notNull(),
    concedidaEm: timestamp('concedida_em').notNull().defaultNow(),
    concedidaPor: uuid('concedida_por').references((): AnyPgColumn => usuarios.id, { onDelete: 'set null' }),
  },
  (t) => [
    uniqueIndex('uk_permissoes_usuario_escopo').on(t.usuarioId, t.escopo),
    index('ix_permissoes_usuario').on(t.usuarioId),
  ],
);

/** Vínculo usuário ↔ empresas que pode acessar (multiempresa). */
export const usuarioEmpresas = pgTable(
  'usuario_empresas',
  {
    usuarioId: uuid('usuario_id').references((): AnyPgColumn => usuarios.id, { onDelete: 'cascade' }).notNull(),
    empresaId: uuid('empresa_id').references((): AnyPgColumn => empresas.id, { onDelete: 'cascade' }).notNull(),
    papel: text('papel').notNull().default('OPERADOR'), // ADMIN | CONTABILIDADE | OPERADOR | CONSULTA
    criadaEm: timestamp('criada_em').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('uk_usuario_empresas').on(t.usuarioId, t.empresaId)],
);
