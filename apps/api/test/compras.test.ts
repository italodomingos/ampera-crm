import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { cliente, cnpj, criarEmpresa, criarUsuario, encerrar, iniciar, login } from './helpers.js';

let app: FastifyInstance;
let c: ReturnType<typeof cliente>;
let fornecedorId: string, clienteSo: string, loja: string, p1: string, p2: string, semCusto: string;

const json = (r: { json(): unknown }) => r.json() as any;
const saldo = async (produtoId: string) => {
  const r = json(await c.get(`/estoque/saldos?produtoId=${produtoId}&localId=${loja}`)).data[0];
  return r ? { q: Number(r.quantidade), custo: Number(r.custoMedio) } : { q: 0, custo: 0 };
};
const novaCompra = (itens: object[], extra: object = {}) => c.post('/compras', { fornecedorId, localRecebimentoId: loja, itens, ...extra });
const rascunho = async (itens: object[], extra: object = {}) => {
  const r = await novaCompra(itens, extra);
  expect(r.statusCode).toBe(201);
  return json(r);
};
const receber = (id: string, body: object) => c.post(`/compras/${id}/receber`, body);

beforeAll(async () => {
  app = await iniciar();
  const e = await criarEmpresa(73000001);
  await criarUsuario(e.id, 'cmp@teste.com');
  c = cliente(app, (await login(app, 'cmp@teste.com')).token);
  fornecedorId = json(await c.post('/pessoas', { razaoSocial: 'Fornecedor Baterias SA', documento: cnpj(73000002), tipo: 'FORNECEDOR' })).id;
  clienteSo = json(await c.post('/pessoas', { razaoSocial: 'Só Cliente', documento: cnpj(73000003), tipo: 'CLIENTE' })).id;
  loja = json(await c.post('/locais-estoque', { codigo: 'DEP', nome: 'Depósito' })).id;
  p1 = json(await c.post('/produtos', { codigo: 'BAT60', descricao: 'Bateria 60Ah', precoCusto: 300 })).id;
  p2 = json(await c.post('/produtos', { codigo: 'BAT45', descricao: 'Bateria 45Ah', precoCusto: 200 })).id;
  semCusto = json(await c.post('/produtos', { codigo: 'SC', descricao: 'Sem custo' })).id;
});
afterAll(() => encerrar(app));

// cada teste parte de estoque zerado dos dois produtos
beforeEach(async () => {
  for (const p of [p1, p2]) {
    const { q } = await saldo(p);
    if (q > 0) await c.post('/estoque/movimentacoes', { tipo: 'AJUSTE', produtoId: p, localId: loja, quantidade: -q, motivo: 'reset de teste' });
  }
});

describe('rascunho de compra', () => {
  it('usa o custo do cadastro, soma exato e não mexe no estoque', async () => {
    const v = await rascunho([{ produtoId: p1, quantidade: 10 }, { produtoId: p2, quantidade: 5, custoUnitario: 190.5 }]);
    expect(v.status).toBe('ABERTA');
    expect(v.itens.map((i: any) => i.custoUnitario)).toEqual(['300.0000', '190.5000']);
    expect(v.totalValor).toBe('3952.5000'); // 3000 + 952,50
    expect(v.itens.every((i: any) => i.quantidadeRecebida === '0.0000' && i.pendente === i.quantidade)).toBe(true);
    expect((await saldo(p1)).q).toBe(0);
  });

  it('valida fornecedor (precisa poder fornecer), custo e total', async () => {
    expect(json(await novaCompra([{ produtoId: p1, quantidade: 1 }], { fornecedorId: clienteSo })).error).toBe('fornecedor_invalido');
    expect(json(await novaCompra([{ produtoId: semCusto, quantidade: 1 }])).error).toBe('custo_indefinido');
    expect(json(await novaCompra([{ produtoId: p1, quantidade: 1, custoUnitario: 0 }])).error).toBe('total_zerado');
    expect((await novaCompra([])).statusCode).toBe(422);
  });

  it('numera em sequência sem repetir sob concorrência; edita só enquanto aberta', async () => {
    const rs = await Promise.all(Array.from({ length: 6 }, () => novaCompra([{ produtoId: p1, quantidade: 1 }])));
    const nums = rs.map((r) => Number(json(r).numero)).sort((a, b) => a - b);
    expect(new Set(nums).size).toBe(6);
    expect(nums[5]! - nums[0]!).toBe(5);

    const v = await rascunho([{ produtoId: p1, quantidade: 1 }]);
    const ed = await c.put(`/compras/${v.id}`, { fornecedorId, localRecebimentoId: loja, itens: [{ produtoId: p2, quantidade: 4 }] });
    expect(json(ed).totalValor).toBe('800.0000');
    await receber(v.id, { pagamentos: [{ forma: 'PIX', valor: 800 }] });
    expect(json(await c.put(`/compras/${v.id}`, { fornecedorId, localRecebimentoId: loja, itens: [{ produtoId: p1, quantidade: 1 }] })).error).toBe('compra_nao_editavel');
  });
});

