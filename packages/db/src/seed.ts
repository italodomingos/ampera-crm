import './env';
import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { eq } from 'drizzle-orm';
import { db, closeDb } from './client';
import { empresas, usuarios, usuarioEmpresas } from './schema/index';

// Seed idempotente: cria a primeira empresa e o usuário administrador (se ainda não existirem).
const cnpj = (process.env.SEED_EMPRESA_CNPJ ?? '00000000000191').replace(/\D/g, '');
const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@ampera.local';
const senhaInformada = process.env.SEED_ADMIN_PASSWORD;

const d = db();

let [empresa] = await d.select().from(empresas).where(eq(empresas.cnpj, cnpj)).limit(1);
if (!empresa) {
  [empresa] = await d
    .insert(empresas)
    .values({
      razaoSocial: process.env.SEED_EMPRESA_NOME ?? 'Ampera (empresa inicial)',
      cnpj,
      uf: process.env.SEED_EMPRESA_UF ?? 'GO',
    })
    .returning();
  console.log(`empresa criada: ${empresa!.id}`);
} else {
  console.log(`empresa já existe: ${empresa.id}`);
}

const [existente] = await d.select().from(usuarios).where(eq(usuarios.email, email)).limit(1);
if (existente) {
  console.log(`usuário já existe: ${email} (senha não alterada)`);
} else {
  const senha = senhaInformada ?? randomBytes(9).toString('base64url');
  const [u] = await d
    .insert(usuarios)
    .values({ empresaId: empresa!.id, nome: 'Administrador', email, senhaHash: await argon2.hash(senha) })
    .returning();
  await d.insert(usuarioEmpresas).values({ usuarioId: u!.id, empresaId: empresa!.id });
  console.log(`usuário criado: ${email}`);
  if (!senhaInformada) console.log(`senha gerada (aparece só agora): ${senha}`);
}
await closeDb();
