import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { cliente, cnpj, criarEmpresa, criarUsuario, encerrar, iniciar, login } from './helpers.js';

let app: FastifyInstance;
let c: ReturnType<typeof cliente>;
let clienteId: string, loja: string, p1: string, p2: string, semPreco: string;

const json = (r: { json(): unknown }) => r.json() as any;
const estoque = async (produtoId: string) => Number(json(await c.get(`/estoque/saldos?produtoId=${produtoId}&localId=${loja}`)).data[0]?.quantidade ?? 0);
const novaVenda = (itens: object[], extra: object = {}) => c.post('/vendas', { clienteId, localEntregaId: loja, itens, ...extra });
const finalizar = (id: string, pagamentos: object[]) => c.post(`/vendas/${id}/finalizar`, { pagamentos });
const criarRascunho = async (itens: object[], extra: object = {}) => {
  const r = await novaVenda(itens, extra);
  expect(r.statusCode).toBe(201);
  return json(r);
};

beforeAll(async () => {
  app = await iniciar();
  const e = await criarEmpresa(70000001);
  await criarUsuario(e.id, 'v@teste.com');
  c = cliente(app, (await login(app, 'v@teste.com')).token);
  clienteId = json(await c.post('/pessoas', { razaoSocial: 'Cliente Teste', documento: cnpj(70000002), tipo: 'CLIENTE' })).id;
  loja = json(await c.post('/locais-estoque', { codigo: 'LOJA', nome: 'Loja' })).id;
  p1 = json(await c.post('/produtos', { codigo: 'BAT60', descricao: 'Bateria 60Ah', precoVendaPadrao: 450.9 })).id;
  p2 = json(await c.post('/produtos', { codigo: 'BAT45', descricao: 'Bateria 45Ah', precoVendaPadrao: 349.9 })).id;
  semPreco = json(await c.post('/produtos', { codigo: 'SEMP', descricao: 'Produto sem preço' })).id;
});
afterAll(() => encerrar(app));

beforeEach(async () => {
  // estoque conhecido a cada teste: leva p1 a 20 e p2 a 5
  for (const [p, alvo] of [[p1, 20], [p2, 5]] as const) {
    const diff = alvo - (await estoque(p));
    if (diff > 0) await c.post('/estoque/movimentacoes', { tipo: 'ENTRADA', produtoId: p, localId: loja, quantidade: diff, custoUnitario: 100 });
    if (diff < 0) await c.post('/estoque/movimentacoes', { tipo: 'AJUSTE', produtoId: p, localId: loja, quantidade: diff, motivo: 'reset de teste' });
  }
});

