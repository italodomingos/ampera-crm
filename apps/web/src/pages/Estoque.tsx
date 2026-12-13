import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Pencil, Plus, Search } from 'lucide-react';
import { api, ApiError, fieldErrors, qs } from '../lib/api';
import { parseDecimal } from '../lib/decimal';
import { dateTime, money, opt, qty } from '../lib/format';
import { useDebounced } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import type { LocalEstoque, Movimentacao, Paged, Produto, Saldo, TipoMov } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Select, Spinner, Table, Tabs, Td, Th } from '../components/ui';
import { Modal } from '../components/Modal';
import { ProductPicker } from '../components/ProductPicker';
import { useToast } from '../components/Toast';

const PAGE_SIZE = 20;
const tipoLabel: Record<TipoMov, string> = { ENTRADA: 'Entrada', SAIDA: 'Saída', AJUSTE: 'Ajuste', DEVOLUCAO: 'Devolução', TRANSFERENCIA: 'Transferência' };
const tipoTom = { ENTRADA: 'green', DEVOLUCAO: 'green', SAIDA: 'red', AJUSTE: 'amber', TRANSFERENCIA: 'blue' } as const;

const useLocais = () => {
  const { empresaAtiva } = useAuth();
  return useQuery({ queryKey: ['locais', empresaAtiva], queryFn: () => api.get<LocalEstoque[]>('/locais-estoque') });
};

