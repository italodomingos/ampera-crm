import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { api, ApiError, fieldErrors } from '../lib/api';
import { fromUnits, mul, parseUnits, round2, sum, toApi, toUnits } from '../lib/dinheiro';
import { money } from '../lib/format';
import type { LocalEstoque, Pessoa, Produto, TabelaItem, TabelaPreco, VendaDetalhe } from '../lib/types';
import { Button, Card, ErrorState, Field, Input, PageHeader, Select, Spinner, Table, Td, Textarea, Th } from '../components/ui';
import { PessoaPicker, type PessoaRef } from '../components/PessoaPicker';
import { ProductPicker } from '../components/ProductPicker';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/Toast';

type ProdutoRef = Pick<Produto, 'id' | 'codigo' | 'descricao'> & { precoVendaPadrao?: string | null };
interface Linha { key: number; produto: ProdutoRef | null; qtd: string; preco: string; desc: string }
let seq = 0;
const novaLinha = (): Linha => ({ key: ++seq, produto: null, qtd: '1', preco: '', desc: '' });

/** Cálculo da linha com a mesma aritmética exata do servidor. `null` em `bruto` = ainda sem preço/quantidade válidos. */
function calcular(l: Linha, sugerido: string | null | undefined) {
  const qtd = parseUnits(l.qtd);
  const preco = l.preco.trim() ? parseUnits(l.preco) : sugerido ? toUnits(sugerido) : null;
  const desc = l.desc.trim() ? parseUnits(l.desc) : 0n;
  if (qtd === null || qtd <= 0n || preco === null || preco < 0n || desc === null || desc < 0n) return { qtd, preco, desc, bruto: null, subtotal: null };
  const bruto = round2(mul(qtd, preco));
  return { qtd, preco, desc, bruto, subtotal: bruto - desc };
}