describe('rascunho de venda', () => {
  it('calcula totais exatos, com desconto, usando o preço padrão; não mexe no estoque', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 2 }, { produtoId: p2, quantidade: 1, desconto: 9.9 }]);
    expect(v.status).toBe('ABERTA');
    expect(v.totalBruto).toBe('1251.7000');
    expect(v.totalDesconto).toBe('9.9000');
    expect(v.totalLiquido).toBe('1241.8000');
    expect(v.itens.map((i: any) => i.subtotal)).toEqual(['901.8000', '339.9999'.replace('339.9999', '340.0000')]);
    expect(await estoque(p1)).toBe(20);
  });

  it('prioriza preço informado > tabela de preço > preço padrão; produto sem preço dá 422', async () => {
    const tab = json(await c.post('/tabelas-preco', { nome: 'Atacado' }));
    await c.put(`/tabelas-preco/${tab.id}/itens/${p1}`, { preco: 400 });
    const daTabela = await criarRascunho([{ produtoId: p1, quantidade: 1 }, { produtoId: p2, quantidade: 1 }], { tabelaPrecoId: tab.id });
    expect(daTabela.itens.map((i: any) => i.precoUnitario)).toEqual(['400.0000', '349.9000']); // p2 não está na tabela: padrão
    const manual = await criarRascunho([{ produtoId: p1, quantidade: 1, precoUnitario: 380 }], { tabelaPrecoId: tab.id });
    expect(manual.itens[0].precoUnitario).toBe('380.0000');

    const r = await novaVenda([{ produtoId: semPreco, quantidade: 1 }]);
    expect(r.statusCode).toBe(422);
    expect(json(r).error).toBe('preco_indefinido');
    expect(json(r).message).toContain('Produto sem preço');
  });

  it('arredonda o item para centavos (meio para cima) sem erro de float', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 3, precoUnitario: 33.335 }]);
    expect(v.itens[0].subtotal).toBe('100.0100'); // 100,005 -> 100,01
    const v2 = await criarRascunho([{ produtoId: p1, quantidade: 0.1, precoUnitario: 0.3 }, { produtoId: p2, quantidade: 3, precoUnitario: 0.1 }]);
    expect(v2.totalLiquido).toBe('0.3300'); // 0,03 + 0,30 — em float daria 0.33000000000000007
  });

  it('rejeita desconto maior que o item, total zerado, item inválido e venda sem itens', async () => {
    expect(json(await novaVenda([{ produtoId: p1, quantidade: 1, desconto: 500 }])).error).toBe('desconto_maior_que_item');
    expect(json(await novaVenda([{ produtoId: p1, quantidade: 1, precoUnitario: 0 }])).error).toBe('total_zerado');
    expect((await novaVenda([])).statusCode).toBe(422);
    expect((await novaVenda([{ produtoId: p1, quantidade: 0 }])).statusCode).toBe(422);
    expect((await novaVenda([{ produtoId: '00000000-0000-4000-8000-000000000000', quantidade: 1 }])).statusCode).toBe(422);
  });

  it('numera em sequência, sem repetir, mesmo com criações simultâneas', async () => {
    const rs = await Promise.all(Array.from({ length: 8 }, () => novaVenda([{ produtoId: p1, quantidade: 1 }])));
    expect(rs.every((r) => r.statusCode === 201)).toBe(true);
    const nums = rs.map((r) => Number(json(r).numero)).sort((a, b) => a - b);
    expect(new Set(nums).size).toBe(8);
    expect(nums[7]! - nums[0]!).toBe(7); // contíguos
  });

  it('edita rascunho (PUT) e bloqueia edição depois de concluída', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 1 }]);
    const ed = await c.put(`/vendas/${v.id}`, { clienteId, localEntregaId: loja, itens: [{ produtoId: p2, quantidade: 2 }] });
    expect(ed.statusCode).toBe(200);
    expect(json(ed).totalLiquido).toBe('699.8000');
    expect(json(ed).itens).toHaveLength(1);
    await finalizar(v.id, [{ forma: 'PIX', valor: 699.8 }]);
    expect(json(await c.put(`/vendas/${v.id}`, { clienteId, localEntregaId: loja, itens: [{ produtoId: p1, quantidade: 1 }] })).error).toBe('venda_nao_editavel');
  });
});

