import { sql } from 'drizzle-orm';
import type { Tx } from '../services/estoque.js';

type Tabela = 'vendas' | 'contas_receber' | 'contas_pagar' | 'pedidos' | 'compras' | 'entradas' | 'ordens_servico';

/**
 * Próximo número sequencial por empresa (texto com zeros à esquerda). O advisory lock de transação serializa
 * quem pede número da mesma tabela/empresa, então dois pedidos simultâneos nunca recebem o mesmo número.
 * Precisa rodar na MESMA transação que insere o registro (o lock cai no commit/rollback).
 */
export async function proximoNumero(tx: Tx, empresaId: string, tabela: Tabela): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${tabela}:${empresaId}`}, 0))`);
  const r = await tx.execute(
    sql`select coalesce(max(numero::bigint), 0) + 1 as n from ${sql.raw(tabela)} where empresa_id = ${empresaId} and numero ~ '^[0-9]{1,15}$'`,
  );
  return String(r[0]!.n).padStart(6, '0');
}

/** Data de hoje no fuso do negócio (o banco roda em UTC; sem isso "vencido" vira o dia errado depois das 21h). */
export const hojeBR = sql`(now() at time zone 'America/Sao_Paulo')::date`;

/**
 * Código de garantia GAR-AAAA-000001, sequencial por empresa e ano. Mesmo esquema do número: lock de transação + max.
 */
export async function proximoCodigoGarantia(tx: Tx, empresaId: string, ano: string): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`garantias:${empresaId}:${ano}`}, 0))`);
  const r = await tx.execute(
    sql`select coalesce(max(substring(codigo from '[0-9]+$')::int), 0) + 1 as n from garantias where empresa_id = ${empresaId} and codigo like ${`GAR-${ano}-%`}`,
  );
  return `GAR-${ano}-${String(r[0]!.n).padStart(6, '0')}`;
}
