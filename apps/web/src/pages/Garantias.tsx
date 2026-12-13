import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { api, ApiError, qs } from '../lib/api';
import { dataBR } from '../lib/datas';
import { useDebounced } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { money } from '../lib/format';
import { statusGarantiaLabel, statusGarantiaTom } from '../lib/labels';
import type { GarantiaDetalhe, GarantiaResumo, GarantiaVendaInfo, Paged, ResumoGarantias, StatusGarantia, VendaResumo } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Select, Spinner, Table, Td, Textarea, Th, cx } from '../components/ui';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

const PAGE_SIZE = 20;
const ORDEM: StatusGarantia[] = ['ATIVA', 'EM_ANALISE', 'APROVADA', 'EM_CONCERTO', 'NEGADA', 'ENCERRADA', 'DEVOLVIDA'];

/** Abre a garantia de um produto de uma venda concluída. Sem `vendaId`, primeiro escolhe a venda. */
export function AbrirGarantiaModal({ vendaId: vendaInicial, onClose }: { vendaId?: string; onClose(): void }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [vendaId, setVendaId] = useState(vendaInicial ?? '');
  const [busca, setBusca] = useState('');
  const b = useDebounced(busca.trim(), 250);
  const [produtoId, setProdutoId] = useState('');
  const [defeito, setDefeito] = useState('');
  const [erro, setErro] = useState('');

  const vendas = useQuery({
    queryKey: ['picker-vendas', b],
    queryFn: () => api.get<Paged<VendaResumo>>(`/vendas${qs({ status: 'CONCLUIDA', busca: b, pageSize: 8 })}`),
    enabled: !vendaId && b.length >= 1,
  });
  const itens = useQuery({ queryKey: ['garantia-itens', vendaId], queryFn: () => api.get<GarantiaVendaInfo>(`/garantias/venda/${vendaId}/itens`), enabled: !!vendaId });
  const item = itens.data?.itens.find((i) => i.produtoId === produtoId);

  const abrir = useMutation({
    mutationFn: () => api.post<GarantiaDetalhe>('/garantias', { vendaId, produtoId, defeito: defeito.trim() }),
    onSuccess: (g) => { void qc.invalidateQueries({ queryKey: ['garantias'] }); void qc.invalidateQueries({ queryKey: ['resumo-garantias'] }); toast.success(`Garantia ${g.codigo} aberta`); onClose(); nav(`/garantias/${g.id}`); },
    onError: (e) => setErro(e instanceof ApiError ? e.friendly : 'Erro ao abrir a garantia'),
  });

  return (
    <Modal open onClose={onClose} title="Abrir garantia" size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button><Button loading={abrir.isPending} disabled={!vendaId || !item || item.disponiveis < 1 || defeito.trim().length < 5} onClick={() => { setErro(''); abrir.mutate(); }}>Abrir garantia</Button></>}>
      <div className="space-y-4">
        {erro && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}
        {!vendaInicial && (
          <Field label="Venda de origem" required>
            {vendaId && itens.data ? (
              <div className="flex items-center justify-between rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
                <span>Venda <strong>{itens.data.venda.numero}</strong> · {dataBR(itens.data.venda.dataVenda)}</span>
                <button type="button" className="text-xs text-brand-600 hover:underline" onClick={() => { setVendaId(''); setProdutoId(''); }}>Trocar</button>
              </div>
            ) : (
              <div>
                <Input placeholder="Número da venda ou nome do cliente…" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar venda" />
                {b && <ul className="mt-1 max-h-56 overflow-auto rounded-md border border-slate-200 bg-white text-sm shadow-sm">
                  {vendas.isLoading ? <li className="p-3"><Spinner className="size-4" /></li>
                    : !vendas.data?.data.length ? <li className="p-3 text-slate-400">Nenhuma venda concluída encontrada.</li>
                    : vendas.data.data.map((v) => <li key={v.id}><button type="button" className="flex w-full justify-between px-3 py-2 text-left hover:bg-slate-50" onClick={() => setVendaId(v.id)}><span><strong>{v.numero}</strong> · {v.clienteNome}</span><span className="tabular-nums text-slate-500">{money(v.totalLiquido)}</span></button></li>)}
                </ul>}
              </div>
            )}
          </Field>
        )}
        {vendaId && (itens.isLoading ? <Spinner className="size-5" /> : itens.isError ? <ErrorState message={itens.error instanceof ApiError ? itens.error.friendly : 'Falha ao carregar a venda'} /> : (
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Qual produto está com defeito?</p>
            <div className="space-y-2" role="radiogroup" aria-label="Produto">
              {itens.data!.itens.map((i) => {
                const ok = !!i.garantiaMeses && i.disponiveis > 0;
                return (
                  <label key={i.produtoId} className={cx('flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm', produtoId === i.produtoId ? 'border-brand-500 bg-brand-50' : 'border-slate-200', !ok && 'cursor-not-allowed opacity-50')}>
                    <input type="radio" name="produto" disabled={!ok} checked={produtoId === i.produtoId} onChange={() => setProdutoId(i.produtoId)} />
                    <span className="flex-1"><span className="font-medium">{i.descricao}</span> <span className="text-xs text-slate-400">{i.codigo}</span></span>
                    <span className="text-xs text-slate-500">
                      {!i.garantiaMeses ? 'sem prazo de garantia cadastrado' : i.disponiveis < 1 ? 'todas as unidades já têm garantia' : <>garantia até {dataBR(i.validadeAte)} {i.vencida && <Badge tone="red">vencida</Badge>}</>}
                    </span>
                  </label>
                );
              })}
            </div>
            {item?.vencida && <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">O prazo desta garantia já passou. Você pode abrir mesmo assim, mas a aprovação vai exigir autorização de exceção.</p>}
          </div>
        ))}
        <Field label="Defeito relatado" required hint="O que o cliente descreveu: não segura carga, não dá partida, bornes danificados…">
          <Textarea rows={3} value={defeito} onChange={(e) => setDefeito(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

export function GarantiasPage() {
  const { empresaAtiva } = useAuth();
  const nav = useNavigate();
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState('');
  const [andamento, setAndamento] = useState(true);
  const [page, setPage] = useState(1);
  const [abrir, setAbrir] = useState(false);
  const b = useDebounced(busca.trim(), 300);
  const resumo = useQuery({ queryKey: ['resumo-garantias', empresaAtiva], queryFn: () => api.get<ResumoGarantias>('/garantias/resumo') });
  const q = useQuery({
    queryKey: ['garantias', empresaAtiva, b, status, andamento, page],
    queryFn: () => api.get<Paged<GarantiaResumo>>(`/garantias${qs({ busca: b, status, andamento: !status && andamento ? 'true' : undefined, page, pageSize: PAGE_SIZE })}`),
    placeholderData: (prev) => prev,
  });
  const filtrado = !!(b || status);

  return (
    <>
      <PageHeader title="Garantias" subtitle="Defeitos de baterias vendidas: análise, troca, concerto ou devolução"
        actions={<Button onClick={() => setAbrir(true)}><Plus className="size-4" /> Abrir garantia</Button>} />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([['ATIVA', 'Aguardando análise'], ['EM_ANALISE', 'Em análise'], ['APROVADA', 'Aprovadas a resolver'], ['EM_CONCERTO', 'Em concerto']] as const).map(([s, l]) => (
          <button key={s} type="button" onClick={() => { setStatus(status === s ? '' : s); setPage(1); }} className="text-left">
            <Card className={cx('p-4 transition-shadow hover:shadow-md', status === s && 'ring-2 ring-brand-500')}>
              <p className="text-xs text-slate-500">{l}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{resumo.data?.porStatus[s] ?? '…'}</p>
            </Card>
          </button>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-8" placeholder="Buscar por código, cliente, produto ou venda…" value={busca} onChange={(e) => { setBusca(e.target.value); setPage(1); }} aria-label="Buscar" />
          </div>
          <Select className="w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filtrar por situação">
            <option value="">{andamento ? 'Todas em andamento' : 'Todas as situações'}</option>
            {ORDEM.map((s) => <option key={s} value={s}>{statusGarantiaLabel[s]}</option>)}
          </Select>
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={andamento} disabled={!!status} onChange={(e) => { setAndamento(e.target.checked); setPage(1); }} /> Só em andamento</label>
        </div>
        {q.isLoading ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div>
          : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
          : !q.data?.data.length ? (
            <EmptyState title={filtrado ? 'Nenhuma garantia com esses filtros' : 'Nenhuma garantia em andamento'} hint={filtrado ? 'Tente ajustar os filtros.' : 'Quando um cliente trouxer uma bateria com defeito, abra a garantia a partir da venda.'} />
          ) : (
            <>
              <Table>
                <thead><tr><Th>Código</Th><Th>Cliente</Th><Th>Produto</Th><Th>Venda</Th><Th>Garantia até</Th><Th>Situação</Th></tr></thead>
                <tbody>
                  {q.data.data.map((g) => (
                    <tr key={g.id} className="cursor-pointer hover:bg-slate-50" onClick={() => nav(`/garantias/${g.id}`)}>
                      <Td className="font-mono text-xs"><Link to={`/garantias/${g.id}`} className="font-medium text-slate-900 hover:underline" onClick={(e) => e.stopPropagation()}>{g.codigo}</Link></Td>
                      <Td className="font-medium">{g.clienteNome}</Td>
                      <Td>{g.produtoDescricao}<span className="block max-w-xs truncate text-xs text-slate-400">{g.defeito}</span></Td>
                      <Td className="font-mono text-xs">{g.vendaNumero}</Td>
                      <Td className="whitespace-nowrap">{dataBR(g.validadeAte)} {g.foraDoPrazo && <Badge tone="red">vencida</Badge>}</Td>
                      <Td><Badge tone={statusGarantiaTom[g.status]}>{statusGarantiaLabel[g.status]}</Badge></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
            </>
          )}
      </Card>
      {abrir && <AbrirGarantiaModal onClose={() => setAbrir(false)} />}
    </>
  );
}