describe('receber mercadoria', () => {
  it('dá entrada no estoque com custo médio ponderado, gera títulos só a prazo e fecha a compra', async () => {
    // estoque anterior: 10 un a R$ 100 (custo médio 100)
    await c.post('/estoque/movimentacoes', { tipo: 'ENTRADA', produtoId: p1, localId: loja, quantidade: 10, custoUnitario: 100 });
    const v = await rascunho([{ produtoId: p1, quantidade: 10 }, { produtoId: p2, quantidade: 5 }]); // 3000 + 1000 = 4000
    const r = await receber(v.id, {
      dataEntrada: '2030-01-05',
      pagamentos: [{ forma: 'PIX', valor: 1000 }, { forma: 'BOLETO', valor: 1500, vencimento: '2030-02-05' }, { forma: 'A_VENCER', valor: 1500, vencimento: '2030-03-05' }],
    });
    expect(r.statusCode).toBe(200);
    const f = json(r);
    expect(f.status).toBe('RECEBIDA');
    expect(f.itens.every((i: any) => i.pendente === '0.0000')).toBe(true);
    expect(f.entradas).toHaveLength(1);
    expect(f.entradas[0]).toMatchObject({ status: 'ATIVA', totalValor: '4000.0000', dataEntrada: '2030-01-05' });
    expect(f.entradas[0].pagamentos.map((p: any) => p.forma)).toEqual(['PIX', 'BOLETO', 'A_VENCER']);
    expect(f.entradas[0].titulos.map((t: any) => [t.vencimento, t.valor, t.credorId === fornecedorId])).toEqual([['2030-02-05', '1500.0000', true], ['2030-03-05', '1500.0000', true]]);
    const s1 = await saldo(p1);
    expect(s1.q).toBe(20);
    expect(s1.custo).toBeCloseTo(200, 4); // (10×100 + 10×300) / 20
    expect((await saldo(p2)).q).toBe(5);
    const pagar = json(await c.get('/contas-pagar')).data;
    expect(pagar.filter((t: any) => t.origemRef === f.entradas[0].id)).toHaveLength(2);
  });

  it('recebimento parcial: pendente diminui, status PARCIAL, depois completa; não deixa receber a mais', async () => {
    const v = await rascunho([{ produtoId: p1, quantidade: 10 }]); // 3000
    const item = v.itens[0].id;
    const a = json(await receber(v.id, { itens: [{ compraItemId: item, quantidade: 4 }], pagamentos: [{ forma: 'PIX', valor: 1200 }] }));
    expect(a.status).toBe('PARCIAL');
    expect(a.itens[0]).toMatchObject({ quantidadeRecebida: '4.0000', pendente: '6.0000' });
    expect((await saldo(p1)).q).toBe(4);

    const mais = await receber(v.id, { itens: [{ compraItemId: item, quantidade: 6.5 }], pagamentos: [{ forma: 'PIX', valor: 1950 }] });
    expect(mais.statusCode).toBe(422);
    expect(json(mais).error).toBe('quantidade_maior_que_pendente');
    expect((await saldo(p1)).q).toBe(4);

    const b = json(await receber(v.id, { pagamentos: [{ forma: 'A_VENCER', valor: 1800, vencimento: '2030-06-01' }] })); // sem itens = o que falta
    expect(b.status).toBe('RECEBIDA');
    expect(b.entradas).toHaveLength(2);
    expect((await saldo(p1)).q).toBe(10);
    expect(json(await receber(v.id, { pagamentos: [{ forma: 'PIX', valor: 1 }] })).error).toBe('compra_nao_recebivel');
  });

  it('recusa pagamentos que não fecham com o valor recebido, sem alterar nada', async () => {
    const v = await rascunho([{ produtoId: p1, quantidade: 2 }]); // 600
    const r = await receber(v.id, { pagamentos: [{ forma: 'PIX', valor: 599.99 }] });
    expect(json(r).error).toBe('pagamento_diferente_do_total');
    expect(json(await c.get(`/compras/${v.id}`))).toMatchObject({ status: 'ABERTA', entradas: [] });
    expect((await saldo(p1)).q).toBe(0);
    expect((await receber(v.id, { pagamentos: [{ forma: 'BOLETO', valor: 600 }] })).statusCode).toBe(422); // a prazo sem vencimento
  });

  it('dois recebimentos simultâneos do mesmo saldo: só um vale, o estoque entra uma vez', async () => {
    const v = await rascunho([{ produtoId: p1, quantidade: 5 }]); // 1500
    const pag = { pagamentos: [{ forma: 'A_VENCER', valor: 1500, vencimento: '2030-04-01' }] };
    const rs = await Promise.all([receber(v.id, pag), receber(v.id, pag)]);
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect((await saldo(p1)).q).toBe(5);
    expect(json(await c.get(`/compras/${v.id}`)).entradas).toHaveLength(1);
  });
});

