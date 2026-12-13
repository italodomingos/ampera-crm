import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { api, ApiError, fieldErrors } from '../lib/api';
import { fromUnits, mul, parseUnits, round2, sum, toApi, toUnits } from '../lib/dinheiro';
import { toField } from '../lib/decimal';
import { money } from '../lib/format';
import type { CompraDetalhe, LocalEstoque, Pessoa, Produto } from '../lib/types';
import { Button, Card, ErrorState, Field, Input, PageHeader, Select, Spinner, Table, Td, Textarea, Th } from '../components/ui';
import { PessoaPicker, type PessoaRef } from '../components/PessoaPicker';
import { ProductPicker } from '../components/ProductPicker';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/Toast';

type ProdutoRef = Pick<Produto, 'id' | 'codigo' | 'descricao'> & { precoCusto?: string | null };
interface Linha { key: number; produto: ProdutoRef | null; qtd: string; custo: string }
let seq = 0;
const novaLinha = (): Linha => ({ key: ++seq, produto: null, qtd: '1', custo: '' });
/** O cadastro grava custo 0 quando não informado: só serve de sugestão se for maior que zero. */
const sugerido = (p: ProdutoRef | null) => (p?.precoCusto && Number(p.precoCusto) > 0 ? p.precoCusto : null);

function calcular(l: Linha) {
  const qtd = parseUnits(l.qtd);
  const custo = l.custo.trim() ? parseUnits(l.custo) : sugerido(l.produto) ? toUnits(sugerido(l.produto)!) : null;
  if (qtd === null || qtd <= 0n || custo === null || custo < 0n) return { qtd, custo, subtotal: null };
  return { qtd, custo, subtotal: round2(mul(qtd, custo)) };
}

