import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ShieldCheck, ArrowLeft, CheckCircle2, Pencil, XCircle } from 'lucide-react';
import { api, ApiError, fieldErrors } from '../lib/api';
import { toUnits } from '../lib/dinheiro';
import { dataBR } from '../lib/datas';
import { formatDocumento } from '../lib/documento';
import { dateTime, money, qty } from '../lib/format';
import { formaLabel, statusTituloLabel, statusTituloTom, statusVendaLabel, statusVendaTom } from '../lib/labels';
import type { VendaDetalhe } from '../lib/types';
import { AbrirGarantiaModal } from './Garantias';
import { Badge, Button, Card, ErrorState, Spinner, Table, Td, Th } from '../components/ui';
import { PagamentosEditor, pagamentosFecham, paraApi, type Pag } from '../components/PagamentosEditor';
import { ConfirmModal, Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

/** Janela de finalização: monta os pagamentos até zerar o restante; só então libera o botão. */
export function FinalizarModal({ venda, onClose }: { venda: VendaDetalhe; onClose(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const total = toUnits(venda.totalLiquido);
  const [pags, setPags] = useState<Pag[]>([]);
  const [erro, setErro] = useState('');

  const fin = useMutation({
    mutationFn: () => api.post<VendaDetalhe>(`/vendas/${venda.id}/finalizar`, { pagamentos: paraApi(pags) }),
    onSuccess: () => {
      for (const k of ['venda', 'vendas', 'saldos', 'movs', 'saldo-atual', 'contas-receber', 'resumo-receber']) void qc.invalidateQueries({ queryKey: [k] });
      void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[1]).startsWith('dash') });
      toast.success(`Venda ${venda.numero} concluída`);
      onClose();
    },
    onError: (e) => setErro(Object.values(fieldErrors(e))[0] ?? (e instanceof ApiError ? e.friendly : 'Erro ao finalizar a venda')),
  });

  return (
    <Modal open onClose={onClose} title={`Finalizar venda ${venda.numero}`} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button><Button onClick={() => { setErro(''); fin.mutate(); }} loading={fin.isPending} disabled={!pagamentosFecham(total, pags)}>Concluir venda</Button></>}>
      <div className="space-y-5">
        {erro && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}
        <PagamentosEditor total={total} pags={pags} setPags={setPags} rotuloTotal="Total da venda" agora="Receber" />
      </div>
    </Modal>
  );
}

