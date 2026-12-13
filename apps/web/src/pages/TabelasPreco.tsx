import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, Trash2 } from 'lucide-react';
import { api, ApiError, fieldErrors } from '../lib/api';
import { parseDecimal, toField } from '../lib/decimal';
import { money } from '../lib/format';
import { useAuth } from '../lib/auth';
import type { Produto, TabelaItem, TabelaPreco } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Spinner, Table, Td, Th, cx } from '../components/ui';
import { Modal } from '../components/Modal';
import { ConfirmButton } from '../components/ConfirmButton';
import { ProductPicker } from '../components/ProductPicker';
import { useToast } from '../components/Toast';

function NovaTabela({ onClose, onCreated }: { onClose(): void; onCreated(t: TabelaPreco): void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState('');
  const m = useMutation({
    mutationFn: () => api.post<TabelaPreco>('/tabelas-preco', { nome: nome.trim() }),
    onSuccess: (t) => { void qc.invalidateQueries({ queryKey: ['tabelas'] }); toast.success('Tabela criada'); onCreated(t); },
    onError: (e) => { setErro(fieldErrors(e).nome ?? (e instanceof ApiError ? e.friendly : 'Erro ao criar')); },
  });
  return (
    <Modal open onClose={onClose} title="Nova tabela de preço" size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" form="tab-form" loading={m.isPending} disabled={nome.trim().length < 2}>Criar</Button></>}>
      <form id="tab-form" onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate(); }}>
        <Field label="Nome" required error={erro}><Input value={nome} onChange={(e) => { setNome(e.target.value); setErro(''); }} placeholder="Ex.: Atacado, Varejo, Frotas" /></Field>
      </form>
    </Modal>
  );
}

function PrecoCell({ item, tabelaId }: { item: TabelaItem; tabelaId: string }) {
  const toast = useToast();
  const qc = useQueryClient();
  const atual = toField(item.preco);
  const [v, setV] = useState(atual);
  useEffect(() => setV(atual), [atual]);
  const parsed = parseDecimal(v);
  const sujo = v !== atual;
  const m = useMutation({
    mutationFn: () => api.put(`/tabelas-preco/${tabelaId}/itens/${item.produtoId}`, { preco: parsed }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['tabela-itens', tabelaId] }); toast.success('Preço atualizado'); },
    onError: (e) => toast.error(e instanceof ApiError ? e.friendly : 'Erro ao salvar'),
  });
  const invalido = sujo && (parsed === null || Number(parsed) <= 0);
  return (
    <div className="flex items-center justify-end gap-2">
      <Input className="w-28 text-right tabular-nums" inputMode="decimal" value={v} error={invalido} aria-label={`Preço de ${item.descricao}`}
        onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && sujo && !invalido && m.mutate()} />
      <Button size="sm" variant="secondary" disabled={!sujo || invalido} loading={m.isPending} onClick={() => m.mutate()} aria-label="Salvar preço"><Check className="size-3.5" /></Button>
    </div>
  );
}