export function CompraEditorPage() {
  const { id } = useParams();
  const editando = !!id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { empresaAtiva } = useAuth();

  const [fornecedor, setFornecedor] = useState<PessoaRef | null>(null);
  const [localId, setLocalId] = useState('');
  const [condicao, setCondicao] = useState('');
  const [obs, setObs] = useState('');
  const [linhas, setLinhas] = useState<Linha[]>([novaLinha()]);
  const [tentou, setTentou] = useState(false);
  const [erro, setErro] = useState('');
  const [carregado, setCarregado] = useState(false);

  const locais = useQuery({ queryKey: ['locais', empresaAtiva], queryFn: () => api.get<LocalEstoque[]>('/locais-estoque') });
  const existente = useQuery({ queryKey: ['compra', id], queryFn: () => api.get<CompraDetalhe>(`/compras/${id}`), enabled: editando });
  const ativos = (locais.data ?? []).filter((l) => l.ativo);
  const local = localId || ativos[0]?.id || '';

  useEffect(() => {
    const v = existente.data;
    if (!v || carregado) return;
    setFornecedor({ id: v.fornecedorId, razaoSocial: v.fornecedorNome, documento: v.fornecedorDocumento });
    setLocalId(v.localRecebimentoId ?? '');
    setCondicao(v.condicaoPagamento ?? '');
    setObs(v.obs ?? '');
    setLinhas(v.itens.map((i) => ({ key: ++seq, produto: { id: i.produtoId, codigo: i.codigo, descricao: i.descricao }, qtd: String(Number(i.quantidade)).replace('.', ','), custo: toField(i.custoUnitario) })));
    setCarregado(true);
  }, [existente.data, carregado]);

  const calc = linhas.map(calcular);
  const preenchidas = linhas.filter((l) => l.produto);
  const total = sum(calc.map((c, i) => (linhas[i]!.produto ? c.subtotal ?? 0n : 0n)));

  const erros: Record<string, string> = {};
  if (!fornecedor) erros.fornecedor = 'Escolha o fornecedor';
  if (!local) erros.local = 'Escolha o local de recebimento';
  if (!preenchidas.length) erros.itens = 'Adicione ao menos um produto';
  linhas.forEach((l, i) => {
    if (!l.produto) return;
    const c = calc[i]!;
    if (c.qtd === null || c.qtd <= 0n) erros[`qtd${l.key}`] = 'Quantidade inválida';
    else if (c.custo === null) erros[`custo${l.key}`] = 'Informe o custo';
  });

  const salvar = useMutation({
    mutationFn: () => {
      const body = {
        fornecedorId: fornecedor!.id, localRecebimentoId: local, condicaoPagamento: condicao.trim() || undefined, obs: obs.trim() || undefined,
        itens: preenchidas.map((l) => {
          const c = calc[linhas.indexOf(l)]!;
          return { produtoId: l.produto!.id, quantidade: toApi(c.qtd!), custoUnitario: l.custo.trim() ? toApi(c.custo!) : undefined };
        }),
      };
      return editando ? api.put<CompraDetalhe>(`/compras/${id}`, body) : api.post<CompraDetalhe>('/compras', body);
    },
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ['compras'] });
      void qc.invalidateQueries({ queryKey: ['compra', c.id] });
      toast.success(editando ? 'Compra atualizada' : 'Compra registrada — receba a mercadoria quando ela chegar');
      nav(`/compras/${c.id}`);
    },
    onError: (e) => setErro(Object.values(fieldErrors(e))[0] ?? (e instanceof ApiError ? e.friendly : 'Erro ao salvar a compra')),
  });
  const submit = () => { setTentou(true); setErro(''); if (!Object.keys(erros).length) salvar.mutate(); };
  const msg = (k: string) => (tentou ? erros[k] : undefined);
  const setLinha = (key: number, patch: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  if (editando && existente.isLoading) return <div className="grid place-items-center py-24"><Spinner className="size-8" /></div>;
  if (editando && (existente.isError || !existente.data)) return <ErrorState message="Compra não encontrada" />;
  if (editando && existente.data && existente.data.status !== 'ABERTA') return <ErrorState message="Só compras em aberto, sem recebimentos, podem ser editadas." onRetry={() => nav(`/compras/${id}`)} />;

  return (
    <>
      <Link to={editando ? `/compras/${id}` : '/compras'} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="size-4" /> Voltar</Link>
      <PageHeader title={editando ? `Editar compra ${existente.data?.numero}` : 'Nova compra'} subtitle="O estoque só é atualizado quando a mercadoria for recebida."
        actions={<><Button variant="ghost" onClick={() => nav(-1)}>Cancelar</Button><Button onClick={submit} loading={salvar.isPending}>Salvar compra</Button></>} />
      {erro && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}

      <Card className="mb-5 p-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Fornecedor" required error={msg('fornecedor')} className="md:col-span-2"><PessoaPicker value={fornecedor} onChange={(p: Pessoa | null) => setFornecedor(p)} error={!!msg('fornecedor')} placeholder="Buscar fornecedor por nome ou CNPJ…" /></Field>
          <Field label="Receber em" required error={msg('local')}>
            <Select value={local} onChange={(e) => setLocalId(e.target.value)} error={!!msg('local')}>{ativos.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</Select>
          </Field>
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold">Itens</h2>
          {msg('itens') && <span className="text-xs text-red-600">{msg('itens')}</span>}
        </div>
        <Table>
          <thead><tr><Th className="w-[44%]">Produto</Th><Th className="w-28">Qtd.</Th><Th className="w-40">Custo unit.</Th><Th className="text-right">Subtotal</Th><Th className="w-10"> </Th></tr></thead>
          <tbody>
            {linhas.map((l, i) => {
              const c = calc[i]!;
              const sug = sugerido(l.produto);
              return (
                <tr key={l.key} className="align-top">
                  <Td><ProductPicker value={l.produto} onChange={(p) => { setLinha(l.key, { produto: p, custo: '' }); if (p && i === linhas.length - 1) setLinhas((ls) => [...ls, novaLinha()]); }} /></Td>
                  <Td><Input inputMode="decimal" aria-label={`Quantidade da linha ${i + 1}`} value={l.qtd} error={!!msg(`qtd${l.key}`)} disabled={!l.produto} onChange={(e) => setLinha(l.key, { qtd: e.target.value })} />
                    {msg(`qtd${l.key}`) && <p className="mt-1 text-xs text-red-600">{msg(`qtd${l.key}`)}</p>}</Td>
                  <Td><Input inputMode="decimal" aria-label={`Custo da linha ${i + 1}`} placeholder={sug ? toField(sug) : '0,00'} value={l.custo} error={!!msg(`custo${l.key}`)} disabled={!l.produto} onChange={(e) => setLinha(l.key, { custo: e.target.value })} />
                    {msg(`custo${l.key}`) && <p className="mt-1 text-xs text-red-600">{msg(`custo${l.key}`)}</p>}</Td>
                  <Td className="pt-4 text-right font-medium tabular-nums">{c.subtotal !== null && l.produto ? money(fromUnits(c.subtotal)) : '—'}</Td>
                  <Td><Button variant="ghost" size="sm" aria-label={`Remover linha ${i + 1}`} disabled={linhas.length === 1 && !l.produto}
                    onClick={() => setLinhas((ls) => (ls.length === 1 ? [novaLinha()] : ls.filter((x) => x.key !== l.key)))}><Trash2 className="size-3.5" /></Button></Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        <div className="flex flex-wrap items-start justify-between gap-6 border-t border-slate-200 p-4">
          <div className="grid min-w-72 flex-1 gap-4 sm:grid-cols-2">
            <Field label="Condição de pagamento (anotação)"><Input value={condicao} onChange={(e) => setCondicao(e.target.value)} placeholder="Ex.: 30/60 dias" /></Field>
            <Field label="Observações" className="sm:col-span-2"><Textarea value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
          </div>
          <dl className="w-64 text-sm"><div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold"><dt>Total da compra</dt><dd className="tabular-nums" data-testid="total-compra">{money(fromUnits(total))}</dd></div></dl>
        </div>
      </Card>
    </>
  );
}
