import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { api, ApiError, qs } from '../lib/api';
import { dateTime, money } from '../lib/format';
import { useDebounced } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { statusCompraLabel, statusCompraTom } from '../lib/labels';
import type { CompraResumo, Paged } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Select, Spinner, Table, Td, Th } from '../components/ui';

const PAGE_SIZE = 20;

export function ComprasPage() {
  const { empresaAtiva } = useAuth();
  const nav = useNavigate();
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const b = useDebounced(busca.trim(), 300);
  const q = useQuery({
    queryKey: ['compras', empresaAtiva, b, status, page],
    queryFn: () => api.get<Paged<CompraResumo>>(`/compras${qs({ busca: b, status, page, pageSize: PAGE_SIZE })}`),
    placeholderData: (prev) => prev,
  });
  const filtrado = !!(b || status);

  return (
    <>
      <PageHeader title="Compras" subtitle="Ordens de compra, recebimento de mercadoria e contas a pagar"
        actions={<Button onClick={() => nav('/compras/nova')}><Plus className="size-4" /> Nova compra</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-8" placeholder="Buscar por número ou fornecedor…" value={busca} onChange={(e) => { setBusca(e.target.value); setPage(1); }} aria-label="Buscar" />
          </div>
          <Select className="w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filtrar por situação">
            <option value="">Todas as situações</option><option value="ABERTA">Abertas</option><option value="PARCIAL">Recebidas em parte</option><option value="RECEBIDA">Recebidas</option><option value="CANCELADA">Canceladas</option>
          </Select>
        </div>
        {q.isLoading ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div>
          : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
          : !q.data?.data.length ? (
            <EmptyState title={filtrado ? 'Nenhuma compra com esses filtros' : 'Nenhuma compra ainda'} hint={filtrado ? 'Tente ajustar os filtros.' : 'Registre a ordem de compra com o fornecedor e os produtos; ao receber a mercadoria o estoque é atualizado.'}
              action={!filtrado ? <Button size="sm" onClick={() => nav('/compras/nova')}><Plus className="size-4" /> Nova compra</Button> : undefined} />
          ) : (
            <>
              <Table>
                <thead><tr><Th>Nº</Th><Th>Fornecedor</Th><Th>Data</Th><Th className="text-right">Total</Th><Th>Situação</Th></tr></thead>
                <tbody>
                  {q.data.data.map((c) => (
                    <tr key={c.id} className="cursor-pointer hover:bg-slate-50" onClick={() => nav(`/compras/${c.id}`)}>
                      <Td className="font-mono text-xs"><Link to={`/compras/${c.id}`} className="font-medium text-slate-900 hover:underline" onClick={(e) => e.stopPropagation()}>{c.numero}</Link></Td>
                      <Td className="font-medium">{c.fornecedorNome}</Td>
                      <Td className="whitespace-nowrap text-slate-500">{dateTime(c.criadaEm)}</Td>
                      <Td className="text-right font-medium tabular-nums">{money(c.totalValor)}</Td>
                      <Td><Badge tone={statusCompraTom[c.status]}>{statusCompraLabel[c.status]}</Badge></Td>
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
