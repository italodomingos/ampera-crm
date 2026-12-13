import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../components/Toast';
import { AbrirGarantiaModal } from './Garantias';

const item = (o: object) => ({ produtoId: 'p', codigo: 'X', descricao: 'Item', quantidade: '1.0000', garantiaMeses: 12, validadeAte: '2027-12-13', vencida: false, garantiasAbertas: 0, disponiveis: 1, ...o });
const info = { venda: { id: 'v1', numero: '000010', status: 'CONCLUIDA', dataVenda: '2026-12-13' }, itens: [
  item({ produtoId: 'p1', codigo: 'B60', descricao: 'Bateria 60Ah' }),
  item({ produtoId: 'p2', codigo: 'CAB', descricao: 'Cabo', garantiaMeses: null, validadeAte: null, vencida: null }),
  item({ produtoId: 'p3', codigo: 'B90', descricao: 'Bateria 90Ah', disponiveis: 0, garantiasAbertas: 1 }),
  item({ produtoId: 'p4', codigo: 'B45', descricao: 'Bateria 45Ah', vencida: true, validadeAte: '2025-01-10' }),
] };
const resp = (s: number, b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } }));

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ToastProvider><MemoryRouter><AbrirGarantiaModal vendaId="v1" onClose={vi.fn()} /></MemoryRouter></ToastProvider></QueryClientProvider>);
}
const botao = () => screen.getByRole('button', { name: 'Abrir garantia' });
beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('AbrirGarantiaModal', () => {
  it('bloqueia produto sem prazo e sem unidades livres; avisa quando vencida', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => resp(200, info));
    abrir();
    const radios = await screen.findAllByRole('radio');
    expect(radios.map((r) => (r as HTMLInputElement).disabled)).toEqual([false, true, true, false]);
    expect(screen.getByText(/sem prazo de garantia cadastrado/)).toBeInTheDocument();
    expect(screen.getByText(/todas as unidades já têm garantia/)).toBeInTheDocument();
    await userEvent.click(radios[3]!);
    expect(screen.getByText(/exigir autorização de exceção/)).toBeInTheDocument();
  });

  it('só habilita com produto e defeito descrito, e envia o pedido', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) =>
      String(url).includes('/itens') ? resp(200, info) : (expect(init?.method).toBe('POST'), resp(201, { id: 'g1', codigo: 'GAR-2026-000001' })));
    abrir();
    const radios = await screen.findAllByRole('radio');
    expect(botao()).toBeDisabled();
    await userEvent.click(radios[0]!);
    expect(botao()).toBeDisabled(); // falta o defeito
    await userEvent.type(screen.getByRole('textbox'), 'abc');
    expect(botao()).toBeDisabled(); // curto demais
    await userEvent.type(screen.getByRole('textbox'), 'def não segura carga');
    expect(botao()).toBeEnabled();
    await userEvent.click(botao());
    const post = f.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(String(post[0])).toBe('/api/garantias');
    expect(JSON.parse(String(post[1]?.body))).toEqual({ vendaId: 'v1', produtoId: 'p1', defeito: 'abcdef não segura carga' });
  });

  it('mostra o erro do servidor no próprio modal', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      String(url).includes('/itens') ? resp(200, info) : resp(409, { error: 'garantias_excedem_quantidade', message: 'Já existem 1 garantia(s) abertas para as 1 unidade(s) vendidas.' }));
    abrir();
    await userEvent.click((await screen.findAllByRole('radio'))[0]!);
    await userEvent.type(screen.getByRole('textbox'), 'não dá partida');
    await userEvent.click(botao());
    expect(await screen.findByRole('alert')).toHaveTextContent('Já existem 1 garantia(s)');
  });
});
