import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Zap } from 'lucide-react';
import { ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Button, Field, Input } from '../components/ui';

export function LoginPage() {
  const { usuario, ready, login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [loading, setLoading] = useState(false);

  if (ready && usuario) return <Navigate to={(loc.state as { from?: string } | null)?.from ?? '/'} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setLoading(true);
    try {
      await login(email.trim(), senha);
      nav((loc.state as { from?: string } | null)?.from ?? '/', { replace: true });
    } catch (err) {
      setErro(err instanceof ApiError ? (err.status === 422 ? 'Informe um e-mail válido e a senha (mínimo 6 caracteres).' : err.friendly) : 'Erro inesperado.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-slate-900 p-10 text-white lg:flex">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-lg bg-brand-500 text-slate-900"><Zap className="size-5" /></span>
          <span className="text-xl font-semibold">Ampera</span>
        </div>
        <div>
          <h2 className="max-w-md text-3xl font-semibold leading-tight">Gestão de distribuidora de baterias, sem perder trabalho por queda de conexão.</h2>
          <p className="mt-3 max-w-md text-sm text-slate-400">Clientes, produtos, estoque e, em breve, vendas, financeiro e NF-e em um só lugar.</p>
        </div>
        <p className="text-xs text-slate-500">Ampera · ambiente local</p>
      </div>

      <div className="grid place-items-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4" noValidate>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Entrar</h1>
            <p className="mt-1 text-sm text-slate-500">Use seu e-mail e senha de acesso.</p>
          </div>
          {erro && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}
          <Field label="E-mail">
            <Input type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@empresa.com" />
          </Field>
          <Field label="Senha">
            <Input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
          </Field>
          <Button type="submit" loading={loading} disabled={!email || !senha} className="w-full">Entrar</Button>
        </form>
      </div>
    </div>
  );
}
