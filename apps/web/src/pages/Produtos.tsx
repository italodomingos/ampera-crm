import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api, ApiError, fieldErrors, qs } from '../lib/api';
import { parseDecimal, toField } from '../lib/decimal';
import { money, opt } from '../lib/format';
import { useDebounced } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import type { Paged, Produto, TipoProduto } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Select, Spinner, Table, Td, Textarea, Th } from '../components/ui';
import { ConfirmModal, Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

const PAGE_SIZE = 20;
export const tipoProdutoLabel: Record<TipoProduto, string> = { BATERIA: 'Bateria', MERCEARIA: 'Mercadoria', SERVICO: 'Serviço', SUCATA: 'Sucata' };
const UNIDADES = ['UN', 'KG', 'CX', 'PAR', 'LT', 'MT'];

interface F {
  codigo: string; codigoBarras: string; tipo: TipoProduto; descricao: string; unidade: string; marca: string; grupo: string;
  ncm: string; cfopPadrao: string; cst: string; cnae: string; tributado: boolean; ativo: boolean;
  precoCusto: string; precoVendaPadrao: string; garantiaMeses: string; voltagem: string; ampereHora: string; obs: string;
}
const vazio: F = {
  codigo: '', codigoBarras: '', tipo: 'BATERIA', descricao: '', unidade: 'UN', marca: '', grupo: '', ncm: '', cfopPadrao: '', cst: '', cnae: '',
  tributado: true, ativo: true, precoCusto: '', precoVendaPadrao: '', garantiaMeses: '', voltagem: '', ampereHora: '', obs: '',
};
const dec = toField;
const deP = (p: Produto): F => ({
  codigo: p.codigo, codigoBarras: p.codigoBarras ?? '', tipo: p.tipo, descricao: p.descricao, unidade: p.unidade, marca: p.marca ?? '', grupo: p.grupo ?? '',
  ncm: p.ncm ?? '', cfopPadrao: p.cfopPadrao ?? '', cst: p.cst ?? '', cnae: p.cnae ?? '', tributado: p.tributado, ativo: p.ativo,
  precoCusto: dec(p.precoCusto), precoVendaPadrao: dec(p.precoVendaPadrao), garantiaMeses: p.garantiaMeses?.toString() ?? '',
  voltagem: p.voltagem ?? '', ampereHora: dec(p.ampereHora), obs: p.obs ?? '',
});

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{titulo}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function ProdutoForm({ produto, onClose }: { produto: Produto | null; onClose(): void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState<F>(produto ? deP(produto) : vazio);
  const [tocado, setTocado] = useState(false);
  const [srv, setSrv] = useState<Record<string, string>>({});
  const set = <K extends keyof F>(k: K, v: F[K]) => { setF((s) => ({ ...s, [k]: v })); setSrv((s) => ({ ...s, [k]: '' })); };

  const erros: Record<string, string> = {};
  if (!f.codigo.trim()) erros.codigo = 'Informe o código';
  if (f.descricao.trim().length < 2) erros.descricao = 'Informe a descrição';
  if (f.ncm && !/^\d{8}$/.test(f.ncm)) erros.ncm = 'NCM tem 8 dígitos';
  if (f.cfopPadrao && !/^\d{4}$/.test(f.cfopPadrao)) erros.cfopPadrao = 'CFOP tem 4 dígitos';
  for (const k of ['precoCusto', 'precoVendaPadrao', 'ampereHora'] as const) if (f[k] && parseDecimal(f[k]) === null) erros[k] = 'Valor inválido (até 4 casas)';
  if (f.garantiaMeses && !/^\d{1,3}$/.test(f.garantiaMeses)) erros.garantiaMeses = 'Número de meses';
  const msg = (k: string) => (tocado ? (erros[k] ?? '') : '') || srv[k] || '';

  const save = useMutation({
    mutationFn: () => {
      const body = {
        codigo: f.codigo.trim(), codigoBarras: opt(f.codigoBarras), tipo: f.tipo, descricao: f.descricao.trim(), unidade: f.unidade, marca: opt(f.marca), grupo: opt(f.grupo),
        ncm: opt(f.ncm), cfopPadrao: opt(f.cfopPadrao), cst: opt(f.cst), cnae: opt(f.cnae), tributado: f.tributado, ativo: f.ativo,
        precoCusto: f.precoCusto ? parseDecimal(f.precoCusto)! : undefined, precoVendaPadrao: f.precoVendaPadrao ? parseDecimal(f.precoVendaPadrao)! : undefined,
        garantiaMeses: f.garantiaMeses ? Number(f.garantiaMeses) : undefined, voltagem: opt(f.voltagem),
        ampereHora: f.ampereHora ? parseDecimal(f.ampereHora)! : undefined, obs: opt(f.obs),
      };
      return produto ? api.patch<Produto>(`/produtos/${produto.id}`, body) : api.post<Produto>('/produtos', body);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['produtos'] }); toast.success(produto ? 'Produto atualizado' : 'Produto criado'); onClose(); },
    onError: (e) => {
      const fe = fieldErrors(e);
      if (e instanceof ApiError && e.code === 'conflict') setSrv({ codigo: 'Já existe um produto com este código' });
      else { setSrv(fe); if (!(e instanceof ApiError && e.status === 422)) toast.error(e instanceof ApiError ? e.friendly : 'Erro ao salvar'); }
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setTocado(true);
    if (Object.keys(erros).length) return;
    save.mutate();
  }

  return (
    <Modal open onClose={onClose} title={produto ? 'Editar produto' : 'Novo produto'} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" form="produto-form" loading={save.isPending}>{produto ? 'Salvar alterações' : 'Criar produto'}</Button></>}>
      <form id="produto-form" onSubmit={submit} className="grid gap-5 sm:grid-cols-2" noValidate>
        <Secao titulo="Identificação">
          <Field label="Código" required error={msg('codigo')}><Input value={f.codigo} error={!!msg('codigo')} onChange={(e) => set('codigo', e.target.value)} /></Field>
          <Field label="Código de barras"><Input value={f.codigoBarras} onChange={(e) => set('codigoBarras', e.target.value)} /></Field>
          <Field label="Descrição" required error={msg('descricao')} className="sm:col-span-2"><Input value={f.descricao} error={!!msg('descricao')} onChange={(e) => set('descricao', e.target.value)} /></Field>
          <Field label="Tipo"><Select value={f.tipo} onChange={(e) => set('tipo', e.target.value as TipoProduto)}>{Object.entries(tipoProdutoLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label="Unidade"><Select value={f.unidade} onChange={(e) => set('unidade', e.target.value)}>{UNIDADES.map((u) => <option key={u}>{u}</option>)}</Select></Field>
          <Field label="Marca"><Input value={f.marca} onChange={(e) => set('marca', e.target.value)} /></Field>
          <Field label="Grupo"><Input value={f.grupo} onChange={(e) => set('grupo', e.target.value)} /></Field>
        </Secao>
        <Secao titulo="Preços">
          <Field label="Preço de custo (R$)" error={msg('precoCusto')}><Input inputMode="decimal" placeholder="0,00" value={f.precoCusto} error={!!msg('precoCusto')} onChange={(e) => set('precoCusto', e.target.value)} /></Field>
          <Field label="Preço de venda padrão (R$)" error={msg('precoVendaPadrao')}><Input inputMode="decimal" placeholder="0,00" value={f.precoVendaPadrao} error={!!msg('precoVendaPadrao')} onChange={(e) => set('precoVendaPadrao', e.target.value)} /></Field>
        </Secao>
        <Secao titulo="Fiscal">
          <Field label="NCM" error={msg('ncm')} hint="8 dígitos"><Input inputMode="numeric" maxLength={8} value={f.ncm} error={!!msg('ncm')} onChange={(e) => set('ncm', e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="CFOP padrão" error={msg('cfopPadrao')} hint="4 dígitos"><Input inputMode="numeric" maxLength={4} value={f.cfopPadrao} error={!!msg('cfopPadrao')} onChange={(e) => set('cfopPadrao', e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="CST / CSOSN"><Input value={f.cst} onChange={(e) => set('cst', e.target.value)} /></Field>
          <Field label="CNAE"><Input value={f.cnae} onChange={(e) => set('cnae', e.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.tributado} onChange={(e) => set('tributado', e.target.checked)} /> Produto tributado</label>
        </Secao>
        {(f.tipo === 'BATERIA' || f.tipo === 'SUCATA') && (
          <Secao titulo="Bateria">
            <Field label="Voltagem"><Input placeholder="12V" value={f.voltagem} onChange={(e) => set('voltagem', e.target.value)} /></Field>
            <Field label="Capacidade (Ah)" error={msg('ampereHora')}><Input inputMode="decimal" value={f.ampereHora} error={!!msg('ampereHora')} onChange={(e) => set('ampereHora', e.target.value)} /></Field>
            <Field label="Garantia (meses)" error={msg('garantiaMeses')}><Input inputMode="numeric" value={f.garantiaMeses} error={!!msg('garantiaMeses')} onChange={(e) => set('garantiaMeses', e.target.value)} /></Field>
          </Secao>
        )}
        <div className="sm:col-span-2 space-y-3">
          <Field label="Observações"><Textarea value={f.obs} onChange={(e) => set('obs', e.target.value)} /></Field>
          {produto && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.ativo} onChange={(e) => set('ativo', e.target.checked)} /> Produto ativo</label>}
        </div>
      </form>
    </Modal>
  );
}

export function ProdutosPage() {
  const { empresaAtiva } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');
  const [ativo, setAtivo] = useState('true');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ produto: Produto | null } | null>(null);
  const [inativar, setInativar] = useState<Produto | null>(null);
  const b = useDebounced(busca.trim(), 300);

  const q = useQuery({
    queryKey: ['produtos', empresaAtiva, b, tipo, ativo, page],
    queryFn: () => api.get<Paged<Produto>>(`/produtos${qs({ busca: b, tipo, ativo, page, pageSize: PAGE_SIZE })}`),
    placeholderData: (prev) => prev,
  });
  const inat = useMutation({
    mutationFn: (p: Produto) => api.del(`/produtos/${p.id}`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['produtos'] }); toast.success('Produto inativado'); setInativar(null); },
    onError: (e) => toast.error(e instanceof ApiError ? e.friendly : 'Erro ao inativar'),
  });
  const filtro = (set: (v: string) => void) => (e: { target: { value: string } }) => { set(e.target.value); setPage(1); };

  return (
    <>
      <PageHeader title="Produtos" subtitle="Catálogo de baterias, mercadorias e serviços"
        actions={<Button onClick={() => setForm({ produto: null })}><Plus className="size-4" /> Novo produto</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-8" placeholder="Buscar por código, descrição ou código de barras…" value={busca} onChange={filtro(setBusca)} aria-label="Buscar" />
          </div>
          <Select className="w-auto" value={tipo} onChange={filtro(setTipo)} aria-label="Filtrar por tipo">
            <option value="">Todos os tipos</option>{Object.entries(tipoProdutoLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
          <Select className="w-auto" value={ativo} onChange={filtro(setAtivo)} aria-label="Filtrar por situação">
            <option value="true">Ativos</option><option value="false">Inativos</option><option value="">Todos</option>
          </Select>
        </div>
        {q.isLoading ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div>
          : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
          : !q.data?.data.length ? (
            <EmptyState title={b || tipo ? 'Nada encontrado com esses filtros' : 'Nenhum produto ainda'} hint={b || tipo ? 'Tente ajustar a busca.' : 'Cadastre o primeiro produto para controlar estoque e preços.'}
              action={!b && !tipo ? <Button size="sm" onClick={() => setForm({ produto: null })}><Plus className="size-4" /> Novo produto</Button> : undefined} />
          ) : (
            <>
              <Table>
                <thead><tr><Th>Código</Th><Th>Descrição</Th><Th>Tipo</Th><Th>Un.</Th><Th className="text-right">Custo</Th><Th className="text-right">Venda</Th><Th>Situação</Th><Th className="text-right">Ações</Th></tr></thead>
                <tbody>
                  {q.data.data.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <Td className="whitespace-nowrap font-mono text-xs text-slate-600">{p.codigo}</Td>
                      <Td><p className="font-medium">{p.descricao}</p><p className="text-xs text-slate-400">{[p.marca, p.voltagem, p.ampereHora && `${Number(p.ampereHora)}Ah`].filter(Boolean).join(' · ')}</p></Td>
                      <Td><Badge tone="blue">{tipoProdutoLabel[p.tipo]}</Badge></Td>
                      <Td className="text-slate-500">{p.unidade}</Td>
                      <Td className="text-right tabular-nums text-slate-500">{money(p.precoCusto)}</Td>
                      <Td className="text-right font-medium tabular-nums">{money(p.precoVendaPadrao)}</Td>
                      <Td><Badge tone={p.ativo ? 'green' : 'slate'}>{p.ativo ? 'Ativo' : 'Inativo'}</Badge></Td>
                      <Td className="text-right">
                        <div className="inline-flex gap-1">
                          <Button variant="ghost" size="sm" onClick={() => setForm({ produto: p })} aria-label={`Editar ${p.descricao}`}><Pencil className="size-3.5" /></Button>
                          {p.ativo && <Button variant="ghost" size="sm" onClick={() => setInativar(p)} aria-label={`Inativar ${p.descricao}`}><Trash2 className="size-3.5" /></Button>}
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
            </>
          )}
      </Card>
      {form && <ProdutoForm produto={form.produto} onClose={() => setForm(null)} />}
      <ConfirmModal open={!!inativar} title="Inativar produto" danger confirmLabel="Inativar" loading={inat.isPending}
        message={<>Inativar <strong>{inativar?.descricao}</strong>? O histórico de estoque é mantido; o produto deixa de aparecer nas buscas.</>}
        onClose={() => setInativar(null)} onConfirm={() => inativar && inat.mutate(inativar)} />
    </>
  );
}
