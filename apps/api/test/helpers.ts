import argon2 from 'argon2';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { db, empresas, usuarios, usuarioEmpresas, closeDb } from '@ampera/db';
import { buildApp } from '../src/app.js';

export const SENHA = 'senha-de-teste-123';

function dv(base: string, pesos: number[]) {
  const s = [...base].reduce((a, c, i) => a + Number(c) * pesos[i]!, 0);
  const r = s % 11;
  return r < 2 ? 0 : 11 - r;
}
/** CNPJ válido a partir de um número de 8 dígitos (filial 0001). */
export function cnpj(n: number) {
  const b = String(n).padStart(8, '0') + '0001';
  const d1 = dv(b, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = dv(b + d1, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return `${b}${d1}${d2}`;
}
/** CPF válido a partir de um número de 9 dígitos. */
export function cpf(n: number) {
  const b = String(n).padStart(9, '0');
  const calc = (s: string) => {
    const r = ([...s].reduce((a, c, i) => a + Number(c) * (s.length + 1 - i), 0) * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = calc(b);
  return `${b}${d1}${calc(b + d1)}`;
}

export async function truncateAll() {
  const name = (await db().execute(sql`select current_database() as n`))[0]!.n as string;
  if (!name.endsWith('_test')) throw new Error(`truncate recusado fora do banco de teste: ${name}`);
  const t = await db().execute(sql`select tablename from pg_tables where schemaname = 'public'`);
  const list = t.map((r) => `"${r.tablename}"`).join(', ');
  await db().execute(sql.raw(`truncate table ${list} restart identity cascade`));
}

export async function criarEmpresa(n: number, nome = `Empresa ${n}`) {
  const [e] = await db().insert(empresas).values({ razaoSocial: nome, cnpj: cnpj(n), uf: 'GO' }).returning();
  return e!;
}

export async function criarUsuario(empresaId: string, email: string, extras: { ativo?: boolean; empresasExtras?: string[] } = {}) {
  const [u] = await db()
    .insert(usuarios)
    .values({ empresaId, nome: email, email, senhaHash: await argon2.hash(SENHA), ativo: extras.ativo ?? true })
    .returning();
  for (const e of [empresaId, ...(extras.empresasExtras ?? [])]) await db().insert(usuarioEmpresas).values({ usuarioId: u!.id, empresaId: e });
  return u!;
}

export async function login(app: FastifyInstance, email: string, senha = SENHA) {
  const r = await app.inject({ method: 'POST', url: '/auth/login', payload: { email, senha } });
  return { status: r.statusCode, token: (r.json() as any).token as string, body: r.json() as any };
}

/** Cliente HTTP de teste com token (e empresa opcional). */
export function cliente(app: FastifyInstance, token: string, empresaId?: string) {
  const headers = { authorization: `Bearer ${token}`, ...(empresaId ? { 'x-empresa-id': empresaId } : {}) };
  const call = (method: any, url: string, payload?: unknown) => app.inject({ method, url, headers, payload: payload as any });
  return {
    get: (u: string) => call('GET', u),
    post: (u: string, p?: unknown) => call('POST', u, p),
    patch: (u: string, p?: unknown) => call('PATCH', u, p),
    put: (u: string, p?: unknown) => call('PUT', u, p),
    del: (u: string) => call('DELETE', u),
  };
}

export async function iniciar() {
  await truncateAll();
  return buildApp();
}
export async function encerrar(app: FastifyInstance) {
  await app.close();
  await closeDb();
}
