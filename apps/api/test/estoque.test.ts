import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { cliente, criarEmpresa, criarUsuario, encerrar, iniciar, login } from './helpers.js';

let app: FastifyInstance;
let c: ReturnType<typeof cliente>;
let loja: string, deposito: string;

const novoProduto = async (codigo: string) => ((await c.post('/produtos', { codigo, descricao: `Produto ${codigo}` })).json() as any).id as string;
const mov = (body: object) => c.post('/estoque/movimentacoes', body);
const saldo = async (produtoId: string, localId: string) => {
  const r = ((await c.get(`/estoque/saldos?produtoId=${produtoId}&localId=${localId}`)).json() as any).data[0];
  return r ? { q: Number(r.quantidade), custo: Number(r.custoMedio) } : { q: 0, custo: 0 };
};

beforeAll(async () => {
  app = await iniciar();
  const e = await criarEmpresa(99999999);
  await criarUsuario(e.id, 'est@teste.com');
  c = cliente(app, (await login(app, 'est@teste.com')).token);
  loja = ((await c.post('/locais-estoque', { codigo: 'LOJA', nome: 'Loja' })).json() as any).id;
  deposito = ((await c.post('/locais-estoque', { codigo: 'DEP', nome: 'Depósito' })).json() as any).id;
});
afterAll(() => encerrar(app));

describe('movimentações de estoque', () => {
  it('entrada e saída atualizam o saldo; saída vira quantidade negativa no histórico', async () => {
    const p = await novoProduto('E1');
    expect((await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: 10, custoUnitario: 100 })).statusCode).toBe(201);
    expect((await mov({ tipo: 'SAIDA', produtoId: p, localId: loja, quantidade: 3 })).statusCode).toBe(201);
    expect((await saldo(p, loja)).q).toBe(7);
    const hist = ((await c.get(`/estoque/movimentacoes?produtoId=${p}`)).json() as any).data;
    expect(hist.map((m: any) => Number(m.quantidade)).sort()).toEqual([-3, 10]);
  });

  it('não deixa saldo negativo (409) e não registra movimentação da tentativa', async () => {
    const p = await novoProduto('E2');
    await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: 2 });
    const r = await mov({ tipo: 'SAIDA', produtoId: p, localId: loja, quantidade: 3 });
    expect(r.statusCode).toBe(409);
    expect((r.json() as any).error).toBe('estoque_insuficiente');
    expect((await saldo(p, loja)).q).toBe(2);
    expect(((await c.get(`/estoque/movimentacoes?produtoId=${p}`)).json() as any).total).toBe(1);
  });

  it('saída de produto que nunca teve entrada também dá 409 (e não cria saldo negativo)', async () => {
    const p = await novoProduto('E3');
    expect((await mov({ tipo: 'SAIDA', produtoId: p, localId: loja, quantidade: 1 })).statusCode).toBe(409);
    expect((await saldo(p, loja)).q).toBe(0);
  });

  it('custo médio ponderado nas entradas', async () => {
    const p = await novoProduto('E4');
    await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: 10, custoUnitario: 100 });
    await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: 10, custoUnitario: 200 });
    const s = await saldo(p, loja);
    expect(s.q).toBe(20);
    expect(s.custo).toBeCloseTo(150, 4);
  });

  it('transferência move entre locais, leva o custo e gera dois registros', async () => {
    const p = await novoProduto('E5');
    await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: 10, custoUnitario: 80 });
    expect((await mov({ tipo: 'TRANSFERENCIA', produtoId: p, localId: loja, localDestinoId: deposito, quantidade: 4 })).statusCode).toBe(201);
    expect((await saldo(p, loja)).q).toBe(6);
    const dep = await saldo(p, deposito);
    expect(dep.q).toBe(4);
    expect(dep.custo).toBeCloseTo(80, 4);
    expect((await mov({ tipo: 'TRANSFERENCIA', produtoId: p, localId: loja, localDestinoId: loja, quantidade: 1 })).statusCode).toBe(422);
    expect((await mov({ tipo: 'TRANSFERENCIA', produtoId: p, localId: deposito, localDestinoId: loja, quantidade: 99 })).statusCode).toBe(409);
    // falha na transferência não deixa meia operação
    expect((await saldo(p, deposito)).q).toBe(4);
    expect((await saldo(p, loja)).q).toBe(6);
  });

  it('ajuste exige motivo e aceita sinal', async () => {
    const p = await novoProduto('E6');
    await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: 5 });
    expect((await mov({ tipo: 'AJUSTE', produtoId: p, localId: loja, quantidade: -2 })).statusCode).toBe(422);
    expect((await mov({ tipo: 'AJUSTE', produtoId: p, localId: loja, quantidade: -2, motivo: 'quebra' })).statusCode).toBe(201);
    expect((await saldo(p, loja)).q).toBe(3);
    expect((await mov({ tipo: 'AJUSTE', produtoId: p, localId: loja, quantidade: 4, motivo: 'inventário' })).statusCode).toBe(201);
    expect((await saldo(p, loja)).q).toBe(7);
  });

  it('valida entrada: quantidade zero/negativa em tipo não-ajuste dá 422', async () => {
    const p = await novoProduto('E7');
    expect((await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: 0 })).statusCode).toBe(422);
    expect((await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: -1 })).statusCode).toBe(422);
    expect((await mov({ tipo: 'SAIDA', produtoId: p, localId: loja, quantidade: -1 })).statusCode).toBe(422);
  });

  it('concorrência: 12 saídas simultâneas de 1 unidade com saldo 5 → exatamente 5 passam', async () => {
    const p = await novoProduto('E8');
    await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: 5, custoUnitario: 10 });
    const rs = await Promise.all(Array.from({ length: 12 }, () => mov({ tipo: 'SAIDA', produtoId: p, localId: loja, quantidade: 1 })));
    expect(rs.filter((r) => r.statusCode === 201)).toHaveLength(5);
    expect(rs.filter((r) => r.statusCode === 409)).toHaveLength(7);
    expect((await saldo(p, loja)).q).toBe(0);
    expect(((await c.get(`/estoque/movimentacoes?produtoId=${p}`)).json() as any).total).toBe(6); // 1 entrada + 5 saídas
  });

  it('quantidades fracionárias (KG) sem erro de ponto flutuante', async () => {
    const p = await novoProduto('E9');
    await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: '0.1' });
    await mov({ tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: '0.2' });
    const r = ((await c.get(`/estoque/saldos?produtoId=${p}`)).json() as any).data[0];
    expect(r.quantidade).toBe('0.3000');
  });
});