function Itens({ tabela }: { tabela: TabelaPreco }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [prod, setProd] = useState<Produto | null>(null);
  const [preco, setPreco] = useState('');
  const q = useQuery({ queryKey: ['tabela-itens', tabela.id], queryFn: () => api.get<TabelaItem[]>(`/tabelas-preco/${tabela.id}/itens`) });
  const parsed = parseDecimal(preco);

  const add = useMutation({
    mutationFn: () => api.put(`/tabelas-preco/${tabela.id}/itens/${prod!.id}`, { preco: parsed }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['tabela-itens', tabela.id] }); toast.success('Produto adicionado à tabela'); setProd(null); setPreco(''); },
    onError: (e) => toast.error(e instanceof ApiError ? e.friendly : 'Erro ao adicionar'),
  });
  const rm = useMutation({
    mutationFn: (produtoId: string) => api.del(`/tabelas-preco/${tabela.id}/itens/${produtoId}`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['tabela-itens', tabela.id] }); toast.success('Item removido'); },
    onError: (e) => toast.error(e instanceof ApiError ? e.friendly : 'Erro ao remover'),
  });

  return (
    <Card>
      <div className="border-b border-slate-200 p-4">
        <h2 className="font-semibold">{tabela.nome}</h2>
        <form className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_9rem_auto]" onSubmit={(e) => { e.preventDefault(); if (prod && parsed && Number(parsed) > 0) add.mutate(); }}>
          <Field label="Adicionar produto"><ProductPicker value={prod} onChange={setProd} /></Field>
          <Field label="Preço (R$)"><Input inputMode="decimal" placeholder="0,00" value={preco} error={!!preco && (parsed === null || Number(parsed) <= 0)} onChange={(e) => setPreco(e.target.value)} /></Field>
          <Button type="submit" loading={add.isPending} disabled={!prod || !parsed || Number(parsed) <= 0}><Plus className="size-4" /> Adicionar</Button>
        </form>
      </div>
      {q.isLoading ? <div className="grid place-items-center py-12"><Spinner className="size-7" /></div>
        : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
        : !q.data?.length ? <EmptyState title="Nenhum produto nesta tabela" hint="Busque um produto acima e defina o preço desta tabela." />
        : (
          <Table>
            <thead><tr><Th>Código</Th><Th>Produto</Th><Th className="text-right">Preço</Th><Th className="text-right"> </Th></tr></thead>
            <tbody>
              {q.data.map((i) => (
                <tr key={i.produtoId}>
                  <Td className="font-mono text-xs text-slate-500">{i.codigo}</Td>
                  <Td className="font-medium">{i.descricao}<span className="ml-2 text-xs font-normal text-slate-400">{money(i.preco)}</span></Td>
                  <Td><PrecoCell item={i} tabelaId={tabela.id} /></Td>
                  <Td className="text-right"><ConfirmButton loading={rm.isPending} onConfirm={() => rm.mutate(i.produtoId)}><Trash2 className="size-3.5" /></ConfirmButton></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
    </Card>
  );
}

export function TabelasPrecoPage() {
  const { empresaAtiva } = useAuth();
  const [sel, setSel] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  const q = useQuery({ queryKey: ['tabelas', empresaAtiva], queryFn: () => api.get<TabelaPreco[]>('/tabelas-preco') });
  const atual = q.data?.find((t) => t.id === sel) ?? q.data?.[0] ?? null;

  return (
    <>
      <PageHeader title="Tabelas de preço" subtitle="Preços diferenciados por canal ou tipo de cliente"
        actions={<Button onClick={() => setNovo(true)}><Plus className="size-4" /> Nova tabela</Button>} />
      {q.isLoading ? <div className="grid place-items-center py-20"><Spinner className="size-8" /></div>
        : q.isError ? <Card><ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} /></Card>
        : !q.data?.length ? <Card><EmptyState title="Nenhuma tabela de preço" hint="Crie uma tabela (ex.: Atacado) e defina o preço de cada produto nela."
            action={<Button size="sm" onClick={() => setNovo(true)}><Plus className="size-4" /> Nova tabela</Button>} /></Card>
        : (
          <div className="grid gap-5 lg:grid-cols-[16rem_1fr]">
            <Card className="h-fit p-2">
              <ul>
                {q.data.map((t) => (
                  <li key={t.id}>
                    <button onClick={() => setSel(t.id)} className={cx('flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm', atual?.id === t.id ? 'bg-slate-100 font-medium' : 'hover:bg-slate-50')}>
                      {t.nome}{!t.ativa && <Badge>Inativa</Badge>}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            {atual && <Itens key={atual.id} tabela={atual} />}
          </div>
        )}
      {novo && <NovaTabela onClose={() => setNovo(false)} onCreated={(t) => { setNovo(false); setSel(t.id); }} />}
    </>
  );
}