describe('finalizar venda', () => {
  it('baixa o estoque, registra pagamentos e gera títulos só das formas a prazo, numerados', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 2 }, { produtoId: p2, quantidade: 1 }]); // 1251.70
    const r = await finalizar(v.id, [
      { forma: 'PIX', valor: 500 },
      { forma: 'A_VENCER', valor: 400, vencimento: '2030-02-10' },
      { forma: 'BOLETO', valor: 351.7, vencimento: '2030-01-10' },
    ]);
    expect(r.statusCode).toBe(200);
    const f = json(r);
    expect(f.status).toBe('CONCLUIDA');
    expect(f.emitidoEm).toBeTruthy();
    expect(f.pagamentos.map((p: any) => p.forma)).toEqual(['PIX', 'BOLETO', 'A_VENCER']); // à vista primeiro, depois por vencimento
    expect(f.titulos.map((t: any) => [t.vencimento, t.valor, t.status])).toEqual([['2030-01-10', '351.7000', 'ABERTO'], ['2030-02-10', '400.0000', 'ABERTO']]);
    expect(f.titulos.every((t: any) => t.devedorId === clienteId && t.origemRef === v.id)).toBe(true);
    expect(f.titulos[0].titulo).toContain(`Venda ${v.numero}`);
    expect(new Set(f.titulos.map((t: any) => t.numero)).size).toBe(2);
    expect(await estoque(p1)).toBe(18);
    expect(await estoque(p2)).toBe(4);
    const movs = json(await c.get(`/estoque/movimentacoes?produtoId=${p1}`)).data;
    expect(movs.some((m: any) => m.documentoOrigem === `venda:${v.numero}` && Number(m.quantidade) === -2)).toBe(true);
  });

  it('recusa pagamentos que não fecham com o total, sem alterar nada', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 1 }]); // 450.90
    const r = await finalizar(v.id, [{ forma: 'PIX', valor: 450.89 }]);
    expect(r.statusCode).toBe(422);
    expect(json(r).error).toBe('pagamento_diferente_do_total');
    expect(json(r).detail).toEqual({ total: '450.9000', pago: '450.8900' });
    expect(json(await c.get(`/vendas/${v.id}`)).status).toBe('ABERTA');
    expect(await estoque(p1)).toBe(20);
  });

  it('exige vencimento nas formas a prazo', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 1 }]);
    expect((await finalizar(v.id, [{ forma: 'A_VENCER', valor: 450.9 }])).statusCode).toBe(422);
    expect((await finalizar(v.id, [{ forma: 'BOLETO', valor: 450.9, vencimento: '2030-13-45' }])).statusCode).toBe(422);
  });

  it('estoque insuficiente em um item desfaz tudo (tudo ou nada)', async () => {
    const v = await criarRascunho([{ produtoId: p2, quantidade: 1 }, { produtoId: p1, quantidade: 999, precoUnitario: 1 }]);
    const total = json(await c.get(`/vendas/${v.id}`)).totalLiquido;
    const antesTitulos = json(await c.get('/contas-receber')).total;
    const r = await finalizar(v.id, [{ forma: 'A_VENCER', valor: total, vencimento: '2030-01-10' }]);
    expect(r.statusCode).toBe(409);
    expect(json(r).error).toBe('estoque_insuficiente');
    expect(json(r).message).toContain('Bateria 60Ah');
    expect(await estoque(p2)).toBe(5); // o item que "cabia" foi revertido
    expect(await estoque(p1)).toBe(20);
    expect(json(await c.get(`/vendas/${v.id}`)).status).toBe('ABERTA');
    expect(json(await c.get('/contas-receber')).total).toBe(antesTitulos);
  });

  it('duas finalizações simultâneas: só uma vale, o estoque cai uma vez', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 3 }]);
    const pag = [{ forma: 'A_VENCER', valor: 1352.7, vencimento: '2030-03-01' }];
    const rs = await Promise.all([finalizar(v.id, pag), finalizar(v.id, pag)]);
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(await estoque(p1)).toBe(17);
    expect(json(await c.get(`/vendas/${v.id}`)).titulos).toHaveLength(1);
  });

  it('finalizar de novo uma venda concluída dá 409', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 1 }]);
    await finalizar(v.id, [{ forma: 'DINHEIRO', valor: 450.9 }]);
    const r = await finalizar(v.id, [{ forma: 'DINHEIRO', valor: 450.9 }]);
    expect(json(r).error).toBe('venda_nao_aberta');
    expect(await estoque(p1)).toBe(19);
  });
});