/* ------------------------- nova movimentação ------------------------- */
function MovimentacaoForm({ onClose, inicial }: { onClose(): void; inicial?: Pick<Produto, 'id' | 'codigo' | 'descricao'> | null }) {
  const toast = useToast();
  const qc = useQueryClient();
  const locais = useLocais();
  const ativos = (locais.data ?? []).filter((l) => l.ativo);
  const [tipo, setTipo] = useState<TipoMov>('ENTRADA');
  const [prod, setProd] = useState<Pick<Produto, 'id' | 'codigo' | 'descricao'> | null>(inicial ?? null);
  const [localId, setLocalId] = useState('');
  const [destino, setDestino] = useState('');
  const [quantidade, setQuantidade] = useState('');
  const [custo, setCusto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [doc, setDoc] = useState('');
  const [tocado, setTocado] = useState(false);
  const [srvErro, setSrvErro] = useState('');

  const origem = localId || ativos[0]?.id || '';
  const qtdN = parseDecimal(quantidade);
  const erros: Record<string, string> = {};
  if (!prod) erros.produto = 'Escolha o produto';
  if (!origem) erros.local = 'Escolha o local';
  if (qtdN === null || Number(qtdN) === 0) erros.quantidade = 'Informe uma quantidade';
  else if (tipo !== 'AJUSTE' && Number(qtdN) < 0) erros.quantidade = 'Use um valor positivo';
  if (custo && parseDecimal(custo) === null) erros.custo = 'Valor inválido';
  if (tipo === 'AJUSTE' && !motivo.trim()) erros.motivo = 'Ajuste exige motivo';
  if (tipo === 'TRANSFERENCIA') {
    if (!destino) erros.destino = 'Escolha o destino';
    else if (destino === origem) erros.destino = 'Destino igual à origem';
  }
  const e = (k: string) => (tocado ? erros[k] : undefined);

  // saldo atual do produto no local escolhido, para a pessoa saber o que está movendo
  const saldo = useQuery({
    queryKey: ['saldo-atual', prod?.id, origem],
    queryFn: () => api.get<Paged<Saldo>>(`/estoque/saldos${qs({ produtoId: prod!.id, localId: origem })}`),
    enabled: !!prod && !!origem,
  });
  const atual = saldo.data ? saldo.data.data[0] : undefined;

  const m = useMutation({
    mutationFn: () => api.post('/estoque/movimentacoes', {
      tipo, produtoId: prod!.id, localId: origem, localDestinoId: tipo === 'TRANSFERENCIA' ? destino : undefined, quantidade: qtdN,
      custoUnitario: tipo === 'ENTRADA' && custo ? parseDecimal(custo) : undefined, motivo: opt(motivo), documentoOrigem: opt(doc),
    }),
    onSuccess: () => {
      for (const k of ['saldos', 'movs', 'saldo-atual', 'dash-movs']) void qc.invalidateQueries({ queryKey: [k] });
      void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[1]).startsWith('dash') });
      toast.success(`${tipoLabel[tipo]} registrada`);
      onClose();
    },
    onError: (err) => {
      const fe = fieldErrors(err);
      setSrvErro(Object.values(fe)[0] ?? (err instanceof ApiError ? err.friendly : 'Erro ao registrar'));
    },
  });

  function submit(ev: FormEvent) {
    ev.preventDefault();
    setTocado(true);
    setSrvErro('');
    if (Object.keys(erros).length) return;
    m.mutate();
  }

  const dicaQtd = tipo === 'AJUSTE' ? 'Use sinal: -2 baixa, 3 acrescenta' : tipo === 'SAIDA' || tipo === 'TRANSFERENCIA' ? 'Quantidade a retirar' : 'Quantidade a acrescentar';

  return (
    <Modal open onClose={onClose} title="Nova movimentação de estoque" size="md"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" form="mov-form" loading={m.isPending}>Registrar</Button></>}>
      <form id="mov-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        {srvErro && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">{srvErro}</div>}
        <Field label="Tipo de movimentação" className="sm:col-span-2">
          <Select value={tipo} onChange={(ev) => { setTipo(ev.target.value as TipoMov); setSrvErro(''); }}>
            {(Object.keys(tipoLabel) as TipoMov[]).map((t) => <option key={t} value={t}>{tipoLabel[t]}</option>)}
          </Select>
        </Field>
        <Field label="Produto" required error={e('produto')} className="sm:col-span-2"><ProductPicker value={prod} onChange={setProd} error={!!e('produto')} /></Field>
        <Field label={tipo === 'TRANSFERENCIA' ? 'Local de origem' : 'Local'} required error={e('local')}>
          <Select value={origem} onChange={(ev) => setLocalId(ev.target.value)} error={!!e('local')}>
            {ativos.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </Select>
        </Field>
        {tipo === 'TRANSFERENCIA' ? (
          <Field label="Local de destino" required error={e('destino')}>
            <Select value={destino} onChange={(ev) => setDestino(ev.target.value)} error={!!e('destino')}>
              <option value="">Selecione…</option>{ativos.filter((l) => l.id !== origem).map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </Select>
          </Field>
        ) : <div className="self-end pb-2 text-sm text-slate-500">{prod && origem ? (saldo.isLoading ? 'Consultando saldo…' : <>Saldo atual: <strong className="text-slate-800">{qty(atual?.quantidade ?? 0)}</strong></>) : ''}</div>}
        <Field label="Quantidade" required error={e('quantidade')} hint={dicaQtd}>
          <Input inputMode="decimal" value={quantidade} error={!!e('quantidade')} onChange={(ev) => setQuantidade(ev.target.value)} />
        </Field>
        {tipo === 'ENTRADA' ? (
          <Field label="Custo unitário (R$)" error={e('custo')} hint="Opcional — atualiza o custo médio"><Input inputMode="decimal" value={custo} error={!!e('custo')} onChange={(ev) => setCusto(ev.target.value)} /></Field>
        ) : tipo === 'TRANSFERENCIA' ? (
          <div className="self-end pb-2 text-sm text-slate-500">{prod && origem && !saldo.isLoading && <>Saldo na origem: <strong className="text-slate-800">{qty(atual?.quantidade ?? 0)}</strong></>}</div>
        ) : <div />}
        <Field label={tipo === 'AJUSTE' ? 'Motivo' : 'Motivo (opcional)'} required={tipo === 'AJUSTE'} error={e('motivo')}><Input value={motivo} error={!!e('motivo')} onChange={(ev) => setMotivo(ev.target.value)} placeholder={tipo === 'AJUSTE' ? 'Ex.: inventário, quebra' : ''} /></Field>
        <Field label="Documento de origem (opcional)"><Input value={doc} onChange={(ev) => setDoc(ev.target.value)} placeholder="Nº da nota, pedido…" /></Field>
      </form>
    </Modal>
  );
}

