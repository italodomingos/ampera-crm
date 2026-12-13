import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { cliente, criarEmpresa, criarUsuario, encerrar, iniciar, login, cnpj } from './helpers.js';

let app: FastifyInstance;
let empA: Awaited<ReturnType<typeof criarEmpresa>>;
let empB: Awaited<ReturnType<typeof criarEmpresa>>;

beforeAll(async () => {
  app = await iniciar();
  empA = await criarEmpresa(11111111, 'Empresa A');
  empB = await criarEmpresa(22222222, 'Empresa B');
  await criarUsuario(empA.id, 'a@teste.com');
  await criarUsuario(empB.id, 'b@teste.com');
  await criarUsuario(empA.id, 'inativo@teste.com', { ativo: false });
});
afterAll(() => encerrar(app));

describe('autenticação', () => {
  it('rejeita senha errada, usuário inexistente e usuário inativo com o mesmo 401', async () => {
    expect((await login(app, 'a@teste.com', 'errada-errada')).status).toBe(401);
    expect((await login(app, 'ninguem@teste.com')).status).toBe(401);
    expect((await login(app, 'inativo@teste.com')).status).toBe(401);
  });

  it('exige token e rejeita token inválido', async () => {
    expect((await app.inject({ method: 'GET', url: '/pessoas' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/pessoas', headers: { authorization: 'Bearer lixo' } })).statusCode).toBe(401);
  });

  it('logout revoga a sessão: o mesmo token passa a dar 401', async () => {
    const { token } = await login(app, 'a@teste.com');
    const c = cliente(app, token);
    expect((await c.get('/pessoas')).statusCode).toBe(200);
    expect((await c.post('/auth/logout')).statusCode).toBe(200);
    expect((await c.get('/pessoas')).statusCode).toBe(401);
  });

  it('/health é público', async () => {
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
  });
});

describe('isolamento entre empresas', () => {
  it('X-Empresa-Id de empresa sem acesso dá 403', async () => {
    const { token } = await login(app, 'a@teste.com');
    expect((await cliente(app, token, empB.id).get('/pessoas')).statusCode).toBe(403);
  });

  it('usuário da empresa B não vê nem altera dados da empresa A', async () => {
    const a = cliente(app, (await login(app, 'a@teste.com')).token);
    const b = cliente(app, (await login(app, 'b@teste.com')).token);

    const p = (await a.post('/pessoas', { razaoSocial: 'Cliente da A', documento: cnpj(33333333) })).json() as any;
    const prod = (await a.post('/produtos', { codigo: 'X1', descricao: 'Bateria da A' })).json() as any;
    const loc = (await a.post('/locais-estoque', { codigo: 'L1', nome: 'Loja A' })).json() as any;

    expect(((await b.get('/pessoas')).json() as any).total).toBe(0);
    expect((await b.get(`/pessoas/${p.id}`)).statusCode).toBe(404);
    expect((await b.patch(`/pessoas/${p.id}`, { razaoSocial: 'Hackeado' })).statusCode).toBe(404);
    expect((await b.del(`/pessoas/${p.id}`)).statusCode).toBe(404);
    expect((await b.get(`/produtos/${prod.id}`)).statusCode).toBe(404);
    expect(((await b.get('/produtos')).json() as any).total).toBe(0);
    expect(((await b.get('/locais-estoque')).json() as any)).toHaveLength(0);

    // B não pode movimentar estoque usando produto/local da A
    const bLoc = (await b.post('/locais-estoque', { codigo: 'L1', nome: 'Loja B' })).json() as any;
    const mov = await b.post('/estoque/movimentacoes', { tipo: 'ENTRADA', produtoId: prod.id, localId: bLoc.id, quantidade: 5 });
    expect(mov.statusCode).toBe(422);
    const mov2 = await a.post('/estoque/movimentacoes', { tipo: 'ENTRADA', produtoId: prod.id, localId: loc.id, quantidade: 5 });
    expect(mov2.statusCode).toBe(201);

    // dado da A segue intacto
    expect(((await a.get(`/pessoas/${p.id}`)).json() as any).razaoSocial).toBe('Cliente da A');
  });

  it('/empresas lista só as empresas do usuário', async () => {
    const a = cliente(app, (await login(app, 'a@teste.com')).token);
    const lista = (await a.get('/empresas')).json() as any[];
    expect(lista.map((e) => e.id)).toEqual([empA.id]);
    expect((await a.get(`/empresas/${empB.id}`)).statusCode).toBe(404);
  });
});
