import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../components/Toast';
import { ReceberModal } from './CompraDetalhe';
import type { CompraDetalhe } from '../lib/types';

const item = (id: string, desc: string, q: string, custo: string) => ({
  id, linha: 1, produtoId: `p-${id}`, codigo: id.toUpperCase(), descricao: desc, unidade: 'UN', quantidade: q, quantidadeRecebida: '0.0000', pendente: q, custoUnitario: custo, subtotal: '0', obs: null,
});
const compra = { id: 'c1', numero: '000003', status: 'ABERTA', itens: [item('i1', 'Bateria 60Ah', '10.0000', '300.0000'), item('i2', 'Bateria 45Ah', '5.0000', '200.0000')], entradas: [] } as unknown as CompraDetalhe;

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><ToastProvider><MemoryRouter><ReceberModal compra={compra} onClose={vi.fn()} /></MemoryRouter></ToastProvider></QueryClientProvider>);
}
const confirmar = () => screen.getByRole('button', { name: 'Confirmar recebimento' });
const restante = () => screen.getByTestId('restante').textContent!;
const resp = (s: number, b: unknown) => Promise.resolve(new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('ReceberModal', () => {
  it('começa recebendo tudo o que falta e o total acompanha as quantidades', async () => {
    abrir();
    expect(restante()).toMatch(/4\.000,00/); // 10×300 + 5×200
    const q1 = screen.getByLabelText('Quantidade recebida da linha 1');
    await userEvent.clear(q1);
    await userEvent.type(q1, '4');
    expect(restante()).toMatch(/2\.200,00/); // 4×300 + 5×200
  });

  it('bloqueia quantidade maior que a pendente e só libera com pagamentos fechando o valor', async () => {
    abrir();
    expect(confirmar()).toBeDisabled(); // ainda sem pagamentos
    await userEvent.click(screen.getByRole('button', { name: 'PIX' }));
    expect(confirmar()).toBeEnabled();

    const q1 = screen.getByLabelText('Quantidade recebida da linha 1');
    await userEvent.clear(q1);
    await userEvent.type(q1, '10,5'); // pendente é 10
    expect(confirmar()).toBeDisabled();
    await userEvent.clear(q1);
    await userEvent.type(q1, '10');
    expect(confirmar()).toBeEnabled();
  });

  it('envia só os itens com quantidade e os pagamentos; mostra o erro do servidor', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(() => resp(409, { error: 'compra_nao_recebivel', message: 'Esta compra está totalmente recebida.' }));
    abrir();
    const q2 = screen.getByLabelText('Quantidade recebida da linha 2');
    await userEvent.clear(q2);
    await userEvent.type(q2, '0'); // não chegou nada do 2º item
    await userEvent.click(screen.getByRole('button', { name: 'PIX' }));
    await userEvent.click(confirmar());

    expect(await screen.findByRole('alert')).toHaveTextContent('Esta compra está totalmente recebida.');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('/api/compras/c1/receber');
    const body = JSON.parse(String(init?.body));
    expect(body.itens).toEqual([{ compraItemId: 'i1', quantidade: '10.0000' }]);
    expect(body.pagamentos).toEqual([{ forma: 'PIX', valor: '3000.0000' }]);
  });
});