describe('cancelar venda', () => {
  it('cancelar rascunho não mexe no estoque', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 1 }]);
    expect(json(await c.post(`/vendas/${v.id}/cancelar`)).status).toBe('CANCELADA');
    expect(await estoque(p1)).toBe(20);
    expect(json(await c.post(`/vendas/${v.id}/cancelar`)).error).toBe('venda_ja_cancelada');
  });

  it('cancelar venda concluída devolve o estoque e cancela os títulos em aberto', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 4 }]); // 1803.60
    await finalizar(v.id, [{ forma: 'DINHEIRO', valor: 600 }, { forma: 'A_VENCER', valor: 1203.6, vencimento: '2030-05-05' }]);
    expect(await estoque(p1)).toBe(16);
    const r = await c.post(`/vendas/${v.id}/cancelar`);
    expect(json(r).status).toBe('CANCELADA');
    expect(json(r).titulos.map((t: any) => t.status)).toEqual(['CANCELADO']);
    expect(await estoque(p1)).toBe(20);
  });

  it('bloqueia o cancelamento se já houve recebimento; libera após estornar', async () => {
    const v = await criarRascunho([{ produtoId: p1, quantidade: 1 }]);
    const f = json(await finalizar(v.id, [{ forma: 'A_VENCER', valor: 450.9, vencimento: '2030-05-05' }]));
    const t = f.titulos[0];
    await c.post(`/contas-receber/${t.id}/baixar`, { formaPagamento: 'PIX' });
    const r = await c.post(`/vendas/${v.id}/cancelar`);
    expect(r.statusCode).toBe(409);
    expect(json(r).error).toBe('titulo_pago');
    expect(await estoque(p1)).toBe(19);
    await c.post(`/contas-receber/${t.id}/estornar`);
    expect(json(await c.post(`/vendas/${v.id}/cancelar`)).status).toBe('CANCELADA');
    expect(await estoque(p1)).toBe(20);
  });
});

describe('consulta e isolamento', () => {
  it('lista com filtros de status/busca e paginação', async () => {
    const a = await criarRascunho([{ produtoId: p1, quantidade: 1 }]);
    await finalizar(a.id, [{ forma: 'PIX', valor: 450.9 }]);
    const conc = json(await c.get('/vendas?status=CONCLUIDA')).data;
    expect(conc.every((v: any) => v.status === 'CONCLUIDA')).toBe(true);
    expect(conc.some((v: any) => v.id === a.id)).toBe(true);
    expect(json(await c.get(`/vendas?busca=${a.numero}`)).data.some((v: any) => v.id === a.id)).toBe(true);
    expect(json(await c.get('/vendas?busca=cliente%20teste')).total).toBeGreaterThan(0);
    expect(json(await c.get('/vendas?pageSize=2&page=1')).data).toHaveLength(2);
    expect((await c.get('/vendas?status=XYZ')).statusCode).toBe(422);
  });

  it('outra empresa não vê, finaliza, cancela nem usa cliente desta', async () => {
    const eB = await criarEmpresa(70000009, 'Empresa B');
    await criarUsuario(eB.id, 'b-venda@teste.com');
    const b = cliente(app, (await login(app, 'b-venda@teste.com')).token);
    const v = await criarRascunho([{ produtoId: p1, quantidade: 1 }]);
    expect((await b.get(`/vendas/${v.id}`)).statusCode).toBe(404);
    expect((await b.post(`/vendas/${v.id}/finalizar`, { pagamentos: [{ forma: 'PIX', valor: 450.9 }] })).statusCode).toBe(404);
    expect((await b.post(`/vendas/${v.id}/cancelar`)).statusCode).toBe(404);
    const bLoja = json(await b.post('/locais-estoque', { codigo: 'LB', nome: 'Loja B' })).id;
    const r = await b.post('/vendas', { clienteId, localEntregaId: bLoja, itens: [{ produtoId: p1, quantidade: 1 }] });
    expect(r.statusCode).toBe(422);
    expect(json(r).error).toBe('cliente_invalido');
    expect(json(await b.get('/vendas')).total).toBe(0);
    expect(json(await c.get(`/vendas/${v.id}`)).status).toBe('ABERTA');
  });
});