export function VendaEditorPage() {
  const { id } = useParams();
  const editando = !!id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { empresaAtiva } = useAuth();

  const [cliente, setCliente] = useState<PessoaRef | null>(null);
  const [localId, setLocalId] = useState('');
  const [tabelaId, setTabelaId] = useState('');
  const [condicao, setCondicao] = useState('');
  const [obs, setObs] = useState('');
  const [linhas, setLinhas] = useState<Linha[]>([novaLinha()]);
  const [tentou, setTentou] = useState(false);
  const [erro, setErro] = useState('');
  const [carregado, setCarregado] = useState(false);

  const locais = useQuery({ queryKey: ['locais', empresaAtiva], queryFn: () => api.get<LocalEstoque[]>('/locais-estoque') });
  const tabelas = useQuery({ queryKey: ['tabelas', empresaAtiva], queryFn: () => api.get<TabelaPreco[]>('/tabelas-preco') });
  const itensTabela = useQuery({ queryKey: ['tabela-itens', tabelaId], queryFn: () => api.get<TabelaItem[]>(`/tabelas-preco/${tabelaId}/itens`), enabled: !!tabelaId });
  const existente = useQuery({ queryKey: ['venda', id], queryFn: () => api.get<VendaDetalhe>(`/vendas/${id}`), enabled: editando });

  const ativos = (locais.data ?? []).filter((l) => l.ativo);
  const local = localId || ativos[0]?.id || '';
  const precosTabela = useMemo(() => new Map((itensTabela.data ?? []).map((i) => [i.produtoId, i.preco])), [itensTabela.data]);
  const sugerido = (p: ProdutoRef | null) => (p ? precosTabela.get(p.id) ?? p.precoVendaPadrao ?? null : null);

  // carrega a venda ao editar (só rascunho)
  useEffect(() => {
    const v = existente.data;
    if (!v || carregado) return;
    setCliente({ id: v.clienteId, razaoSocial: v.clienteNome, documento: v.clienteDocumento });
    setLocalId(v.localEntregaId ?? '');
    setCondicao(v.condicaoPagamento ?? '');
    setObs(v.obs ?? '');
    setLinhas(v.itens.map((i) => ({ key: ++seq, produto: { id: i.produtoId, codigo: i.codigo, descricao: i.descricao }, qtd: String(Number(i.quantidade)).replace('.', ','), preco: String(Number(i.precoUnitario)).replace('.', ','), desc: Number(i.desconto) ? String(Number(i.desconto)).replace('.', ',') : '' })));
    setCarregado(true);
  }, [existente.data, carregado]);

  const calc = linhas.map((l) => calcular(l, sugerido(l.produto)));
  const preenchidas = linhas.filter((l) => l.produto);
  const totalBruto = sum(calc.map((c) => c.bruto ?? 0n));
  const totalDesc = sum(calc.map((c, i) => (linhas[i]!.produto && c.bruto !== null ? c.desc ?? 0n : 0n)));
  const totalLiquido = totalBruto - totalDesc;

  const erros: Record<string, string> = {};
  if (!cliente) erros.cliente = 'Escolha o cliente';
  if (!local) erros.local = 'Escolha o local de estoque';
  if (!preenchidas.length) erros.itens = 'Adicione ao menos um produto';
  linhas.forEach((l, i) => {
    if (!l.produto) return;
    const c = calc[i]!;
    if (c.qtd === null || c.qtd <= 0n) erros[`qtd${l.key}`] = 'Quantidade inválida';
    else if (c.preco === null) erros[`preco${l.key}`] = 'Sem preço — informe';
    else if (c.desc === null) erros[`desc${l.key}`] = 'Valor inválido';
    else if (c.bruto !== null && c.desc !== null && c.desc > c.bruto) erros[`desc${l.key}`] = 'Maior que o item';
  });

  const salvar = useMutation({
    mutationFn: () => {
      const body = {
        clienteId: cliente!.id, localEntregaId: local, tabelaPrecoId: tabelaId || undefined, condicaoPagamento: condicao.trim() || undefined, obs: obs.trim() || undefined,
        itens: preenchidas.map((l) => {
          const c = calc[linhas.indexOf(l)]!;
          return { produtoId: l.produto!.id, quantidade: toApi(c.qtd!), precoUnitario: l.preco.trim() ? toApi(c.preco!) : undefined, desconto: toApi(c.desc ?? 0n) };
        }),
      };
      return editando ? api.put<VendaDetalhe>(`/vendas/${id}`, body) : api.post<VendaDetalhe>('/vendas', body);
    },
    onSuccess: (v) => {
      void qc.invalidateQueries({ queryKey: ['vendas'] });
      void qc.invalidateQueries({ queryKey: ['venda', v.id] });
      toast.success(editando ? 'Venda atualizada' : 'Rascunho salvo — finalize para dar baixa no estoque');
      nav(`/vendas/${v.id}`);
    },
    onError: (e) => setErro(Object.values(fieldErrors(e))[0] ?? (e instanceof ApiError ? e.friendly : 'Erro ao salvar a venda')),
  });

  const submit = () => {
    setTentou(true);
    setErro('');
    if (Object.keys(erros).length) return;
    salvar.mutate();
  };
  const msg = (k: string) => (tentou ? erros[k] : undefined);
  const setLinha = (key: number, patch: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  if (editando && existente.isLoading) return <div className="grid place-items-center py-24"><Spinner className="size-8" /></div>;
  if (editando && (existente.isError || !existente.data)) return <ErrorState message="Venda não encontrada" />;
  if (editando && existente.data && existente.data.status !== 'ABERTA') {
    return <ErrorState message="Só vendas em aberto podem ser editadas." onRetry={() => nav(`/vendas/${id}`)} />;
  }

  return (
    <>
      <Link to={editando ? `/vendas/${id}` : '/vendas'} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="size-4" /> Voltar</Link>
      <PageHeader title={editando ? `Editar venda ${existente.data?.numero}` : 'Nova venda'} subtitle="O estoque só é baixado quando a venda for finalizada."
        actions={<><Button variant="ghost" onClick={() => nav(-1)}>Cancelar</Button><Button onClick={submit} loading={salvar.isPending}>Salvar rascunho</Button></>} />
      {erro && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</div>}

      <Card className="mb-5 p-4">
        <div className="grid gap-4 md:grid-cols-4">
          <Field label="Cliente" required error={msg('cliente')} className="md:col-span-2"><PessoaPicker value={cliente} onChange={(p: Pessoa | null) => setCliente(p)} error={!!msg('cliente')} /></Field>
          <Field label="Saída do estoque" required error={msg('local')}>
            <Select value={local} onChange={(e) => setLocalId(e.target.value)} error={!!msg('local')}>{ativos.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</Select>
          </Field>
          <Field label="Tabela de preço" hint="Opcional">
            <Select value={tabelaId} onChange={(e) => setTabelaId(e.target.value)}><option value="">Preço padrão</option>{tabelas.data?.filter((t) => t.ativa).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</Select>
          </Field>
        </div>
      </Card>

      <Card>
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold">Itens</h2>
          {msg('itens') && <span className="text-xs text-red-600">{msg('itens')}</span>}
        </div>
        <Table>
          <thead><tr><Th className="w-[38%]">Produto</Th><Th className="w-24">Qtd.</Th><Th className="w-36">Preço unit.</Th><Th className="w-32">Desconto</Th><Th className="text-right">Subtotal</Th><Th className="w-10"> </Th></tr></thead>
          <tbody>
            {linhas.map((l, i) => {
              const c = calc[i]!;
              const sug = sugerido(l.produto);
              return (
                <tr key={l.key} className="align-top">
                  <Td>
                    <ProductPicker value={l.produto} onChange={(p) => { setLinha(l.key, { produto: p, preco: '' }); if (p && i === linhas.length - 1) setLinhas((ls) => [...ls, novaLinha()]); }} />
                  </Td>
                  <Td><Input inputMode="decimal" aria-label={`Quantidade da linha ${i + 1}`} value={l.qtd} error={!!msg(`qtd${l.key}`)} onChange={(e) => setLinha(l.key, { qtd: e.target.value })} disabled={!l.produto} />
                    {msg(`qtd${l.key}`) && <p className="mt-1 text-xs text-red-600">{msg(`qtd${l.key}`)}</p>}</Td>
                  <Td><Input inputMode="decimal" aria-label={`Preço da linha ${i + 1}`} placeholder={sug ? fromUnitsBR(sug) : '0,00'} value={l.preco} error={!!msg(`preco${l.key}`)} onChange={(e) => setLinha(l.key, { preco: e.target.value })} disabled={!l.produto} />
                    {msg(`preco${l.key}`) && <p className="mt-1 text-xs text-red-600">{msg(`preco${l.key}`)}</p>}</Td>
                  <Td><Input inputMode="decimal" aria-label={`Desconto da linha ${i + 1}`} placeholder="0,00" value={l.desc} error={!!msg(`desc${l.key}`)} onChange={(e) => setLinha(l.key, { desc: e.target.value })} disabled={!l.produto} />
                    {msg(`desc${l.key}`) && <p className="mt-1 text-xs text-red-600">{msg(`desc${l.key}`)}</p>}</Td>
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
          <dl className="w-64 space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd className="tabular-nums">{money(fromUnits(totalBruto))}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Descontos</dt><dd className="tabular-nums">− {money(fromUnits(totalDesc))}</dd></div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums" data-testid="total-venda">{money(fromUnits(totalLiquido))}</dd></div>
          </dl>
        </div>
      </Card>
    </>
  );
}

/** "319.9000" → "319,90" para placeholders. */
function fromUnitsBR(v: string): string {
  const [int = '0', frac = ''] = v.split('.');
  return `${int},${frac.replace(/0+$/, '').padEnd(2, '0')}`;
}
