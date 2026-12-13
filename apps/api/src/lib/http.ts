import { z } from 'zod';
import type { FastifyRequest } from 'fastify';
import { count, sql, type SQLWrapper } from 'drizzle-orm';
import { tipoDocumento, soDigitos } from './documento.js';

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export const paginate = (q: z.infer<typeof pageQuery>) => ({ limit: q.pageSize, offset: (q.page - 1) * q.pageSize });

export const paged = <T>(data: T[], total: number, q: z.infer<typeof pageQuery>) => ({
  data,
  page: q.page,
  pageSize: q.pageSize,
  total,
});

export { count };

/** Decimal numérico aceito como número ou string; vai ao Postgres como string (sem float). */
export const dec = z
  .union([z.number().finite(), z.string().regex(/^-?\d+(\.\d{1,4})?$/, 'decimal inválido')])
  .transform((v) => String(v));

export const decPositivo = dec.refine((v) => Number(v) > 0, 'deve ser maior que zero');

export const uuidParam = z.object({ id: z.string().uuid() });

/** CPF/CNPJ com máscara ou sem; valida dígitos verificadores e devolve só dígitos. */
export const documentoSchema = z
  .string()
  .transform(soDigitos)
  .refine((d) => tipoDocumento(d) !== null, 'CPF/CNPJ inválido');

/** Empresa ativa da requisição (definida pelo hook de auth, já validada contra o token). */
export function empresaDe(req: FastifyRequest): string {
  if (!req.empresaId) throw Object.assign(new Error('empresa não definida'), { statusCode: 400 });
  return req.empresaId;
}

/**
 * Busca por texto ignorando acento e caixa: "agil" encontra "Distribuidora Ágil".
 * Escapa % e _ para não virarem curingas. Requer a extensão `unaccent` (migração 0002).
 */
export const contem = (coluna: SQLWrapper, termo: string) =>
  sql`unaccent(coalesce(${coluna}, '')) ilike unaccent(${`%${termo.replace(/[\\%_]/g, '\\$&')}%`})`;
