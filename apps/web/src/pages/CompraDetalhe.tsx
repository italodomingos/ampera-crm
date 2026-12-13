import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, PackageCheck, Pencil, Undo2, XCircle } from 'lucide-react';
import { api, ApiError, fieldErrors } from '../lib/api';
import { fromUnits, mul, parseUnits, round2, sum, toApi, toUnits } from '../lib/dinheiro';
import { dataBR, hojeISO } from '../lib/datas';
import { formatDocumento } from '../lib/documento';
import { dateTime, money, qty } from '../lib/format';
import { formaLabel, statusCompraLabel, statusCompraTom, statusTituloLabel, statusTituloTom } from '../lib/labels';
import type { CompraDetalhe, CompraItem, Entrada } from '../lib/types';
import { Badge, Button, Card, ErrorState, Field, Input, Spinner, Table, Td, Th } from '../components/ui';
import { PagamentosEditor, pagamentosFecham, paraApi, type Pag } from '../components/PagamentosEditor';
import { ConfirmModal, Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { toField } from '../lib/decimal';

const INVALIDAR = ['compra', 'compras', 'saldos', 'movs', 'saldo-atual', 'contas-pagar', 'resumo-pagar'];

/** Recebimento: confere as quantidades que chegaram e lança como a mercadoria será paga. */
export function ReceberModal({ compra, onClose }: { compra: CompraDetalhe; onClose(): void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const pendentes = compra.itens.filter((i) => toUnits(i.pendente) > 0n);
  const [qtds, setQtds] = useState<Record<string, string>>(() => Object.fromEntries(pendentes.map((i) => [i.id, toField(i.pendente)])));
  const [data, setData] = useState(hojeISO());
  const [obs, setObs] = useState('');
  const [pags, setPags] = useState<Pag[]>([]);
  const [erro, setErro] = useState('');

  const linhas = pendentes.map((i) => {
    const q = parseUnits(qtds[i.id] ?? '');
    const ok = q !== null && q >= 0n && q <= toUnits(i.pendente);
    return { i, q, ok, subtotal: ok && q! > 0n ? round2(mul(q!, toUnits(i.custoUnitario))) : 0n };
  });
  const total = sum(linhas.map((l) => l.subtotal));
  const algumaQtd = linhas.some((l) => l.ok && l.q! > 0n);
  const qtdsValidas = linhas.every((l) => l.ok);

  const rec = useMutation({
    mutationFn: () => api.post<CompraDetalhe>(`/compras/${compra.id}/receber`, {
      itens: linhas.filter((l) => l.q! > 0n).map((l) => ({ compraItemId: l.i.id, quantidade: toApi(l.q!) })),
      dataEntrada: data, obs: obs.trim() || undefined, pagamentos: paraApi(pags),
    }),
    onSuccess: () => {
      for (const k of INVALIDAR) void qc.invalidateQueries({ queryKey: [k] });
      void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[1]).startsWith('dash') });
      toast.success('Mercadoria recebida — estoque atualizado');
      onClose();
    },
    onError: (e) => setErro(Object.values(fieldErrors(e))[0] ?? (e instanceof ApiError ? e.friendly : 'Erro ao registrar o recebimento')),
  });

  return (
    <Modal open onClose={onClose} title={`Receber mercadoria — compra ${compra.numero}`} size="xl"
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button>
        <Button loading={rec.isPending} disabled={!algumaQtd || !qtdsValidas || !pagamentosFecham(total, pags) || !data} onClick={() => { setErro(''); rec.mutate(); }}>Confirmar recebimento</Button></>}>
      <div className="space-y-6">
        {erro && <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">O que chegou</p>
          <Table>
            <thead><tr><Th>Produto</Th><Th className="text-right">Pendente</Th><Th className="w-32">Recebendo</Th><Th className="text-right">Custo unit.</Th><Th className="text-right">Valor</Th></tr></thead>
            <tbody>
              {linhas.map(({ i, ok, subtotal }, n) => (
                <tr key={i.id}>
                  <Td><span className="font-medium">{i.descricao}</span> <span className="text-xs text-slate-400">{i.codigo}</span></Td>
                  <Td className="text-right tabular-nums text-slate-500">{qty(i.pendente)} {i.unidade}</Td>
                  <Td><Input inputMode="decimal" aria-label={`Quantidade recebida da linha ${n + 1}`} value={qtds[i.id] ?? ''} error={!ok} onChange={(e) => setQtds((s) => ({ ...s, [i.id]: e.target.value }))} /></Td>
                  <Td className="text-right tabular-nums">{money(i.custoUnitario)}</Td>
                  <Td className="text-right font-medium tabular-nums">{money(fromUnits(subtotal))}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <Field label="Data da entrada"><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></Field>
            <Field label="Observação (nº da nota do fornecedor, etc.)" className="sm:col-span-2"><Input value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Como será pago</p>
          <PagamentosEditor total={total} pags={pags} setPags={setPags} rotuloTotal="Valor recebido" agora="Pagar" />
        </div>
      </div>
    </Modal>
  );
}

export function CompraDetalhePage() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [receber, setReceber] = useState(false);
  const [cancelar, setCancelar] = useState(false);
  const [estornar, setEstornar] = useState<Entrada | null>(null);
  const q = useQuery({ queryKey: ['compra', id], queryFn: () => api.get<CompraDetalhe>(`/compras/${id}`) });

  const canc = useMutation({
    mutationFn: () => api.post<CompraDetalhe>(`/compras/${id}/cancelar`),
    onSuccess: () => { for (const k of INVALIDAR) void qc.invalidateQueries({ queryKey: [k] }); toast.success('Compra cancelada'); setCancelar(false); },
    onError: (e) => { setCancelar(false); toast.error(e instanceof ApiError ? e.friendly : 'Erro ao cancelar'); },
  });
  const est = useMutation({
    mutationFn: (e: Entrada) => api.post<CompraDetalhe>(`/compras/${id}/entradas/${e.id}/estornar`),
    onSuccess: () => { for (const k of INVALIDAR) void qc.invalidateQueries({ queryKey: [k] }); toast.success('Recebimento estornado'); setEstornar(null); },
    onError: (e) => { setEstornar(null); toast.error(e instanceof ApiError ? e.friendly : 'Erro ao estornar'); },
  });
  const pendenteTotal = useMemo(() => (q.data ? sum(q.data.itens.map((i: CompraItem) => toUnits(i.pendente))) : 0n), [q.data]);

  if (q.isLoading) return <div className="grid place-items-center py-24"><Spinner className="size-8" /></div>;
  if (q.isError || !q.data) return <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Compra não encontrada'} onRetry={() => nav('/compras')} />;
  const c = q.data;
  const podeReceber = (c.status === 'ABERTA' || c.status === 'PARCIAL') && pendenteTotal > 0n;

  return (
    <>
      <Link to="/compras" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="size-4" /> Compras</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3"><h1 className="text-xl font-semibold tracking-tight">Compra {c.numero}</h1><Badge tone={statusCompraTom[c.status]}>{statusCompraLabel[c.status]}</Badge></div>
          <p className="mt-1 text-sm text-slate-500">{c.fornecedorNome} · {formatDocumento(c.fornecedorDocumento)} · {dateTime(c.criadaEm)}{c.localNome ? ` · receber em: ${c.localNome}` : ''}</p>
        </div>
        <div className="flex gap-2">
          {c.status === 'ABERTA' && <>
            <Button variant="secondary" onClick={() => nav(`/compras/${c.id}/editar`)}><Pencil className="size-4" /> Editar</Button>
            <Button variant="secondary" onClick={() => setCancelar(true)}><XCircle className="size-4" /> Cancelar</Button>
          </>}
          {podeReceber && <Button onClick={() => setReceber(true)}><PackageCheck className="size-4" /> Receber mercadoria</Button>}
        </div>
      </div>

      <Card>
        <Table>
          <thead><tr><Th>Produto</Th><Th className="text-right">Pedido</Th><Th className="text-right">Recebido</Th><Th className="text-right">Pendente</Th><Th className="text-right">Custo unit.</Th><Th className="text-right">Subtotal</Th></tr></thead>
          <tbody>
            {c.itens.map((i) => (
              <tr key={i.id}>
                <Td><span className="font-medium">{i.descricao}</span> <span className="text-xs text-slate-400">{i.codigo}</span></Td>
                <Td className="text-right tabular-nums">{qty(i.quantidade)} {i.unidade}</Td>
                <Td className="text-right tabular-nums text-slate-500">{qty(i.quantidadeRecebida)}</Td>
                <Td className={`text-right tabular-nums ${toUnits(i.pendente) > 0n ? 'font-medium text-amber-600' : 'text-slate-400'}`}>{qty(i.pendente)}</Td>
                <Td className="text-right tabular-nums">{money(i.custoUnitario)}</Td>
                <Td className="text-right font-medium tabular-nums">{money(i.subtotal)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <dl className="ml-auto w-72 p-4 text-sm"><div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold"><dt>Total da compra</dt><dd className="tabular-nums">{money(c.totalValor)}</dd></div></dl>
        {(c.obs || c.condicaoPagamento) && <div className="border-t border-slate-200 px-4 py-3 text-sm text-slate-600">{[c.condicaoPagamento && `Condição: ${c.condicaoPagamento}`, c.obs].filter(Boolean).join(' · ')}</div>}
      </Card>

      {c.entradas.length > 0 && (
        <div className="mt-5 space-y-4">
          <h2 className="text-sm font-semibold">Recebimentos</h2>
          {c.entradas.map((e) => (
            <Card key={e.id} className={e.status === 'ESTORNADA' ? 'opacity-60' : ''}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                <div className="flex items-center gap-3 text-sm">
                  <span className="font-semibold">Entrada {e.numero}</span>
                  <span className="text-slate-500">{dataBR(e.dataEntrada)}</span>
                  <span className="font-medium tabular-nums">{money(e.totalValor)}</span>
                  <Badge tone={e.status === 'ATIVA' ? 'green' : 'slate'}>{e.status === 'ATIVA' ? 'Ativa' : 'Estornada'}</Badge>
                  {e.obs && <span className="text-xs text-slate-400">{e.obs}</span>}
                </div>
                {e.status === 'ATIVA' && <Button variant="ghost" size="sm" onClick={() => setEstornar(e)}><Undo2 className="size-3.5" /> Estornar</Button>}
              </div>
              <div className="grid gap-px bg-slate-100 lg:grid-cols-2">
                <div className="bg-white"><Table><thead><tr><Th>Pagamento</Th><Th>Vencimento</Th><Th className="text-right">Valor</Th></tr></thead>
                  <tbody>{e.pagamentos.map((p) => <tr key={p.id}><Td>{formaLabel[p.forma] ?? p.forma}</Td><Td className="text-slate-500">{p.vencimento ? dataBR(p.vencimento) : 'à vista'}</Td><Td className="text-right tabular-nums">{money(p.valor)}</Td></tr>)}</tbody></Table></div>
                <div className="bg-white">{e.titulos.length ? (
                  <Table><thead><tr><Th>Conta a pagar</Th><Th>Vencimento</Th><Th className="text-right">Valor</Th><Th>Situação</Th></tr></thead>
                    <tbody>{e.titulos.map((t) => <tr key={t.id}><Td className="font-mono text-xs">{t.numero}</Td><Td>{dataBR(t.vencimento)}</Td><Td className="text-right tabular-nums">{money(t.valor)}</Td><Td><Badge tone={statusTituloTom[t.status]}>{statusTituloLabel[t.status]}</Badge></Td></tr>)}</tbody></Table>
                ) : <p className="p-4 text-sm text-slate-400">Pago à vista — sem contas a pagar.</p>}</div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {receber && <ReceberModal compra={c} onClose={() => setReceber(false)} />}
      <ConfirmModal open={cancelar} danger title="Cancelar compra" confirmLabel="Cancelar compra" loading={canc.isPending}
        message={<>Cancelar a compra <strong>{c.numero}</strong>? Nada foi recebido, então o estoque não é afetado.</>} onClose={() => setCancelar(false)} onConfirm={() => canc.mutate()} />
      <ConfirmModal open={!!estornar} danger title="Estornar recebimento" confirmLabel="Estornar" loading={est.isPending}
        message={<>Estornar a entrada <strong>{estornar?.numero}</strong>? A mercadoria <strong>sai do estoque</strong> e as contas a pagar em aberto são canceladas. Não é possível se parte dela já foi vendida ou se há pagamentos lançados.</>}
        onClose={() => setEstornar(null)} onConfirm={() => estornar && est.mutate(estornar)} />
    </>
  );
}
