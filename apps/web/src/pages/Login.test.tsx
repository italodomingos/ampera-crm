import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../lib/auth';
import { LoginPage } from './Login';

const usuario = { id: 'u1', email: 'a@b.com', nome: 'Ana', empresaId: 'e1', empresas: ['e1'] };

function renderLogin() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div>área logada</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const resp = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('LoginPage', () => {
  it('botão fica desabilitado até preencher e-mail e senha', async () => {
    renderLogin();
    const btn = await screen.findByRole('button', { name: 'Entrar' });
    expect(btn).toBeDisabled();
    await userEvent.type(screen.getByLabelText('E-mail'), 'a@b.com');
    expect(btn).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo123');
    expect(btn).toBeEnabled();
  });

  it('login com sucesso guarda o token e navega para a área logada', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((url) =>
      String(url).endsWith('/auth/login') ? resp(200, { token: 'tok123', usuario }) : resp(200, []),
    );
    renderLogin();
    await userEvent.type(await screen.findByLabelText('E-mail'), 'a@b.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('área logada')).toBeInTheDocument();
    expect(localStorage.getItem('ampera.token')).toBe('tok123');
    const [, init] = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/auth/login'))!;
    expect(JSON.parse(String(init?.body))).toEqual({ email: 'a@b.com', senha: 'segredo123' });
  });

  it('credencial inválida mostra mensagem e não salva token', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => resp(401, { error: 'invalid_credentials' }));
    renderLogin();
    await userEvent.type(await screen.findByLabelText('E-mail'), 'a@b.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'errada123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha inválidos.');
    expect(localStorage.getItem('ampera.token')).toBeNull();
    expect(screen.queryByText('área logada')).not.toBeInTheDocument();
  });

  it('API fora do ar mostra erro de conexão', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('failed'));
    renderLogin();
    await userEvent.type(await screen.findByLabelText('E-mail'), 'a@b.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Sem conexão/));
  });
});
