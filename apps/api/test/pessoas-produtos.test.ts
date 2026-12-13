import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { cliente, cnpj, cpf, criarEmpresa, criarUsuario, encerrar, iniciar, login } from './helpers.js';

let app: FastifyInstance;
let c: ReturnType<typeof cliente>;

beforeAll(async () => {
  app = await iniciar();
  const e = await criarEmpresa(44444444);
  await criarUsuario(e.id, 'u@teste.com');
  c = cliente(app, (await login(app, 'u@teste.com')).token);
});
afterAll(() => encerrar(app));

describe('pessoas', () => {
  it('cria com CNPJ e CPF (aceita máscara) e deduz o tipo de documento', async () => {
    const a = await c.post('/pessoas', { razaoSocial: 'Auto Peças Ltda', documento: '12.345.678/0001-95' });
    // 12.345.678/0001-95 é um CNPJ válido
    expect(a.statusCode).toBe(201);
    expect((a.json() as any).documento).toBe('12345678000195');
    expect((a.json() as any).tipoDocumento).toBe('CNPJ');

    const b = await c.post('/pessoas', { razaoSocial: 'João da Silva', documento: cpf(123456789), tipo: 'CLIENTE' });
    expect(b.statusCode).toBe(201);
    expect((b.json() as any).tipoDocumento).toBe('CPF');
  });

  it('rejeita documento inválido (dígito verificador) com 422', async () => {
    expect((await c.post('/pessoas', { razaoSocial: 'Fulano', documento: '12345678000196' })).statusCode).toBe(422);
    expect((await c.post('/pessoas', { razaoSocial: 'Fulano', documento: '11111111111' })).statusCode).toBe(422);
    expect((await c.post('/pessoas', { razaoSocial: 'Fulano', documento: '123' })).statusCode).toBe(422);
  });

  it('documento duplicado na mesma empresa dá 409', async () => {
    const doc = cnpj(55555555);
    expect((await c.post('/pessoas', { razaoSocial: 'Primeira', documento: doc })).statusCode).toBe(201);
    expect((await c.post('/pessoas', { razaoSocial: 'Segunda', documento: doc })).statusCode).toBe(409);
  });

  it('busca por nome/documento, filtra por tipo e pagina', async () => {
    await c.post('/pessoas', { razaoSocial: 'Baterias Moura Distribuidora', documento: cnpj(66666666), tipo: 'FORNECEDOR' });
    const porNome = (await c.get('/pessoas?busca=moura')).json() as any;
    expect(porNome.total).toBe(1);
    const porTipo = (await c.get('/pessoas?tipo=FORNECEDOR')).json() as any;
    expect(porTipo.data.every((p: any) => p.tipo === 'FORNECEDOR')).toBe(true);
    const pag = (await c.get('/pessoas?pageSize=1&page=2')).json() as any;
    expect(pag.data).toHaveLength(1);
    expect(pag.total).toBeGreaterThan(2);
  });

  it('busca ignora acento e maiúsculas, e % / _ não viram curingas', async () => {
    await c.post('/pessoas', { razaoSocial: 'Distribuidora Ágil de Baterias', documento: cnpj(66660001) });
    for (const termo of ['agil', 'ÁGIL', '%C3%A1gil', 'distribuidora%20agil']) {
      expect((await c.get(`/pessoas?busca=${termo}`).then((r) => r.json() as any)).total, termo).toBe(1);
    }
    expect(((await c.get('/pessoas?busca=%25').then((r) => r.json())) as any).total).toBe(0); // "%" literal não casa tudo
    expect(((await c.get('/pessoas?busca=_').then((r) => r.json())) as any).total).toBe(0);
    await c.post('/produtos', { codigo: 'ACE1', descricao: 'Bateria Automotiva Ação' });
    expect(((await c.get('/produtos?busca=acao').then((r) => r.json())) as any).total).toBe(1);
  });

  it('DELETE inativa em vez de apagar', async () => {
    const p = (await c.post('/pessoas', { razaoSocial: 'Para Inativar', documento: cnpj(77777777) })).json() as any;
    expect(((await c.del(`/pessoas/${p.id}`)).json() as any).status).toBe('INATIVO');
    expect(((await c.get(`/pessoas/${p.id}`)).json() as any).status).toBe('INATIVO');
  });

  it('endereços e contatos; só um contato principal por pessoa', async () => {
    const p = (await c.post('/pessoas', { razaoSocial: 'Com Contatos', documento: cnpj(88888888) })).json() as any;
    expect((await c.post(`/pessoas/${p.id}/enderecos`, { logradouro: 'Rua 1', cidade: 'Goiânia', uf: 'GO', cep: '74000000' })).statusCode).toBe(201);
    expect((await c.post(`/pessoas/${p.id}/enderecos`, { logradouro: 'Rua 1', cidade: 'Goiânia', uf: 'go' })).statusCode).toBe(422);
    expect((await c.post(`/pessoas/${p.id}/contatos`, { nome: 'Ana', telefone: '62999990000', principal: true })).statusCode).toBe(201);
    expect((await c.post(`/pessoas/${p.id}/contatos`, { nome: 'Beto', email: 'beto@x.com', principal: true })).statusCode).toBe(201);
    expect((await c.post(`/pessoas/${p.id}/contatos`, { nome: 'Sem meio' })).statusCode).toBe(422);
    const det = (await c.get(`/pessoas/${p.id}`)).json() as any;
    expect(det.enderecos).toHaveLength(1);
    expect(det.contatos.filter((x: any) => x.principal)).toHaveLength(1);
    expect(det.contatos.find((x: any) => x.principal).nome).toBe('Beto');
  });
});

