import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { db, vendas, sql } from '@ampera/db';
import { eq } from 'drizzle-orm';
import { cliente, cnpj, criarEmpresa, criarUsuario, encerrar, iniciar, login } from './helpers.js';
import { somaMeses } from '../src/lib/datas.js';

let app: FastifyInstance;
let c: ReturnType<typeof cliente>;
let outra: ReturnType<typeof cliente>;
let clienteId: string, loja: string, bat12: string, bat24: string, semGarantia: string, trocaP: string;

const json = (r: { json(): unknown }) => r.json() as any;
const hoje = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const saldo = async (p: string) => Number(json(await c.get(`/estoque/saldos?produtoId=${p}&localId=${loja}`)).data[0]?.quantidade ?? 0);

/** venda concluída com os itens dados; `meses` volta a data da venda no tempo (para testar prazo vencido). */
async function vendaConcluida(itens: { produtoId: string; quantidade: number }[], mesesAtras = 0) {
  for (const i of itens) await c.post('/estoque/movimentacoes', { tipo: 'ENTRADA', produtoId: i.produtoId, localId: loja, quantidade: i.quantidade, custoUnitario: 100 });
  const v = json(await c.post('/vendas', { clienteId, localEntregaId: loja, itens: itens.map((i) => ({ ...i, precoUnitario: 200 })) }));
  const total = Number(v.totalLiquido);
  const f = await c.post(`/vendas/${v.id}/finalizar`, { pagamentos: [{ forma: 'PIX', valor: total }] });
  expect(f.statusCode, f.body).toBe(200);
  if (mesesAtras) {
    const d = new Date(); d.setMonth(d.getMonth() - mesesAtras);
    await db().update(vendas).set({ emitidoEm: d }).where(eq(vendas.id, v.id));
  }
  return v.id as string;
}
const abrir = (vendaId: string, produtoId: string, defeito = 'Não segura carga, descarrega em 1 dia') => c.post('/garantias', { vendaId, produtoId, defeito });
const decidir = (id: string, body: object) => c.post(`/garantias/${id}/decidir`, { laudoTecnico: 'Célula em curto, defeito de fabricação.', decisao: 'APROVAR', ...body });
const resolver = (id: string, body: object) => c.post(`/garantias/${id}/resolver`, body);
const aprovada = async (v: string, p: string) => { const g = json(await abrir(v, p)); await decidir(g.id, {}); return g.id as string; };

beforeAll(async () => {
  app = await iniciar();
  const e = await criarEmpresa(74000001);
  await criarUsuario(e.id, 'gar@teste.com');
  c = cliente(app, (await login(app, 'gar@teste.com')).token);
  const e2 = await criarEmpresa(74000090);
  await criarUsuario(e2.id, 'gar2@teste.com');
  outra = cliente(app, (await login(app, 'gar2@teste.com')).token);
  clienteId = json(await c.post('/pessoas', { razaoSocial: 'Auto Elétrica São João', documento: cnpj(74000002), tipo: 'CLIENTE' })).id;
  loja = json(await c.post('/locais-estoque', { codigo: 'LJ', nome: 'Loja' })).id;
  bat12 = json(await c.post('/produtos', { codigo: 'B12', descricao: 'Bateria 60Ah 12 meses', precoCusto: 100, garantiaMeses: 12 })).id;
  bat24 = json(await c.post('/produtos', { codigo: 'B24', descricao: 'Bateria 90Ah 24 meses', precoCusto: 100, garantiaMeses: 24 })).id;
  semGarantia = json(await c.post('/produtos', { codigo: 'ACC', descricao: 'Cabo de bateria', precoCusto: 10 })).id;
  trocaP = json(await c.post('/produtos', { codigo: 'TRC', descricao: 'Bateria de reposição', precoCusto: 100, garantiaMeses: 12 })).id;
});
afterAll(() => encerrar(app));

