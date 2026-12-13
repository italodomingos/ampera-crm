import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Boxes, Truck, Users, MapPin, CircleCheck, CircleAlert } from 'lucide-react';
import { api, qs } from '../lib/api';
import { dateTime, money, qty } from '../lib/format';
import { useAuth } from '../lib/auth';
import type { LocalEstoque, Movimentacao, Paged, Pessoa, Produto, ResumoReceber } from '../lib/types';
import { Badge, Card, EmptyState, PageHeader, Spinner, Table, Td, Th } from '../components/ui';

const tom = { ENTRADA: 'green', DEVOLUCAO: 'green', SAIDA: 'red', AJUSTE: 'amber', TRANSFERENCIA: 'blue' } as const;

function Stat({ to, icon: Icon, label, value, loading }: { to: string; icon: typeof Users; label: string; value?: number; loading: boolean }) {
  return (
    <Link to={to} className="group">
      <Card className="flex items-center gap-4 p-4 transition-shadow group-hover:shadow-md">
        <span className="grid size-11 place-items-center rounded-lg bg-brand-50 text-brand-600"><Icon className="size-5" /></span>
        <div>
          <p className="text-xs text-slate-500">{label}</p>
          <p className="text-2xl font-semibold tabular-nums">{loading ? <Spinner className="size-5" /> : (value ?? '—')}</p>
        </div>
      </Card>
    </Link>
  );
}

export function DashboardPage() {
  const { usuario, empresaAtiva } = useAuth();
  const k = (s: string) => [empresaAtiva, s];
  const pessoas = useQuery({ queryKey: k('dash-pessoas'), queryFn: () => api.get<Paged<Pessoa>>(`/pessoas${qs({ pageSize: 1, status: 'ATIVO' })}`) });
  const produtos = useQuery({ queryKey: k('dash-produtos'), queryFn: () => api.get<Paged<Produto>>(`/produtos${qs({ pageSize: 1, ativo: true })}`) });
  const locais = useQuery({ queryKey: k('dash-locais'), queryFn: () => api.get<LocalEstoque[]>('/locais-estoque') });
  const movs = useQuery({ queryKey: k('dash-movs'), queryFn: () => api.get<Paged<Movimentacao>>(`/estoque/movimentacoes${qs({ pageSize: 8 })}`) });
  const receber = useQuery({ queryKey: k('dash-receber'), queryFn: () => api.get<ResumoReceber>('/contas-receber/resumo') });
  const pagar = useQuery({ queryKey: k('dash-pagar'), queryFn: () => api.get<ResumoReceber>('/contas-pagar/resumo') });
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => (await fetch('/api/health')).json() as Promise<{ status: string; db: boolean }>,
    refetchInterval: 30_000,
    retry: false,
  });

  return (
    <>
      <PageHeader
        title={`Olá, ${usuario?.nome.split(' ')[0] ?? ''}`}
        subtitle="Visão geral da empresa ativa"
        actions={
          health.data ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              {health.data.db ? <CircleCheck className="size-4 text-emerald-500" /> : <CircleAlert className="size-4 text-amber-500" />}
              Servidor {health.data.db ? 'online' : 'com problema no banco'}
            </span>
          ) : health.isError ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-red-600"><CircleAlert className="size-4" /> Servidor offline</span>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat to="/pessoas" icon={Users} label="Clientes e fornecedores ativos" value={pessoas.data?.total} loading={pessoas.isLoading} />
        <Stat to="/produtos" icon={Boxes} label="Produtos ativos" value={produtos.data?.total} loading={produtos.isLoading} />
        <Stat to="/estoque" icon={MapPin} label="Locais de estoque" value={locais.data?.length} loading={locais.isLoading} />
        <Stat to="/estoque" icon={Truck} label="Movimentações registradas" value={movs.data?.total} loading={movs.isLoading} />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Link to="/contas-receber"><Card className="p-4 transition-shadow hover:shadow-md"><p className="text-xs text-slate-500">A receber (em aberto)</p><p className="mt-1 text-2xl font-semibold tabular-nums">{receber.data ? money(receber.data.emAberto) : '…'}</p></Card></Link>
        <Link to="/contas-receber"><Card className="p-4 transition-shadow hover:shadow-md"><p className="text-xs text-slate-500">Vencido</p><p className={`mt-1 text-2xl font-semibold tabular-nums ${Number(receber.data?.vencido) > 0 ? 'text-red-600' : ''}`}>{receber.data ? money(receber.data.vencido) : '…'}</p></Card></Link>
        <Link to="/contas-receber"><Card className="p-4 transition-shadow hover:shadow-md"><p className="text-xs text-slate-500">Vence em 7 dias</p><p className="mt-1 text-2xl font-semibold tabular-nums">{receber.data ? money(receber.data.vence7dias) : '…'}</p></Card></Link>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Link to="/contas-pagar"><Card className="p-4 transition-shadow hover:shadow-md"><p className="text-xs text-slate-500">A pagar (em aberto)</p><p className="mt-1 text-2xl font-semibold tabular-nums">{pagar.data ? money(pagar.data.emAberto) : '…'}</p></Card></Link>
        <Link to="/contas-pagar"><Card className="p-4 transition-shadow hover:shadow-md"><p className="text-xs text-slate-500">Vencido a pagar</p><p className={`mt-1 text-2xl font-semibold tabular-nums ${Number(pagar.data?.vencido) > 0 ? 'text-red-600' : ''}`}>{pagar.data ? money(pagar.data.vencido) : '…'}</p></Card></Link>
        <Link to="/contas-pagar"><Card className="p-4 transition-shadow hover:shadow-md"><p className="text-xs text-slate-500">Vence em 7 dias (pagar)</p><p className="mt-1 text-2xl font-semibold tabular-nums">{pagar.data ? money(pagar.data.vence7dias) : '…'}</p></Card></Link>
      </div>

      <Card className="mt-6">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold">Últimas movimentações de estoque</h2>
          <Link to="/estoque" className="text-xs font-medium text-brand-600 hover:underline">Ver estoque</Link>
        </div>
        {movs.isLoading ? (
          <div className="grid place-items-center py-10"><Spinner /></div>
        ) : !movs.data?.data.length ? (
          <EmptyState title="Nenhuma movimentação ainda" hint="Cadastre produtos e locais e registre a primeira entrada em Estoque." />
        ) : (
          <Table>
            <thead><tr><Th>Quando</Th><Th>Produto</Th><Th>Local</Th><Th>Tipo</Th><Th className="text-right">Qtd.</Th></tr></thead>
            <tbody>
              {movs.data.data.map((m) => (
                <tr key={m.id}>
                  <Td className="whitespace-nowrap text-slate-500">{dateTime(m.criadoEm)}</Td>
                  <Td><span className="font-medium">{m.produtoDescricao}</span> <span className="text-xs text-slate-400">{m.produtoCodigo}</span></Td>
                  <Td>{m.localNome}</Td>
                  <Td><Badge tone={tom[m.tipo]}>{m.tipo.charAt(0) + m.tipo.slice(1).toLowerCase()}</Badge></Td>
                  <Td className="text-right tabular-nums">{qty(m.quantidade)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
