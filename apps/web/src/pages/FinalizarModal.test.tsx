import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../components/Toast';
import { FinalizarModal } from './VendaDetalhe';
import type { VendaDetalhe } from '../lib/types';

const venda = {
  id: 'v1', numero: '000007', status: 'ABERTA', clienteId: 'c1', clienteNome: 'Cliente', clienteDocumento: '11222333000181', totalLiquido: '1241.8000',
  totalBruto: '1251.7000', totalDesconto: '9.9000', itens: [], pagamentos: [], titulos: [],
} as unknown as VendaDetalhe;

function abrir(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}><ToastProvider><MemoryRouter><FinalizarModal venda={venda} onClose={onClose} /></MemoryRouter></ToastProvider></QueryClientProvider>,
  );
  return onClose;
}
const restante = () => screen.getByTestId('restante').textContent!.replace(/\s/g, ' ');
const concluir = () => screen.getByRole('button', { name: 'Concluir venda' });
const resp = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('FinalizarModal', () => {
  it('só libera "Concluir" quando os pagamentos fecham exatamente o total', async () => {
    abrir();
    expect(restante()).toMatch(/1\.241,80/);
    expect(concluir()).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'PIX' }));        // lança o que falta
    expect(restante()).toMatch(/0,00/);
    expect(concluir()).toBeEnabled();

    const valor = screen.getByLabelText('Valor do pagamento 1');
    await userEvent.clear(valor);
    await userEvent.type(valor, '1241,79');                                    // 1 centavo a menos
    expect(restante()).toMatch(/0,01/);
    expect(concluir()).toBeDisabled();
  });

  it('parcela o restante em N vezes com os centavos na última parcela e fecha o total', async () => {
    abrir();
    await userEvent.click(screen.getByRole('button', { name: 'Dinheiro' }));
    const v1 = screen.getByLabelText('Valor do pagamento 1');
    await userEvent.clear(v1);
    await userEvent.type(v1, '500,00');
    const parcelas = screen.getByLabelText('Parcelas');
    await userEvent.clear(parcelas);
    await userEvent.type(parcelas, '3');
    await userEvent.click(screen.getByRole('button', { name: /Gerar 3×/ }));

    expect(['2', '3', '4'].map((n) => (screen.getByLabelText(`Valor do pagamento ${n}`) as HTMLInputElement).value)).toEqual(['247,26', '247,26', '247,28']);
    expect(restante()).toMatch(/0,00/);
    expect(concluir()).toBeEnabled();
    // forma a prazo sem vencimento bloqueia
    const venc = screen.getByLabelText('Vencimento do pagamento 4');
    await userEvent.clear(venc);
    expect(concluir()).toBeDisabled();
  });

  it('envia os pagamentos à API (vencimento só nas formas a prazo) e mostra a mensagem do servidor em caso de erro', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(() => resp(409, { error: 'estoque_insuficiente', message: 'Estoque insuficiente de "Bateria 60Ah".' }));
    const onClose = abrir();
    await userEvent.click(screen.getByRole('button', { name: 'PIX' }));
    await userEvent.click(concluir());

    expect(await screen.findByRole('alert')).toHaveTextContent('Estoque insuficiente de "Bateria 60Ah".');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('/api/vendas/v1/finalizar');
    expect(JSON.parse(String(init?.body))).toEqual({ pagamentos: [{ forma: 'PIX', valor: '1241.8000' }] });
    expect(onClose).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Concluir venda' })).toBeEnabled());
  });
});