export function VendaDetalhePage() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [finalizar, setFinalizar] = useState(false);
  const [garantia, setGarantia] = useState(false);
  const [cancelar, setCancelar] = useState(false);
  const q = useQuery({ queryKey: ['venda', id], queryFn: () => api.get<VendaDetalhe>(`/vendas/${id}`) });
  const canc = useMutation({
    mutationFn: () => api.post<VendaDetalhe>(`/vendas/${id}/cancelar`),
    onSuccess: () => {
      for (const k of ['venda', 'vendas', 'saldos', 'movs', 'contas-receber', 'resumo-receber']) void qc.invalidateQueries({ queryKey: [k] });
      toast.success('Venda cancelada');
      setCancelar(false);
    },
    onError: (e) => { setCancelar(false); toast.error(e instanceof ApiError ? e.friendly : 'Erro ao cancelar'); },
  });

  if (q.isLoading) return <div className="grid place-items-center py-24"><Spinner className="size-8" /></div>;
  if (q.isError || !q.data) return <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Venda não encontrada'} onRetry={() => nav('/vendas')} />;
  const v = q.data;

  return (
    <>
      <Link to="/vendas" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="size-4" /> Vendas</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3"><h1 className="text-xl font-semibold tracking-tight">Venda {v.numero}</h1><Badge tone={statusVendaTom[v.status]}>{statusVendaLabel[v.status]}</Badge></div>
          <p className="mt-1 text-sm text-slate-500">{v.clienteNome} · {formatDocumento(v.clienteDocumento)} · {dateTime(v.emitidoEm ?? v.criadoEm)}{v.localNome ? ` · saída: ${v.localNome}` : ''}</p>
        </div>
        <div className="flex gap-2">
          {v.status === 'ABERTA' && <>
            <Button variant="secondary" onClick={() => nav(`/vendas/${v.id}/editar`)}><Pencil className="size-4" /> Editar</Button>
            <Button variant="secondary" onClick={() => setCancelar(true)}><XCircle className="size-4" /> Cancelar</Button>
            <Button onClick={() => setFinalizar(true)}><CheckCircle2 className="size-4" /> Finalizar venda</Button>
          </>}
          {v.status === 'CONCLUIDA' && <Button variant="secondary" onClick={() => setGarantia(true)}><ShieldCheck className="size-4" /> Abrir garantia</Button>}
          {v.status === 'CONCLUIDA' && <Button variant="secondary" onClick={() => setCancelar(true)}><XCircle className="size-4" /> Cancelar venda</Button>}
        </div>
      </div>

      <Card>
        <Table>
          <thead><tr><Th>Produto</Th><Th className="text-right">Qtd.</Th><Th className="text-right">Preço unit.</Th><Th className="text-right">Desconto</Th><Th className="text-right">Subtotal</Th></tr></thead>
          <tbody>
            {v.itens.map((i) => (
              <tr key={i.id}>
                <Td><span className="font-medium">{i.descricao}</span> <span className="text-xs text-slate-400">{i.codigo}</span></Td>
                <Td className="text-right tabular-nums">{qty(i.quantidade)} {i.unidade}</Td>
                <Td className="text-right tabular-nums">{money(i.precoUnitario)}</Td>
                <Td className="text-right tabular-nums text-slate-500">{Number(i.desconto) ? money(i.desconto) : '—'}</Td>
                <Td className="text-right font-medium tabular-nums">{money(i.subtotal)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <dl className="ml-auto w-72 space-y-1.5 p-4 text-sm">
          <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd className="tabular-nums">{money(v.totalBruto)}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">Descontos</dt><dd className="tabular-nums">− {money(v.totalDesconto)}</dd></div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(v.totalLiquido)}</dd></div>
        </dl>
        {(v.obs || v.condicaoPagamento) && <div className="border-t border-slate-200 px-4 py-3 text-sm text-slate-600">{[v.condicaoPagamento && `Condição: ${v.condicaoPagamento}`, v.obs].filter(Boolean).join(' · ')}</div>}
      </Card>

      {v.pagamentos.length > 0 && (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Card>
            <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">Pagamentos</h2>
            <Table><thead><tr><Th>Forma</Th><Th>Vencimento</Th><Th className="text-right">Valor</Th></tr></thead>
              <tbody>{v.pagamentos.map((p) => <tr key={p.id}><Td>{formaLabel[p.forma] ?? p.forma}</Td><Td className="text-slate-500">{p.vencimento ? dataBR(p.vencimento) : 'à vista'}</Td><Td className="text-right tabular-nums">{money(p.valor)}</Td></tr>)}</tbody></Table>
          </Card>
          {v.titulos.length > 0 && (
            <Card>
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><h2 className="text-sm font-semibold">Contas a receber geradas</h2><Link to="/contas-receber" className="text-xs font-medium text-brand-600 hover:underline">Ver todas</Link></div>
              <Table><thead><tr><Th>Título</Th><Th>Vencimento</Th><Th className="text-right">Valor</Th><Th>Situação</Th></tr></thead>
                <tbody>{v.titulos.map((t) => <tr key={t.id}><Td className="font-mono text-xs">{t.numero}</Td><Td>{dataBR(t.vencimento)}</Td><Td className="text-right tabular-nums">{money(t.valor)}</Td><Td><Badge tone={statusTituloTom[t.status]}>{statusTituloLabel[t.status]}</Badge></Td></tr>)}</tbody></Table>
            </Card>
          )}
        </div>
      )}

      {garantia && <AbrirGarantiaModal vendaId={v.id} onClose={() => setGarantia(false)} />}
      {finalizar && <FinalizarModal venda={v} onClose={() => setFinalizar(false)} />}
      <ConfirmModal open={cancelar} danger title={v.status === 'CONCLUIDA' ? 'Cancelar venda concluída' : 'Cancelar venda'} confirmLabel="Cancelar venda" loading={canc.isPending}
        message={v.status === 'CONCLUIDA' ? <>A venda <strong>{v.numero}</strong> será cancelada: os produtos <strong>voltam ao estoque</strong> e os títulos em aberto são cancelados. Se já houve recebimento, ele precisa ser estornado antes.</> : <>Cancelar o rascunho da venda <strong>{v.numero}</strong>? O estoque não é afetado.</>}
        onClose={() => setCancelar(false)} onConfirm={() => canc.mutate()} />
    </>
  );
}
