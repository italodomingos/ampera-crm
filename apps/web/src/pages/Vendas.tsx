import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { api, ApiError, qs } from '../lib/api';
import { dateTime, money } from '../lib/format';
import { useDebounced } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { statusVendaLabel, statusVendaTom } from '../lib/labels';
import type { Paged, VendaResumo } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Select, Spinner, Table, Td, Th } from '../components/ui';

const PAGE_SIZE = 20;

export function VendasPage() {
  const { empresaAtiva } = useAuth();
  const nav = useNavigate();
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState('');
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [page, setPage] = useState(1);
  const b = useDebounced(busca.trim(), 300);
  const q = useQuery({
    queryKey: ['vendas', empresaAtiva, b, status, de, ate, page],
    queryFn: () => api.get<Paged<VendaResumo>>(`/vendas${qs({ busca: b, status, de, ate, page, pageSize: PAGE_SIZE })}`),
    placeholderData: (prev) => prev,
  });
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const filtrado = !!(b || status || de || ate);

  return (
    <>
      <PageHeader title="Vendas" subtitle="Orçamentos em aberto, vendas concluídas e canceladas"
        actions={<Button onClick={() => nav('/vendas/nova')}><Plus className="size-4" /> Nova venda</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-8" placeholder="Buscar por número ou cliente…" value={busca} onChange={(e) => reset(setBusca)(e.target.value)} aria-label="Buscar" />
          </div>
          <Select className="w-auto" value={status} onChange={(e) => reset(setStatus)(e.target.value)} aria-label="Filtrar por situação">
            <option value="">Todas as situações</option><option value="ABERTA">Abertas</option><option value="CONCLUIDA">Concluídas</option><option value="CANCELADA">Canceladas</option>
          </Select>
          <label className="flex items-center gap-1.5 text-xs text-slate-500">De <Input type="date" className="w-auto" value={de} onChange={(e) => reset(setDe)(e.target.value)} aria-label="Data inicial" /></label>
          <label className="flex items-center gap-1.5 text-xs text-slate-500">até <Input type="date" className="w-auto" value={ate} onChange={(e) => reset(setAte)(e.target.value)} aria-label="Data final" /></label>
        </div>
        {q.isLoading ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div>
          : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
          : !q.data?.data.length ? (
            <EmptyState title={filtrado ? 'Nenhuma venda com esses filtros' : 'Nenhuma venda ainda'} hint={filtrado ? 'Tente ajustar os filtros.' : 'Registre a primeira venda: escolha o cliente, os produtos e a forma de pagamento.'}
              action={!filtrado ? <Button size="sm" onClick={() => nav('/vendas/nova')}><Plus className="size-4" /> Nova venda</Button> : undefined} />
          ) : (
            <>
              <Table>
                <thead><tr><Th>Nº</Th><Th>Cliente</Th><Th>Data</Th><Th className="text-right">Total</Th><Th>Situação</Th></tr></thead>
                <tbody>
                  {q.data.data.map((v) => (
                    <tr key={v.id} className="cursor-pointer hover:bg-slate-50" onClick={() => nav(`/vendas/${v.id}`)}>
                      <Td className="font-mono text-xs"><Link to={`/vendas/${v.id}`} className="font-medium text-slate-900 hover:underline" onClick={(e) => e.stopPropagation()}>{v.numero}</Link></Td>
                      <Td className="font-medium">{v.clienteNome}</Td>
                      <Td className="whitespace-nowrap text-slate-500">{dateTime(v.emitidoEm ?? v.criadoEm)}</Td>
                      <Td className="text-right font-medium tabular-nums">{money(v.totalLiquido)}</Td>
                      <Td><Badge tone={statusVendaTom[v.status]}>{statusVendaLabel[v.status]}</Badge></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
            </>
          )}
      </Card>
    </>
  );
}