describe('estornar recebimento e cancelar', () => {
  it('estorno tira a mercadoria do estoque, cancela os títulos e reabre a compra', async () => {
    const v = await rascunho([{ produtoId: p1, quantidade: 4 }]); // 1200
    const f = json(await receber(v.id, { pagamentos: [{ forma: 'A_VENCER', valor: 1200, vencimento: '2030-04-01' }] }));
    expect((await saldo(p1)).q).toBe(4);
    const e = await c.post(`/compras/${v.id}/entradas/${f.entradas[0].id}/estornar`);
    expect(e.statusCode).toBe(200);
    const g = json(e);
    expect(g.status).toBe('ABERTA');
    expect(g.entradas[0].status).toBe('ESTORNADA');
    expect(g.entradas[0].titulos.map((t: any) => t.status)).toEqual(['CANCELADO']);
    expect(g.itens[0]).toMatchObject({ quantidadeRecebida: '0.0000', pendente: '4.0000' });
    expect((await saldo(p1)).q).toBe(0);
    expect(json(await c.post(`/compras/${v.id}/entradas/${f.entradas[0].id}/estornar`)).error).toBe('entrada_ja_estornada');
    // pode receber de novo
    expect(json(await receber(v.id, { pagamentos: [{ forma: 'PIX', valor: 1200 }] })).status).toBe('RECEBIDA');
  });

  it('bloqueia o estorno se já houve pagamento, ou se a mercadoria já foi vendida', async () => {
    const v = await rascunho([{ produtoId: p1, quantidade: 4 }]);
    const f = json(await receber(v.id, { pagamentos: [{ forma: 'A_VENCER', valor: 1200, vencimento: '2030-04-01' }] }));
    const ent = f.entradas[0];
    await c.post(`/contas-pagar/${ent.titulos[0].id}/baixar`, { formaPagamento: 'PIX' });
    expect(json(await c.post(`/compras/${v.id}/entradas/${ent.id}/estornar`)).error).toBe('titulo_pago');
    expect((await saldo(p1)).q).toBe(4);
    await c.post(`/contas-pagar/${ent.titulos[0].id}/estornar`);

    // vende 3 das 4: estornar a entrada (que removeria 4) deixaria o saldo negativo
    await c.post('/estoque/movimentacoes', { tipo: 'SAIDA', produtoId: p1, localId: loja, quantidade: 3 });
    const r = await c.post(`/compras/${v.id}/entradas/${ent.id}/estornar`);
    expect(r.statusCode).toBe(409);
    expect(json(r).error).toBe('estoque_insuficiente');
    expect(json(await c.get(`/compras/${v.id}`)).entradas[0].status).toBe('ATIVA');
    expect((await saldo(p1)).q).toBe(1);
  });

  it('cancela compra em aberto; recusa quando há recebimento ativo', async () => {
    const a = await rascunho([{ produtoId: p1, quantidade: 1 }]);
    expect(json(await c.post(`/compras/${a.id}/cancelar`)).status).toBe('CANCELADA');
    expect(json(await c.post(`/compras/${a.id}/cancelar`)).error).toBe('compra_ja_cancelada');
    expect(json(await receber(a.id, { pagamentos: [{ forma: 'PIX', valor: 300 }] })).error).toBe('compra_nao_recebivel');

    const b = await rascunho([{ produtoId: p1, quantidade: 2 }]);
    await receber(b.id, { itens: [{ compraItemId: b.itens[0].id, quantidade: 1 }], pagamentos: [{ forma: 'PIX', valor: 300 }] });
    expect(json(await c.post(`/compras/${b.id}/cancelar`)).error).toBe('compra_com_entradas');
  });
});

describe('consulta e isolamento', () => {
  it('lista com filtros e paginação', async () => {
    const v = await rascunho([{ produtoId: p1, quantidade: 1 }]);
    expect(json(await c.get(`/compras?busca=${v.numero}`)).data.some((x: any) => x.id === v.id)).toBe(true);
    expect(json(await c.get('/compras?busca=fornecedor%20baterias')).total).toBeGreaterThan(0);
    expect(json(await c.get('/compras?status=CANCELADA')).data.every((x: any) => x.status === 'CANCELADA')).toBe(true);
    expect(json(await c.get('/compras?pageSize=2')).data).toHaveLength(2);
  });

  it('outra empresa não vê, recebe nem cancela, nem usa o fornecedor desta', async () => {
    const eB = await criarEmpresa(73000009, 'B');
    await criarUsuario(eB.id, 'b-cmp@teste.com');
    const b = cliente(app, (await login(app, 'b-cmp@teste.com')).token);
    const v = await rascunho([{ produtoId: p1, quantidade: 1 }]);
    expect((await b.get(`/compras/${v.id}`)).statusCode).toBe(404);
    expect((await b.post(`/compras/${v.id}/receber`, { pagamentos: [{ forma: 'PIX', valor: 300 }] })).statusCode).toBe(404);
    expect((await b.post(`/compras/${v.id}/cancelar`)).statusCode).toBe(404);
    const bLoc = json(await b.post('/locais-estoque', { codigo: 'LB', nome: 'Local B' })).id;
    const r = await b.post('/compras', { fornecedorId, localRecebimentoId: bLoc, itens: [{ produtoId: p1, quantidade: 1 }] });
    expect(json(r).error).toBe('fornecedor_invalido');
    expect(json(await b.get('/compras')).total).toBe(0);
  });
});
