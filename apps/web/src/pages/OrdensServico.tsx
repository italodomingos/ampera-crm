import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { api, ApiError, fieldErrors, qs } from '../lib/api';
import { dataBR } from '../lib/datas';
import { money } from '../lib/format';
import { parseUnits, toApi } from '../lib/dinheiro';
import { useDebounced } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { prioridadeLabel, prioridadeTom, statusOSLabel, statusOSTom } from '../lib/labels';
import type { OrdemServico, Paged, StatusOS } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Select, Spinner, Table, Td, Textarea, Th } from '../components/ui';
import { Modal } from '../components/Modal';
import { PessoaPicker, type PessoaRef } from '../components/PessoaPicker';
import { useToast } from '../components/Toast';

const PAGE_SIZE = 20;
const ACAO: Record<StatusOS, string> = { ABERTA: 'Reabrir', EM_ATENDIMENTO: 'Iniciar atendimento', AGUARDANDO_PECA: 'Aguardar peça', CONCLUIDA: 'Concluir', CANCELADA: 'Cancelar' };

function NovaOSModal({ onClose }: { onClose(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [cliente, setCliente] = useState<PessoaRef | null>(null);
  const [descricao, setDescricao] = useState('');
  const [prioridade, setPrioridade] = useState('NORMAL');
  const [tecnico, setTecnico] = useState('');
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState('');
  const criar = useMutation({
    mutationFn: () => api.post<OrdemServico>('/ordens-servico', { clienteId: cliente!.id, descricao: descricao.trim(), prioridade, tecnico: tecnico.trim() || undefined }),
    onSuccess: (o) => { void qc.invalidateQueries({ queryKey: ['ordens-servico'] }); toast.success(`Ordem ${o.numero} criada`); onClose(); },
    onError: (e) => { setErros(fieldErrors(e)); setErro(e instanceof ApiError ? e.friendly : 'Erro ao criar'); },
  });
  return (
    <Modal open onClose={onClose} title="Nova ordem de serviço"
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button><Button loading={criar.isPending} disabled={!cliente || descricao.trim().length < 5} onClick={() => { setErro(''); setErros({}); criar.mutate(); }}>Criar ordem</Button></>}>
      <div className="space-y-4">
        {erro && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}
        <Field label="Cliente" required><PessoaPicker value={cliente} onChange={setCliente} /></Field>
        <Field label="Serviço a executar" required error={erros.descricao}><Textarea rows={3} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: teste de carga, limpeza de bornes e recarga" /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Técnico"><Input value={tecnico} onChange={(e) => setTecnico(e.target.value)} /></Field>
          <Field label="Prioridade"><Select value={prioridade} onChange={(e) => setPrioridade(e.target.value)} aria-label="Prioridade"><option value="BAIXA">Baixa</option><option value="NORMAL">Normal</option><option value="ALTA">Alta</option><option value="URGENTE">Urgente</option></Select></Field>
        </div>
      </div>
    </Modal>
  );
}

function MudarStatusModal({ os, para, onClose }: { os: OrdemServico; para: StatusOS; onClose(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [custo, setCusto] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const c = custo.trim() ? parseUnits(custo) : null;
  const custoRuim = custo.trim() !== '' && (c === null || c < 0n);
  const m = useMutation({
    mutationFn: () => api.post(`/ordens-servico/${os.id}/status`, { status: para, custo: c !== null ? toApi(c) : undefined, obs: obs.trim() || undefined }),
    onSuccess: () => { for (const k of ['ordens-servico', 'garantia', 'garantias', 'resumo-garantias']) void qc.invalidateQueries({ queryKey: [k] }); toast.success(para === 'CONCLUIDA' && os.garantiaCodigo ? `Ordem concluída — garantia ${os.garantiaCodigo} encerrada` : `Ordem ${os.numero}: ${statusOSLabel[para].toLowerCase()}`); onClose(); },
    onError: (e) => setErro(e instanceof ApiError ? e.friendly : 'Erro ao atualizar'),
  });
  return (
    <Modal open onClose={onClose} title={`${ACAO[para]} — ordem ${os.numero}`} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button><Button variant={para === 'CANCELADA' ? 'danger' : 'primary'} loading={m.isPending} disabled={custoRuim} onClick={() => { setErro(''); m.mutate(); }}>{ACAO[para]}</Button></>}>
      <div className="space-y-4">
        {erro && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}
        {para === 'CONCLUIDA' && <Field label="Custo do serviço (R$)" error={custoRuim ? 'Valor inválido' : undefined}><Input inputMode="decimal" value={custo} error={custoRuim} onChange={(e) => setCusto(e.target.value)} /></Field>}
        {para === 'CANCELADA' && os.garantiaCodigo && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Esta ordem é da garantia {os.garantiaCodigo}. Cancelar devolve a garantia para <strong>aprovada</strong>, e você escolhe outro desfecho (troca ou novo concerto).</p>}
        <Field label="Observação"><Input value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function OrdensServicoPage() {
  const { empresaAtiva } = useAuth();
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState('');
  const [andamento, setAndamento] = useState(true);
  const [page, setPage] = useState(1);
  const [nova, setNova] = useState(false);
  const [mudar, setMudar] = useState<{ os: OrdemServico; para: StatusOS } | null>(null);
  const b = useDebounced(busca.trim(), 300);
  const q = useQuery({
    queryKey: ['ordens-servico', empresaAtiva, b, status, andamento, page],
    queryFn: () => api.get<Paged<OrdemServico>>(`/ordens-servico${qs({ busca: b, status, andamento: !status && andamento ? 'true' : undefined, page, pageSize: PAGE_SIZE })}`),
    placeholderData: (prev) => prev,
  });
  const filtrado = !!(b || status);
  return (
    <>
      <PageHeader title="Ordens de serviço" subtitle="Concertos e serviços de assistência técnica, dentro ou fora da garantia"
        actions={<Button onClick={() => setNova(true)}><Plus className="size-4" /> Nova ordem</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-8" placeholder="Buscar por número, cliente ou serviço…" value={busca} onChange={(e) => { setBusca(e.target.value); setPage(1); }} aria-label="Buscar" />
          </div>
          <Select className="w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filtrar por situação">
            <option value="">{andamento ? 'Todas em andamento' : 'Todas as situações'}</option>
            {(Object.keys(statusOSLabel) as StatusOS[]).map((s) => <option key={s} value={s}>{statusOSLabel[s]}</option>)}
          </Select>
          <label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={andamento} disabled={!!status} onChange={(e) => { setAndamento(e.target.checked); setPage(1); }} /> Só em andamento</label>
        </div>
        {q.isLoading ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div>
          : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
          : !q.data?.data.length ? <EmptyState title={filtrado ? 'Nenhuma ordem com esses filtros' : 'Nenhuma ordem em andamento'} hint={filtrado ? 'Tente ajustar os filtros.' : 'As ordens de concerto de garantia aparecem aqui automaticamente.'} />
          : (
            <>
              <Table>
                <thead><tr><Th>Nº</Th><Th>Cliente</Th><Th>Serviço</Th><Th>Prioridade</Th><Th>Situação</Th><Th className="text-right">Custo</Th><Th className="text-right">Ações</Th></tr></thead>
                <tbody>
                  {q.data.data.map((o) => (
                    <tr key={o.id}>
                      <Td className="font-mono text-xs font-medium">{o.numero}</Td>
                      <Td className="font-medium">{o.clienteNome}<span className="block text-xs text-slate-400">{dataBR(o.dataAbertura)}{o.tecnico ? ` · ${o.tecnico}` : ''}</span></Td>
                      <Td><span className="block max-w-sm truncate">{o.descricao}</span>{o.garantiaCodigo && <Link to={`/garantias/${o.garantiaId}`} className="text-xs text-brand-600 hover:underline">Garantia {o.garantiaCodigo}</Link>}</Td>
                      <Td><Badge tone={prioridadeTom[o.prioridade]}>{prioridadeLabel[o.prioridade]}</Badge></Td>
                      <Td><Badge tone={statusOSTom[o.status]}>{statusOSLabel[o.status]}</Badge></Td>
                      <Td className="text-right tabular-nums">{o.custo ? money(o.custo) : '—'}</Td>
                      <Td className="text-right"><div className="flex justify-end gap-1">{o.proximos.map((s) => <Button key={s} size="sm" variant={s === 'CANCELADA' ? 'ghost' : 'secondary'} onClick={() => setMudar({ os: o, para: s })}>{ACAO[s]}</Button>)}</div></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
            </>
          )}
      </Card>
      {nova && <NovaOSModal onClose={() => setNova(false)} />}
      {mudar && <MudarStatusModal os={mudar.os} para={mudar.para} onClose={() => setMudar(null)} />}
    </>
  );
}
