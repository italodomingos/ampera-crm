import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { cliente, cnpj, criarEmpresa, criarUsuario, encerrar, iniciar, login } from './helpers.js';

let app: FastifyInstance;
let c: ReturnType<typeof cliente>;
let devedorId: string;
const json = (r: { json(): unknown }) => r.json() as any;

// "hoje" no fuso do negócio (Brasil não tem horário de verão desde 2019)
const hoje = (offsetDias = 0) => new Date(Date.now() - 3 * 3600_000 + offsetDias * 86_400_000).toISOString().slice(0, 10);
const novo = async (valor: number | string, vencimento: string, titulo = 'Título de teste') => {
  const r = await c.post('/contas-receber', { devedorId, titulo, valor, vencimento });
  expect(r.statusCode).toBe(201);
  return json(r);
};

beforeAll(async () => {
  app = await iniciar();
  const e = await criarEmpresa(71000001);
  await criarUsuario(e.id, 'cr@teste.com');
  c = cliente(app, (await login(app, 'cr@teste.com')).token);
  devedorId = json(await c.post('/pessoas', { razaoSocial: 'Devedor Ltda', documento: cnpj(71000002) })).id;
});
afterAll(() => encerrar(app));

describe('contas a receber', () => {
  it('cria título avulso com número sequencial', async () => {
    const a = await novo(100, hoje(10));
    const b = await novo(50, hoje(10));
    expect(a.status).toBe('ABERTO');
    expect(a.origem).toBe('OUTRO');
    expect(Number(b.numero)).toBe(Number(a.numero) + 1);
  });

  it('baixa parcial mantém aberto; baixa do saldo quita; não deixa pagar a mais nem baixar quitado', async () => {
    const t = await novo('100.00', hoje(5));
    const p1 = json(await c.post(`/contas-receber/${t.id}/baixar`, { valor: 40, formaPagamento: 'PIX' }));
    expect(p1.status).toBe('ABERTO');
    expect(p1.pagoValor).toBe('40.0000');
    expect((await c.post(`/contas-receber/${t.id}/baixar`, { valor: 60.01, formaPagamento: 'PIX' })).statusCode).toBe(422);
    const p2 = json(await c.post(`/contas-receber/${t.id}/baixar`, { formaPagamento: 'DINHEIRO' })); // sem valor = o que falta
    expect(p2.status).toBe('PAGO');
    expect(p2.pagoValor).toBe('100.0000');
    expect(p2.pagoEm).toBeTruthy();
    expect(json(await c.post(`/contas-receber/${t.id}/baixar`, { formaPagamento: 'PIX' })).error).toBe('titulo_nao_aberto');
  });

  it('estorna recebimento e cancela só título sem recebimentos', async () => {
    const t = await novo(80, hoje(5));
    expect(json(await c.post(`/contas-receber/${t.id}/estornar`)).error).toBe('sem_recebimento');
    await c.post(`/contas-receber/${t.id}/baixar`, { valor: 30, formaPagamento: 'PIX' });
    expect(json(await c.post(`/contas-receber/${t.id}/cancelar`)).error).toBe('titulo_nao_cancelavel');
    const e = json(await c.post(`/contas-receber/${t.id}/estornar`));
    expect([e.status, e.pagoValor, e.pagoEm]).toEqual(['ABERTO', '0.0000', null]);
    expect(json(await c.post(`/contas-receber/${t.id}/cancelar`)).status).toBe('CANCELADO');
    expect(json(await c.post(`/contas-receber/${t.id}/estornar`)).error).toBe('titulo_cancelado');
  });

  it('baixas simultâneas não passam do saldo (lock do título)', async () => {
    const t = await novo(100, hoje(5));
    const rs = await Promise.all(Array.from({ length: 5 }, () => c.post(`/contas-receber/${t.id}/baixar`, { valor: 30, formaPagamento: 'PIX' })));
    expect(rs.filter((r) => r.statusCode === 200)).toHaveLength(3);
    expect(rs.filter((r) => r.statusCode === 422)).toHaveLength(2);
    const lista = json(await c.get('/contas-receber?busca=' + t.numero)).data[0];
    expect(lista.pagoValor).toBe('90.0000');
    expect(lista.status).toBe('ABERTO');
  });

  it('resumo e filtro de vencidos usam o dia do Brasil', async () => {
    // zera o cenário: cancela o que existe
    const todos = json(await c.get('/contas-receber?status=ABERTO&pageSize=200')).data;
    for (const x of todos) if (Number(x.pagoValor) === 0) await c.post(`/contas-receber/${x.id}/cancelar`);
    const base = json(await c.get('/contas-receber/resumo'));

    await novo(100, hoje(-1), 'ontem');
    await novo(200, hoje(0), 'hoje');
    await novo(300, hoje(3), 'em 3 dias');
    await novo(400, hoje(30), 'em 30 dias');
    const r = json(await c.get('/contas-receber/resumo'));
    const delta = (k: string) => Number(r[k]) - Number(base[k]);
    expect(delta('emAberto')).toBe(1000);
    expect(delta('vencido')).toBe(100);          // só "ontem": vencimento hoje ainda não está vencido
    expect(delta('vence7dias')).toBe(500);       // hoje + em 3 dias
    expect(r.qtdVencidos - base.qtdVencidos).toBe(1);

    const venc = json(await c.get('/contas-receber?vencidas=true&busca=ontem')).data;
    expect(venc).toHaveLength(1);
    expect(venc[0].vencido).toBe(true);
    expect(json(await c.get('/contas-receber?busca=hoje')).data[0].vencido).toBe(false);
    const faixa = json(await c.get(`/contas-receber?vencimentoDe=${hoje(2)}&vencimentoAte=${hoje(4)}&busca=dias`)).data;
    expect(faixa.map((x: any) => x.titulo)).toEqual(['em 3 dias']);
  });

  it('valida entrada e isola por empresa', async () => {
    expect((await c.post('/contas-receber', { devedorId, titulo: 'x', valor: 0, vencimento: hoje(1) })).statusCode).toBe(422);
    expect((await c.post('/contas-receber', { devedorId, titulo: 'xx', valor: 10, vencimento: '2030-02-31x' })).statusCode).toBe(422);
    const t = await novo(10, hoje(1));
    const eB = await criarEmpresa(71000009, 'B');
    await criarUsuario(eB.id, 'b-cr@teste.com');
    const b = cliente(app, (await login(app, 'b-cr@teste.com')).token);
    expect(json(await b.get('/contas-receber')).total).toBe(0);
    expect((await b.post(`/contas-receber/${t.id}/baixar`, { formaPagamento: 'PIX' })).statusCode).toBe(404);
    expect(json(await b.post('/contas-receber', { devedorId, titulo: 'invasão', valor: 10, vencimento: hoje(1) })).error).toBe('cliente_invalido');
  });
});