describe('produtos e tabelas de preço', () => {
  it('cria produto, valida NCM/CFOP e código único', async () => {
    const ok = await c.post('/produtos', { codigo: 'BAT60', descricao: 'Bateria 60Ah', tipo: 'BATERIA', ncm: '85071000', cfopPadrao: '5102', precoVendaPadrao: 450.9, ampereHora: 60, garantiaMeses: 18 });
    expect(ok.statusCode).toBe(201);
    expect((ok.json() as any).precoVendaPadrao).toBe('450.9000');
    expect((await c.post('/produtos', { codigo: 'BAT60', descricao: 'Duplicada' })).statusCode).toBe(409);
    expect((await c.post('/produtos', { codigo: 'X', descricao: 'NCM ruim', ncm: '123' })).statusCode).toBe(422);
    expect((await c.post('/produtos', { codigo: 'Y', descricao: 'Preço ruim', precoCusto: 'abc' })).statusCode).toBe(422);
  });

  it('busca por código/descrição e inativa no DELETE', async () => {
    expect(((await c.get('/produtos?busca=bat60')).json() as any).total).toBe(1);
    const p = ((await c.get('/produtos?busca=bat60')).json() as any).data[0];
    expect(((await c.del(`/produtos/${p.id}`)).json() as any).ativo).toBe(false);
    expect(((await c.get('/produtos?ativo=true&busca=bat60')).json() as any).total).toBe(0);
  });

  it('tabela de preço: upsert de item, listagem e remoção', async () => {
    const prod = (await c.post('/produtos', { codigo: 'TP1', descricao: 'Produto da tabela' })).json() as any;
    const tab = (await c.post('/tabelas-preco', { nome: 'Atacado' })).json() as any;
    expect((await c.put(`/tabelas-preco/${tab.id}/itens/${prod.id}`, { preco: 100 })).statusCode).toBe(200);
    expect((await c.put(`/tabelas-preco/${tab.id}/itens/${prod.id}`, { preco: '95.5' })).statusCode).toBe(200);
    const itens = (await c.get(`/tabelas-preco/${tab.id}/itens`)).json() as any[];
    expect(itens).toHaveLength(1);
    expect(itens[0].preco).toBe('95.5000');
    expect((await c.put(`/tabelas-preco/${tab.id}/itens/${prod.id}`, { preco: 0 })).statusCode).toBe(422);
    expect((await c.del(`/tabelas-preco/${tab.id}/itens/${prod.id}`)).statusCode).toBe(204);
    expect((await c.del(`/tabelas-preco/${tab.id}/itens/${prod.id}`)).statusCode).toBe(404);
  });
});