/* ------------------------------ abas ------------------------------ */
function SaldosTab({ onMover }: { onMover(p: Pick<Produto, 'id' | 'codigo' | 'descricao'>): void }) {
  const { empresaAtiva } = useAuth();
  const locais = useLocais();
  const [busca, setBusca] = useState('');
  const [localId, setLocalId] = useState('');
  const [page, setPage] = useState(1);
  const b = useDebounced(busca.trim(), 300);
  const q = useQuery({
    queryKey: ['saldos', empresaAtiva, b, localId, page],
    queryFn: () => api.get<Paged<Saldo>>(`/estoque/saldos${qs({ busca: b, localId, page, pageSize: PAGE_SIZE })}`),
    placeholderData: (prev) => prev,
  });
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input className="pl-8" placeholder="Buscar produto…" value={busca} onChange={(e) => { setBusca(e.target.value); setPage(1); }} aria-label="Buscar produto" />
        </div>
        <Select className="w-auto" value={localId} onChange={(e) => { setLocalId(e.target.value); setPage(1); }} aria-label="Filtrar por local">
          <option value="">Todos os locais</option>{locais.data?.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
        </Select>
      </div>
      {q.isLoading ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div>
        : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
        : !q.data?.data.length ? <EmptyState title="Nenhum saldo registrado" hint="Os saldos aparecem aqui depois da primeira entrada de estoque." />
        : (
          <>
            <Table>
              <thead><tr><Th>Código</Th><Th>Produto</Th><Th>Local</Th><Th className="text-right">Quantidade</Th><Th className="text-right">Reservado</Th><Th className="text-right">Disponível</Th><Th className="text-right">Custo médio</Th><Th className="text-right"> </Th></tr></thead>
              <tbody>
                {q.data.data.map((s) => {
                  const disp = Number(s.quantidade) - Number(s.reservado);
                  return (
                    <tr key={`${s.produtoId}-${s.localId}`} className="hover:bg-slate-50">
                      <Td className="font-mono text-xs text-slate-500">{s.codigo}</Td>
                      <Td className="font-medium">{s.descricao}</Td>
                      <Td>{s.local}</Td>
                      <Td className="text-right tabular-nums">{qty(s.quantidade)}</Td>
                      <Td className="text-right tabular-nums text-slate-500">{qty(s.reservado)}</Td>
                      <Td className={`text-right font-medium tabular-nums ${disp <= 0 ? 'text-red-600' : ''}`}>{qty(disp)}</Td>
                      <Td className="text-right tabular-nums text-slate-500">{money(s.custoMedio)}</Td>
                      <Td className="text-right"><Button variant="ghost" size="sm" onClick={() => onMover({ id: s.produtoId, codigo: s.codigo, descricao: s.descricao })}><ArrowLeftRight className="size-3.5" /> Movimentar</Button></Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
          </>
        )}
    </Card>
  );
}

function MovsTab() {
  const { empresaAtiva } = useAuth();
  const locais = useLocais();
  const [localId, setLocalId] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['movs', empresaAtiva, localId, page],
    queryFn: () => api.get<Paged<Movimentacao>>(`/estoque/movimentacoes${qs({ localId, page, pageSize: PAGE_SIZE })}`),
    placeholderData: (prev) => prev,
  });
  return (
    <Card>
      <div className="flex items-center gap-3 border-b border-slate-200 p-3">
        <Select className="w-auto" value={localId} onChange={(e) => { setLocalId(e.target.value); setPage(1); }} aria-label="Filtrar por local">
          <option value="">Todos os locais</option>{locais.data?.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
        </Select>
      </div>
      {q.isLoading ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div>
        : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
        : !q.data?.data.length ? <EmptyState title="Nenhuma movimentação" hint="Use “Nova movimentação” para registrar entradas, saídas e ajustes." />
        : (
          <>
            <Table>
              <thead><tr><Th>Quando</Th><Th>Produto</Th><Th>Local</Th><Th>Tipo</Th><Th className="text-right">Quantidade</Th><Th>Motivo / documento</Th></tr></thead>
              <tbody>
                {q.data.data.map((m) => {
                  const n = Number(m.quantidade);
                  return (
                    <tr key={m.id}>
                      <Td className="whitespace-nowrap text-slate-500">{dateTime(m.criadoEm)}</Td>
                      <Td><span className="font-medium">{m.produtoDescricao}</span> <span className="text-xs text-slate-400">{m.produtoCodigo}</span></Td>
                      <Td>{m.localNome}</Td>
                      <Td><Badge tone={tipoTom[m.tipo]}>{tipoLabel[m.tipo]}</Badge></Td>
                      <Td className={`text-right font-medium tabular-nums ${n < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{n > 0 ? '+' : ''}{qty(m.quantidade)}</Td>
                      <Td className="text-slate-500">{[m.motivo, m.documentoOrigem].filter(Boolean).join(' · ') || '—'}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
          </>
        )}
    </Card>
  );
}

function LocalForm({ local, onClose }: { local: LocalEstoque | null; onClose(): void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [codigo, setCodigo] = useState(local?.codigo ?? '');
  const [nome, setNome] = useState(local?.nome ?? '');
  const [ativo, setAtivo] = useState(local?.ativo ?? true);
  const [srv, setSrv] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: () => (local ? api.patch(`/locais-estoque/${local.id}`, { codigo: codigo.trim(), nome: nome.trim(), ativo }) : api.post('/locais-estoque', { codigo: codigo.trim(), nome: nome.trim(), ativo })),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['locais'] }); toast.success(local ? 'Local atualizado' : 'Local criado'); onClose(); },
    onError: (err) => {
      if (err instanceof ApiError && err.code === 'conflict') setSrv({ codigo: 'Já existe um local com este código' });
      else { setSrv(fieldErrors(err)); if (!(err instanceof ApiError && err.status === 422)) toast.error(err instanceof ApiError ? err.friendly : 'Erro ao salvar'); }
    },
  });
  return (
    <Modal open onClose={onClose} title={local ? 'Editar local' : 'Novo local de estoque'} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" form="local-form" loading={m.isPending} disabled={!codigo.trim() || nome.trim().length < 2}>Salvar</Button></>}>
      <form id="local-form" className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <Field label="Código" required error={srv.codigo}><Input value={codigo} error={!!srv.codigo} onChange={(e) => { setCodigo(e.target.value); setSrv({}); }} placeholder="LOJA" /></Field>
        <Field label="Nome" required error={srv.nome}><Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Loja principal" /></Field>
        {local && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} /> Local ativo</label>}
      </form>
    </Modal>
  );
}

function LocaisTab() {
  const q = useLocais();
  const [form, setForm] = useState<{ local: LocalEstoque | null } | null>(null);
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-slate-200 p-3">
        <p className="text-sm text-slate-500">Depósitos, lojas e demais pontos onde o estoque fica guardado.</p>
        <Button size="sm" onClick={() => setForm({ local: null })}><Plus className="size-4" /> Novo local</Button>
      </div>
      {q.isLoading ? <div className="grid place-items-center py-12"><Spinner className="size-7" /></div>
        : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
        : !q.data?.length ? <EmptyState title="Nenhum local cadastrado" hint="Crie ao menos um local antes de registrar movimentações." action={<Button size="sm" onClick={() => setForm({ local: null })}><Plus className="size-4" /> Novo local</Button>} />
        : (
          <Table>
            <thead><tr><Th>Código</Th><Th>Nome</Th><Th>Situação</Th><Th className="text-right">Ações</Th></tr></thead>
            <tbody>
              {q.data.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <Td className="font-mono text-xs">{l.codigo}</Td><Td className="font-medium">{l.nome}</Td>
                  <Td><Badge tone={l.ativo ? 'green' : 'slate'}>{l.ativo ? 'Ativo' : 'Inativo'}</Badge></Td>
                  <Td className="text-right"><Button variant="ghost" size="sm" onClick={() => setForm({ local: l })} aria-label={`Editar ${l.nome}`}><Pencil className="size-3.5" /></Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      {form && <LocalForm local={form.local} onClose={() => setForm(null)} />}
    </Card>
  );
}

/* ------------------------------ página ------------------------------ */
export function EstoquePage() {
  type Aba = 'saldos' | 'movs' | 'locais';
  const [aba, setAba] = useState<Aba>('saldos');
  const [mov, setMov] = useState<{ produto: Pick<Produto, 'id' | 'codigo' | 'descricao'> | null } | null>(null);
  return (
    <>
      <PageHeader title="Estoque" subtitle="Saldos, movimentações e locais"
        actions={<Button onClick={() => setMov({ produto: null })}><ArrowLeftRight className="size-4" /> Nova movimentação</Button>} />
      <Tabs<Aba> value={aba} onChange={setAba} items={[{ id: 'saldos', label: 'Saldos' }, { id: 'movs', label: 'Movimentações' }, { id: 'locais', label: 'Locais' }]} />
      {aba === 'saldos' && <SaldosTab onMover={(p) => setMov({ produto: p })} />}
      {aba === 'movs' && <MovsTab />}
      {aba === 'locais' && <LocaisTab />}
      {mov && <MovimentacaoForm inicial={mov.produto} onClose={() => setMov(null)} />}
    </>
  );
}