describe('prazo', () => {
  it('soma meses sem estourar o fim do mês', () => {
    expect(somaMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(somaMeses('2027-12-31', 2)).toBe('2028-02-29'); // bissexto
    expect(somaMeses('2026-12-13', 12)).toBe('2027-12-13');
    expect(somaMeses('2026-11-30', 3)).toBe('2027-02-28');
  });
});

describe('abrir garantia', () => {
  it('calcula a validade pelo prazo do produto e numera GAR-AAAA-NNNNNN', async () => {
    const v = await vendaConcluida([{ produtoId: bat12, quantidade: 1 }, { produtoId: bat24, quantidade: 1 }]);
    const g12 = json(await abrir(v, bat12));
    const g24 = json(await abrir(v, bat24));
    expect(g12.status).toBe('ATIVA');
    expect(g12.codigo).toMatch(new RegExp(`^GAR-${hoje().slice(0, 4)}-\\d{6}$`));
    expect(g12.validadeAte).toBe(somaMeses(hoje(), 12));
    expect(g24.validadeAte).toBe(somaMeses(hoje(), 24));
    expect(Number(g24.codigo.slice(-6))).toBe(Number(g12.codigo.slice(-6)) + 1);
    expect(g12.foraDoPrazo).toBe(false);
    expect(g12.clienteNome).toBe('Auto Elétrica São João');
    expect(g12.eventos).toHaveLength(1);
  });

  it('recusa venda não concluída, produto fora da venda e produto sem prazo de garantia', async () => {
    const aberta = json(await c.post('/vendas', { clienteId, localEntregaId: loja, itens: [{ produtoId: bat12, quantidade: 1, precoUnitario: 200 }] }));
    expect(json(await abrir(aberta.id, bat12)).error).toBe('venda_nao_concluida');
    const v = await vendaConcluida([{ produtoId: bat12, quantidade: 1 }, { produtoId: semGarantia, quantidade: 1 }]);
    expect(json(await abrir(v, bat24)).error).toBe('produto_fora_da_venda');
    expect(json(await abrir(v, semGarantia)).error).toBe('produto_sem_garantia');
    expect((await c.post('/garantias', { vendaId: v, produtoId: bat12, defeito: 'x' })).statusCode).toBe(422); // defeito curto
  });

  it('não passa da quantidade vendida, nem sob concorrência; negada libera a vaga', async () => {
    const v = await vendaConcluida([{ produtoId: bat12, quantidade: 2 }]);
    const rs = await Promise.all(Array.from({ length: 5 }, () => abrir(v, bat12)));
    expect(rs.map((r) => r.statusCode).sort()).toEqual([201, 201, 409, 409, 409]);
    const codigos = rs.filter((r) => r.statusCode === 201).map((r) => json(r).codigo);
    expect(new Set(codigos).size).toBe(2);
    const itens = json(await c.get(`/garantias/venda/${v}/itens`)).itens[0];
    expect(itens).toMatchObject({ garantiasAbertas: 2, disponiveis: 0 });

    const negar = rs.map(json).find((g) => g.id);
    await c.post(`/garantias/${negar.id}/decidir`, { decisao: 'NEGAR', laudoTecnico: 'Mau uso: sulfatação por descarga total.' });
    expect((await abrir(v, bat12)).statusCode).toBe(201);
  });

  it('informa que a garantia está vencida e exige autorização para aprovar', async () => {
    const v = await vendaConcluida([{ produtoId: bat12, quantidade: 2 }], 14); // vendida há 14 meses, prazo 12
    const info = json(await c.get(`/garantias/venda/${v}/itens`)).itens[0];
    expect(info.vencida).toBe(true);
    const g = json(await abrir(v, bat12)); // abre mesmo assim: o gestor decide
    expect(g.foraDoPrazo).toBe(true);
    expect(g.eventos[0].texto).toMatch(/FORA do prazo/);

    const sem = await decidir(g.id, {});
    expect(sem.statusCode).toBe(422);
    expect(json(sem).error).toBe('fora_do_prazo');
    const com = json(await decidir(g.id, { autorizarForaDoPrazo: true }));
    expect(com.status).toBe('APROVADA');
    expect(com.eventos.at(-1).texto).toMatch(/exceção fora do prazo/);
    // negar fora do prazo não precisa de autorização
    const g2 = json(await abrir(v, bat12));
    expect(json(await decidir(g2.id, { decisao: 'NEGAR' })).status).toBe('NEGADA');
  });
});

describe('fluxo e desfechos', () => {
  it('só permite as passagens de estado válidas, com laudo obrigatório', async () => {
    const v = await vendaConcluida([{ produtoId: bat12, quantidade: 3 }]);
    const g = json(await abrir(v, bat12));
    expect(json(await resolver(g.id, { desfecho: 'DEVOLUCAO' })).error).toBe('transicao_invalida'); // ainda ATIVA
    expect((await c.post(`/garantias/${g.id}/decidir`, { decisao: 'APROVAR' })).statusCode).toBe(422); // sem laudo
    expect(json(await c.post(`/garantias/${g.id}/analisar`, { tecnico: 'Marcos' })).status).toBe('EM_ANALISE');
    expect(json(await c.post(`/garantias/${g.id}/analisar`, {})).error).toBe('transicao_invalida'); // já em análise
    expect(json(await decidir(g.id, {})).status).toBe('APROVADA');
    expect(json(await decidir(g.id, {})).error).toBe('transicao_invalida'); // já decidida
    expect(json(await resolver(g.id, { desfecho: 'DEVOLUCAO' })).error).toBe('transicao_invalida'); // devolução é só para negada
    const hist = json(await c.get(`/garantias/${g.id}`)).eventos.map((e: any) => e.tipo);
    expect(hist).toEqual(['ABERTURA', 'ANALISE', 'APROVACAO']);
  });

  it('duas decisões simultâneas: só uma vale', async () => {
    const v = await vendaConcluida([{ produtoId: bat12, quantidade: 1 }]);
    const g = json(await abrir(v, bat12));
    const rs = await Promise.all([decidir(g.id, {}), c.post(`/garantias/${g.id}/decidir`, { decisao: 'NEGAR', laudoTecnico: 'Mau uso comprovado.' })]);
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect(json(await c.get(`/garantias/${g.id}`)).eventos).toHaveLength(2); // abertura + uma decisão
  });

  it('troca: baixa 1 unidade do produto de reposição e encerra', async () => {
    await c.post('/estoque/movimentacoes', { tipo: 'ENTRADA', produtoId: trocaP, localId: loja, quantidade: 2, custoUnitario: 100 });
    const g = await aprovada(await vendaConcluida([{ produtoId: bat12, quantidade: 1 }]), bat12);
    const r = json(await resolver(g, { desfecho: 'TROCA', produtoTrocadoId: trocaP, localId: loja }));
    expect(r.status).toBe('ENCERRADA');
    expect(r.produtoTrocado.codigo).toBe('TRC');
    expect(r.dataEncerramento).toBe(hoje());
    expect(await saldo(trocaP)).toBe(1);
    expect(json(await resolver(g, { desfecho: 'TROCA', produtoTrocadoId: trocaP, localId: loja })).error).toBe('transicao_invalida');
    expect(await saldo(trocaP)).toBe(1); // segunda tentativa não baixa de novo
  });

  it('troca sem estoque falha inteira: a garantia continua aprovada', async () => {
    const g = await aprovada(await vendaConcluida([{ produtoId: bat12, quantidade: 1 }]), bat12);
    const sem = json(await c.post('/produtos', { codigo: 'ZERO', descricao: 'Sem saldo', precoCusto: 1 })).id;
    const r = await resolver(g, { desfecho: 'TROCA', produtoTrocadoId: sem, localId: loja });
    expect(r.statusCode).toBe(409);
    expect(json(r).error).toBe('estoque_insuficiente');
    const det = json(await c.get(`/garantias/${g}`));
    expect(det.status).toBe('APROVADA');
    expect(det.produtoTrocadoId).toBeNull();
    expect(det.eventos.map((e: any) => e.tipo)).toEqual(['ABERTURA', 'APROVACAO']);
  });

  it('negada pode ser devolvida ao cliente', async () => {
    const g = json(await abrir(await vendaConcluida([{ produtoId: bat12, quantidade: 1 }]), bat12));
    await c.post(`/garantias/${g.id}/decidir`, { decisao: 'NEGAR', laudoTecnico: 'Mau uso: eletrólito baixo.' });
    const r = json(await resolver(g.id, { desfecho: 'DEVOLUCAO' }));
    expect(r.status).toBe('DEVOLVIDA');
    expect(r.proximos).toEqual([]);
  });

  it('concerto abre uma OS ligada; concluir a OS encerra a garantia', async () => {
    const g = await aprovada(await vendaConcluida([{ produtoId: bat12, quantidade: 1 }]), bat12);
    const r = json(await resolver(g, { desfecho: 'CONCERTO', tecnico: 'Marcos', prioridade: 'ALTA' }));
    expect(r.status).toBe('EM_CONCERTO');
    expect(r.ordens).toHaveLength(1);
    const os = json(await c.get(`/ordens-servico/${r.ordens[0].id}`));
    expect(os).toMatchObject({ status: 'ABERTA', prioridade: 'ALTA', tecnico: 'Marcos', garantiaCodigo: r.codigo, clienteNome: 'Auto Elétrica São João' });

    expect(json(await c.post(`/ordens-servico/${os.id}/status`, { status: 'CONCLUIDA' })).error).toBe('transicao_invalida'); // ABERTA -> CONCLUIDA não existe
    await c.post(`/ordens-servico/${os.id}/status`, { status: 'EM_ATENDIMENTO' });
    await c.post(`/ordens-servico/${os.id}/status`, { status: 'AGUARDANDO_PECA' });
    await c.post(`/ordens-servico/${os.id}/status`, { status: 'EM_ATENDIMENTO' });
    expect(json(await c.get(`/garantias/${g}`)).status).toBe('EM_CONCERTO'); // andamento não mexe na garantia
    const fim = json(await c.post(`/ordens-servico/${os.id}/status`, { status: 'CONCLUIDA', custo: 35.5, obs: 'Troca de célula' }));
    expect(fim).toMatchObject({ status: 'CONCLUIDA', custo: '35.5', dataConclusao: hoje() });
    const gar = json(await c.get(`/garantias/${g}`));
    expect(gar.status).toBe('ENCERRADA');
    expect(gar.eventos.at(-1).tipo).toBe('CONCLUSAO_CONCERTO');
  });

  it('OS de concerto cancelada devolve a garantia para aprovada', async () => {
    const g = await aprovada(await vendaConcluida([{ produtoId: bat12, quantidade: 1 }]), bat12);
    const r = json(await resolver(g, { desfecho: 'CONCERTO' }));
    await c.post(`/ordens-servico/${r.ordens[0].id}/status`, { status: 'CANCELADA' });
    const gar = json(await c.get(`/garantias/${g}`));
    expect(gar.status).toBe('APROVADA');
    expect(gar.eventos.at(-1).tipo).toBe('CONCERTO_CANCELADO');
    // e agora o gestor pode escolher outro desfecho
    await c.post('/estoque/movimentacoes', { tipo: 'ENTRADA', produtoId: trocaP, localId: loja, quantidade: 1, custoUnitario: 100 });
    expect(json(await resolver(g, { desfecho: 'TROCA', produtoTrocadoId: trocaP, localId: loja })).status).toBe('ENCERRADA');
  });
});

describe('ordem de serviço avulsa', () => {
  it('cria sem garantia, numera em sequência e valida o cliente', async () => {
    const rs = await Promise.all(Array.from({ length: 4 }, () => c.post('/ordens-servico', { clienteId, descricao: 'Teste de carga e limpeza de bornes' })));
    expect(rs.every((r) => r.statusCode === 201)).toBe(true);
    const nums = rs.map((r) => Number(json(r).numero)).sort((a, b) => a - b);
    expect(new Set(nums).size).toBe(4);
    const forn = json(await c.post('/pessoas', { razaoSocial: 'Só Fornecedor', documento: cnpj(74000003), tipo: 'FORNECEDOR' })).id;
    expect(json(await c.post('/ordens-servico', { clienteId: forn, descricao: 'Qualquer serviço' })).error).toBe('cliente_invalido');
    const os = json(rs[0]!);
    expect(json(await c.post(`/ordens-servico/${os.id}/status`, { status: 'CANCELADA' })).status).toBe('CANCELADA');
    expect(json(await c.post(`/ordens-servico/${os.id}/status`, { status: 'EM_ATENDIMENTO' })).error).toBe('transicao_invalida');
  });
});

describe('listagem e isolamento', () => {
  it('filtra, busca sem acento e resume por situação', async () => {
    const lista = json(await c.get('/garantias?busca=eletrica%20sao%20joao&pageSize=100'));
    expect(lista.total).toBeGreaterThan(5);
    const so = json(await c.get('/garantias?status=ENCERRADA'));
    expect(so.data.every((g: any) => g.status === 'ENCERRADA')).toBe(true);
    const and = json(await c.get('/garantias?andamento=true&pageSize=100'));
    expect(and.data.every((g: any) => !['ENCERRADA', 'DEVOLVIDA'].includes(g.status))).toBe(true);
    const res = json(await c.get('/garantias/resumo'));
    expect(res.porStatus.ENCERRADA).toBe(so.total);
    expect(res.emAndamento).toBe(and.total);
  });

  it('outra empresa não enxerga nem mexe nas garantias e OS', async () => {
    const lista = json(await c.get('/garantias'));
    const id = lista.data[0].id;
    expect(json(await outra.get('/garantias')).total).toBe(0);
    expect((await outra.get(`/garantias/${id}`)).statusCode).toBe(404);
    expect((await outra.post(`/garantias/${id}/analisar`, {})).statusCode).toBe(404);
    expect((await outra.post('/garantias', { vendaId: lista.data[0].id, produtoId: bat12, defeito: 'tentativa cruzada' })).statusCode).toBe(422);
    expect(json(await outra.get('/ordens-servico')).total).toBe(0);
  });
});
