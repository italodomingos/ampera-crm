import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { api, ApiError, fieldErrors, qs } from '../lib/api';
import { fromUnits, parseUnits, toApi, toUnits } from '../lib/dinheiro';
import { dataBR, hojeISO } from '../lib/datas';
import { money } from '../lib/format';
import { useDebounced } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import { formaLabel, statusTituloLabel, statusTituloTom } from '../lib/labels';
import type { Paged, ResumoReceber, TituloLista } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Select, Spinner, Table, Td, Th, cx } from '../components/ui';
import { ConfirmModal, Modal } from '../components/Modal';
import { PessoaPicker, type PessoaRef } from '../components/PessoaPicker';
import { useToast } from '../components/Toast';

const PAGE_SIZE = 20;
const FORMAS_BAIXA = ['PIX', 'DINHEIRO', 'DEBITO', 'CREDITO', 'BOLETO', 'CHEQUE', 'TRANSFERENCIA'];
const saldoDe = (t: TituloLista) => toUnits(t.valor) - toUnits(t.pagoValor ?? '0');

function invalidar(qc: ReturnType<typeof useQueryClient>) {
  for (const k of ['contas-receber', 'resumo-receber', 'venda']) void qc.invalidateQueries({ queryKey: [k] });
}

function BaixaModal({ titulo, onClose }: { titulo: TituloLista; onClose(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const saldo = saldoDe(titulo);
  const [valor, setValor] = useState(fromUnits(saldo).replace('.', ',').replace(/,?0+$/, '') || '0');
  const [forma, setForma] = useState('PIX');
  const [erro, setErro] = useState('');
  const v = parseUnits(valor);
  const invalido = v === null || v <= 0n || v > saldo;
  const m = useMutation({
    mutationFn: () => api.post(`/contas-receber/${titulo.id}/baixar`, { valor: toApi(v!), formaPagamento: forma }),
    onSuccess: () => { invalidar(qc); toast.success(v === saldo ? 'Título quitado' : 'Recebimento parcial registrado'); onClose(); },
    onError: (e) => setErro(e instanceof ApiError ? e.friendly : 'Erro ao registrar o recebimento'),
  });
  return (
    <Modal open onClose={onClose} title={`Receber — título ${titulo.numero}`} size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={m.isPending} disabled={invalido} onClick={() => { setErro(''); m.mutate(); }}>Confirmar recebimento</Button></>}>
      <div className="space-y-4">
        {erro && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}
        <p className="text-sm text-slate-600"><strong>{titulo.devedorNome}</strong><br />{titulo.titulo} · vence {dataBR(titulo.vencimento)}<br />Saldo em aberto: <strong>{money(fromUnits(saldo))}</strong></p>
        <Field label="Valor recebido (R$)" error={v !== null && v > saldo ? 'Maior que o saldo do título' : undefined} hint="Informe menos que o saldo para um recebimento parcial">
          <Input inputMode="decimal" value={valor} error={invalido && valor !== ''} onChange={(e) => setValor(e.target.value)} />
        </Field>
        <Field label="Forma de recebimento"><Select value={forma} onChange={(e) => setForma(e.target.value)}>{FORMAS_BAIXA.map((f) => <option key={f} value={f}>{formaLabel[f]}</option>)}</Select></Field>
      </div>
    </Modal>
  );
}

function NovoTitulo({ onClose }: { onClose(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [devedor, setDevedor] = useState<PessoaRef | null>(null);
  const [titulo, setTitulo] = useState('');
  const [valor, setValor] = useState('');
  const [venc, setVenc] = useState(hojeISO(30));
  const [tentou, setTentou] = useState(false);
  const [srv, setSrv] = useState<Record<string, string>>({});
  const v = parseUnits(valor);
  const erros: Record<string, string> = {};
  if (!devedor) erros.devedor = 'Escolha o cliente';
  if (titulo.trim().length < 2) erros.titulo = 'Descreva o título';
  if (v === null || v <= 0n) erros.valor = 'Informe um valor maior que zero';
  if (!venc) erros.vencimento = 'Informe o vencimento';
  const msg = (k: string) => (tentou ? erros[k] : undefined) ?? srv[k];
  const m = useMutation({
    mutationFn: () => api.post('/contas-receber', { devedorId: devedor!.id, titulo: titulo.trim(), valor: toApi(v!), vencimento: venc }),
    onSuccess: () => { invalidar(qc); toast.success('Título criado'); onClose(); },
    onError: (e) => { const fe = fieldErrors(e); setSrv(fe); if (!Object.keys(fe).length) toast.error(e instanceof ApiError ? e.friendly : 'Erro ao criar o título'); },
  });
  return (
    <Modal open onClose={onClose} title="Novo título a receber" size="md"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" form="titulo-form" loading={m.isPending}>Criar título</Button></>}>
      <form id="titulo-form" className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); setTentou(true); if (!Object.keys(erros).length) m.mutate(); }}>
        <Field label="Cliente" required error={msg('devedor')} className="sm:col-span-2"><PessoaPicker value={devedor} onChange={setDevedor} error={!!msg('devedor')} /></Field>
        <Field label="Descrição" required error={msg('titulo')} className="sm:col-span-2"><Input value={titulo} error={!!msg('titulo')} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Serviço de instalação" /></Field>
        <Field label="Valor (R$)" required error={msg('valor')}><Input inputMode="decimal" value={valor} error={!!msg('valor')} onChange={(e) => setValor(e.target.value)} /></Field>
        <Field label="Vencimento" required error={msg('vencimento')}><Input type="date" value={venc} error={!!msg('vencimento')} onChange={(e) => setVenc(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

function Resumo({ r, onVencidas, vencidasAtivo }: { r?: ResumoReceber; onVencidas(): void; vencidasAtivo: boolean }) {
  const card = (label: string, v: string | undefined, tom: string, extra?: React.ReactNode) => (
    <Card className="p-4"><p className="text-xs text-slate-500">{label}</p><p className={cx('mt-1 text-2xl font-semibold tabular-nums', tom)}>{v === undefined ? '…' : money(v)}</p>{extra}</Card>
  );
  return (
    <div className="mb-5 grid gap-4 sm:grid-cols-3">
      {card('Total em aberto', r?.emAberto, '')}
      {card('Vencido', r?.vencido, Number(r?.vencido) > 0 ? 'text-red-600' : '', r && r.qtdVencidos > 0 && (
        <button onClick={onVencidas} className="mt-1 text-xs font-medium text-brand-600 hover:underline">{vencidasAtivo ? 'Mostrar todos' : `Ver ${r.qtdVencidos} vencido${r.qtdVencidos > 1 ? 's' : ''}`}</button>))}
      {card('Vence nos próximos 7 dias', r?.vence7dias, '')}
    </div>
  );
}

export function ContasReceberPage() {
  const { empresaAtiva } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState('ABERTO');
  const [vencidas, setVencidas] = useState(false);
  const [page, setPage] = useState(1);
  const [baixa, setBaixa] = useState<TituloLista | null>(null);
  const [novo, setNovo] = useState(false);
  const [acao, setAcao] = useState<{ t: TituloLista; tipo: 'estornar' | 'cancelar' } | null>(null);
  const b = useDebounced(busca.trim(), 300);

  const resumo = useQuery({ queryKey: ['resumo-receber', empresaAtiva], queryFn: () => api.get<ResumoReceber>('/contas-receber/resumo') });
  const q = useQuery({
    queryKey: ['contas-receber', empresaAtiva, b, status, vencidas, page],
    queryFn: () => api.get<Paged<TituloLista>>(`/contas-receber${qs({ busca: b, status: vencidas ? undefined : status, vencidas: vencidas ? 'true' : undefined, page, pageSize: PAGE_SIZE })}`),
    placeholderData: (prev) => prev,
  });
  const exec = useMutation({
    mutationFn: ({ t, tipo }: { t: TituloLista; tipo: 'estornar' | 'cancelar' }) => api.post(`/contas-receber/${t.id}/${tipo}`),
    onSuccess: (_d, v) => { invalidar(qc); toast.success(v.tipo === 'estornar' ? 'Recebimento estornado' : 'Título cancelado'); setAcao(null); },
    onError: (e) => { setAcao(null); toast.error(e instanceof ApiError ? e.friendly : 'Erro'); },
  });

  return (
    <>
      <PageHeader title="Contas a receber" subtitle="Títulos gerados pelas vendas a prazo e lançamentos avulsos"
        actions={<Button onClick={() => setNovo(true)}><Plus className="size-4" /> Novo título</Button>} />
      <Resumo r={resumo.data} vencidasAtivo={vencidas} onVencidas={() => { setVencidas((v) => !v); setPage(1); }} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-8" placeholder="Buscar por cliente, número ou descrição…" value={busca} onChange={(e) => { setBusca(e.target.value); setPage(1); }} aria-label="Buscar" />
          </div>
          <Select className="w-auto" value={vencidas ? 'VENCIDAS' : status} onChange={(e) => { const v = e.target.value; setVencidas(v === 'VENCIDAS'); if (v !== 'VENCIDAS') setStatus(v); setPage(1); }} aria-label="Filtrar por situação">
            <option value="ABERTO">Em aberto</option><option value="VENCIDAS">Somente vencidos</option><option value="PAGO">Pagos</option><option value="CANCELADO">Cancelados</option><option value="">Todos</option>
          </Select>
        </div>
        {q.isLoading ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div>
          : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
          : !q.data?.data.length ? <EmptyState title="Nenhum título encontrado" hint="Os títulos aparecem aqui quando uma venda é finalizada com pagamento a prazo, ou ao criar um título avulso." />
          : (
            <>
              <Table>
                <thead><tr><Th>Nº</Th><Th>Cliente</Th><Th>Descrição</Th><Th>Vencimento</Th><Th className="text-right">Valor</Th><Th className="text-right">Saldo</Th><Th>Situação</Th><Th className="text-right">Ações</Th></tr></thead>
                <tbody>
                  {q.data.data.map((t) => {
                    const saldo = saldoDe(t);
                    return (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <Td className="font-mono text-xs">{t.numero}</Td>
                        <Td className="font-medium">{t.devedorNome}</Td>
                        <Td className="text-slate-600">{t.origem === 'VENDA' && t.origemRef ? <Link to={`/vendas/${t.origemRef}`} className="hover:underline">{t.titulo}</Link> : t.titulo}</Td>
                        <Td className={cx('whitespace-nowrap', t.vencido && 'font-medium text-red-600')}>{dataBR(t.vencimento)}{t.vencido && <span className="ml-1.5 text-xs">vencido</span>}</Td>
                        <Td className="text-right tabular-nums">{money(t.valor)}</Td>
                        <Td className="text-right font-medium tabular-nums">{t.status === 'ABERTO' ? money(fromUnits(saldo)) : '—'}</Td>
                        <Td><Badge tone={t.vencido ? 'red' : statusTituloTom[t.status]}>{t.vencido ? 'Vencido' : statusTituloLabel[t.status]}</Badge></Td>
                        <Td className="text-right">
                          <div className="inline-flex gap-1">
                            {t.status === 'ABERTO' && <Button variant="secondary" size="sm" onClick={() => setBaixa(t)}>Receber</Button>}
                            {toUnits(t.pagoValor ?? '0') > 0n && t.status !== 'CANCELADO' && <Button variant="ghost" size="sm" onClick={() => setAcao({ t, tipo: 'estornar' })}>Estornar</Button>}
                            {t.status === 'ABERTO' && toUnits(t.pagoValor ?? '0') === 0n && <Button variant="ghost" size="sm" onClick={() => setAcao({ t, tipo: 'cancelar' })}>Cancelar</Button>}
                          </div>
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
            </>
          )}
      </Card>
      {baixa && <BaixaModal titulo={baixa} onClose={() => setBaixa(null)} />}
      {novo && <NovoTitulo onClose={() => setNovo(false)} />}
      <ConfirmModal open={!!acao} danger title={acao?.tipo === 'estornar' ? 'Estornar recebimento' : 'Cancelar título'} confirmLabel={acao?.tipo === 'estornar' ? 'Estornar' : 'Cancelar título'} loading={exec.isPending}
        message={acao?.tipo === 'estornar' ? <>Desfazer os recebimentos do título <strong>{acao?.t.numero}</strong>? Ele volta a ficar em aberto pelo valor total.</> : <>Cancelar o título <strong>{acao?.t.numero}</strong> de {acao?.t.devedorNome}?</>}
        onClose={() => setAcao(null)} onConfirm={() => acao && exec.mutate(acao)} />
    </>
  );
}
