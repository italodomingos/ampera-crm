import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, eq, or } from 'drizzle-orm';
import { db, pessoas, enderecos, contatos, tipoPessoa } from '@ampera/db';
import { contem, count, documentoSchema, empresaDe, pageQuery, paged, paginate, uuidParam } from '../lib/http.js';
import { tipoDocumento } from '../lib/documento.js';

const base = z.object({
  tipo: z.enum(tipoPessoa).default('AMBOS'),
  razaoSocial: z.string().min(2),
  nomeFantasia: z.string().optional(),
  documento: documentoSchema,
  ie: z.string().optional(),
  regimeTributario: z.enum(['SIMPLES_NACIONAL', 'REGIME_NORMAL', 'MEI']).optional(),
  cnae: z.string().optional(),
  classificacao: z.string().optional(),
  grupoCliente: z.string().optional(),
  obs: z.string().optional(),
});
const updatePessoa = base.partial().extend({ status: z.enum(['ATIVO', 'INATIVO']).optional() });

const listQuery = pageQuery.extend({
  busca: z.string().trim().min(1).optional(),
  tipo: z.enum(tipoPessoa).optional(),
  status: z.enum(['ATIVO', 'INATIVO']).optional(),
});

const enderecoBody = z.object({
  tipo: z.enum(['FISCAL', 'ENTREGA', 'COBRANCA']).default('ENTREGA'),
  cep: z.string().regex(/^\d{8}$/, 'CEP deve ter 8 dígitos').optional(),
  logradouro: z.string().min(2),
  numero: z.string().optional(),
  complemento: z.string().optional(),
  bairro: z.string().optional(),
  cidade: z.string().min(2),
  uf: z.string().regex(/^[A-Z]{2}$/),
});

const contatoBody = z
  .object({
    nome: z.string().optional(),
    telefone: z.string().optional(),
    email: z.string().email().optional(),
    cargo: z.string().optional(),
    principal: z.boolean().default(false),
  })
  .refine((c) => c.telefone || c.email, 'informe telefone ou e-mail');

export async function registerPessoaRoutes(app: FastifyInstance) {
  const d = () => db();

  /** Garante que a pessoa pertence à empresa ativa (FK sozinha não isola tenants). */
  async function pessoaDaEmpresa(id: string, empresaId: string) {
    const [p] = await d().select().from(pessoas).where(and(eq(pessoas.id, id), eq(pessoas.empresaId, empresaId))).limit(1);
    if (!p) throw app.httpErrors.notFound('pessoa não encontrada');
    return p;
  }

  app.get('/pessoas', async (req) => {
    const q = listQuery.parse(req.query);
    const where = and(
      eq(pessoas.empresaId, empresaDe(req)),
      q.tipo ? eq(pessoas.tipo, q.tipo) : undefined,
      q.status ? eq(pessoas.status, q.status) : undefined,
      q.busca
        ? or(
            contem(pessoas.razaoSocial, q.busca),
            contem(pessoas.nomeFantasia, q.busca),
            contem(pessoas.documento, q.busca.replace(/\D/g, '') || q.busca),
          )
        : undefined,
    );
    const [rows, [tot]] = await Promise.all([
      d().select().from(pessoas).where(where).orderBy(asc(pessoas.razaoSocial)).limit(paginate(q).limit).offset(paginate(q).offset),
      d().select({ n: count() }).from(pessoas).where(where),
    ]);
    return paged(rows, tot!.n, q);
  });

  app.post('/pessoas', async (req, reply) => {
    const body = base.parse(req.body);
    const [row] = await d()
      .insert(pessoas)
      .values({ ...body, empresaId: empresaDe(req), tipoDocumento: tipoDocumento(body.documento)! })
      .returning();
    return reply.code(201).send(row);
  });

  app.get('/pessoas/:id', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const pessoa = await pessoaDaEmpresa(id, empresaDe(req));
    const [ends, conts] = await Promise.all([
      d().select().from(enderecos).where(eq(enderecos.pessoaId, id)),
      d().select().from(contatos).where(eq(contatos.pessoaId, id)),
    ]);
    return { ...pessoa, enderecos: ends, contatos: conts };
  });

  app.patch('/pessoas/:id', async (req) => {
    const { id } = uuidParam.parse(req.params);
    const body = updatePessoa.parse(req.body);
    await pessoaDaEmpresa(id, empresaDe(req));
    const set = { ...body, ...(body.documento ? { tipoDocumento: tipoDocumento(body.documento)! } : {}), atualizadaEm: new Date() };
    const [row] = await d().update(pessoas).set(set).where(eq(pessoas.id, id)).returning();
    return row;
  });

  // Não apaga: pessoas têm histórico (vendas, notas). Inativa.
  app.delete('/pessoas/:id', async (req) => {
    const { id } = uuidParam.parse(req.params);
    await pessoaDaEmpresa(id, empresaDe(req));
    const [row] = await d().update(pessoas).set({ status: 'INATIVO', atualizadaEm: new Date() }).where(eq(pessoas.id, id)).returning();
    return row;
  });

  // ---- endereços ----
  app.post('/pessoas/:id/enderecos', async (req, reply) => {
    const { id } = uuidParam.parse(req.params);
    await pessoaDaEmpresa(id, empresaDe(req));
    const [row] = await d().insert(enderecos).values({ ...enderecoBody.parse(req.body), pessoaId: id }).returning();
    return reply.code(201).send(row);
  });

  app.delete('/pessoas/:id/enderecos/:subId', async (req, reply) => {
    const { id, subId } = z.object({ id: z.string().uuid(), subId: z.string().uuid() }).parse(req.params);
    await pessoaDaEmpresa(id, empresaDe(req));
    const r = await d().delete(enderecos).where(and(eq(enderecos.id, subId), eq(enderecos.pessoaId, id))).returning({ id: enderecos.id });
    return r.length ? reply.code(204).send() : reply.code(404).send({ error: 'not_found' });
  });

  // ---- contatos ----
  app.post('/pessoas/:id/contatos', async (req, reply) => {
    const { id } = uuidParam.parse(req.params);
    await pessoaDaEmpresa(id, empresaDe(req));
    const body = contatoBody.parse(req.body);
    const row = await d().transaction(async (tx) => {
      // só um contato principal por pessoa
      if (body.principal) await tx.update(contatos).set({ principal: false }).where(eq(contatos.pessoaId, id));
      const [c] = await tx.insert(contatos).values({ ...body, pessoaId: id }).returning();
      return c!;
    });
    return reply.code(201).send(row);
  });

  app.delete('/pessoas/:id/contatos/:subId', async (req, reply) => {
    const { id, subId } = z.object({ id: z.string().uuid(), subId: z.string().uuid() }).parse(req.params);
    await pessoaDaEmpresa(id, empresaDe(req));
    const r = await d().delete(contatos).where(and(eq(contatos.id, subId), eq(contatos.pessoaId, id))).returning({ id: contatos.id });
    return r.length ? reply.code(204).send() : reply.code(404).send({ error: 'not_found' });
  });
}
