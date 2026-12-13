import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, MapPin, Pencil, Phone, Plus, Search, Star, Trash2 } from 'lucide-react';
import { api, ApiError, fieldErrors, qs } from '../lib/api';
import { documentoValido, formatDocumento, maskCep, maskDocumento, soDigitos } from '../lib/documento';
import { opt } from '../lib/format';
import { useDebounced } from '../lib/hooks';
import { useAuth } from '../lib/auth';
import type { Contato, Endereco, Paged, Pessoa, PessoaDetalhe, TipoPessoa } from '../lib/types';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Select, Spinner, Table, Td, Textarea, Th } from '../components/ui';
import { ConfirmModal, Modal } from '../components/Modal';
import { ConfirmButton } from '../components/ConfirmButton';
import { useToast } from '../components/Toast';

const PAGE_SIZE = 20;
const tipoLabel: Record<TipoPessoa, string> = { CLIENTE: 'Cliente', FORNECEDOR: 'Fornecedor', AMBOS: 'Cliente e fornecedor' };
const REGIMES = [['SIMPLES_NACIONAL', 'Simples Nacional'], ['REGIME_NORMAL', 'Regime normal'], ['MEI', 'MEI']] as const;

/* ------------------------------ formulário ------------------------------ */
interface FormState { tipo: TipoPessoa; razaoSocial: string; nomeFantasia: string; documento: string; ie: string; regimeTributario: string; classificacao: string; grupoCliente: string; obs: string }
const vazio: FormState = { tipo: 'CLIENTE', razaoSocial: '', nomeFantasia: '', documento: '', ie: '', regimeTributario: '', classificacao: '', grupoCliente: '', obs: '' };
const deP = (p: Pessoa): FormState => ({
  tipo: p.tipo, razaoSocial: p.razaoSocial, nomeFantasia: p.nomeFantasia ?? '', documento: formatDocumento(p.documento), ie: p.ie ?? '',
  regimeTributario: p.regimeTributario ?? '', classificacao: p.classificacao ?? '', grupoCliente: p.grupoCliente ?? '', obs: p.obs ?? '',
});

function PessoaForm({ pessoa, onClose, onSaved }: { pessoa: Pessoa | null; onClose(): void; onSaved(p: Pessoa): void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState<FormState>(pessoa ? deP(pessoa) : vazio);
  const [tocado, setTocado] = useState(false);
  const [srv, setSrv] = useState<Record<string, string>>({});
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => { setF((s) => ({ ...s, [k]: v })); setSrv((s) => ({ ...s, [k]: '' })); };

  const erros: Record<string, string> = {};
  if (f.razaoSocial.trim().length < 2) erros.razaoSocial = 'Informe o nome / razão social';
  if (!documentoValido(f.documento)) erros.documento = soDigitos(f.documento).length ? 'CPF/CNPJ inválido' : 'Informe o CPF ou CNPJ';
  const msg = (k: string) => (tocado ? (erros[k] ?? '') : '') || srv[k] || '';

  const save = useMutation({
    mutationFn: () => {
      const body = {
        tipo: f.tipo, razaoSocial: f.razaoSocial.trim(), nomeFantasia: opt(f.nomeFantasia), documento: soDigitos(f.documento), ie: opt(f.ie),
        regimeTributario: opt(f.regimeTributario), classificacao: opt(f.classificacao), grupoCliente: opt(f.grupoCliente), obs: opt(f.obs),
      };
      return pessoa ? api.patch<Pessoa>(`/pessoas/${pessoa.id}`, body) : api.post<Pessoa>('/pessoas', body);
    },
    onSuccess: (p) => {
      void qc.invalidateQueries({ queryKey: ['pessoas'] });
      void qc.invalidateQueries({ queryKey: ['pessoa', p.id] });
      toast.success(pessoa ? 'Cadastro atualizado' : 'Cadastro criado');
      onSaved(p);
    },
    onError: (e) => {
      const fe = fieldErrors(e);
      setSrv(fe);
      if (e instanceof ApiError && e.code === 'conflict') setSrv({ documento: 'Já existe um cadastro com este CPF/CNPJ' });
      else if (!Object.keys(fe).length || !(e instanceof ApiError && e.status === 422)) toast.error(e instanceof ApiError ? e.friendly : 'Erro ao salvar');
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setTocado(true);
    if (Object.keys(erros).length) return;
    save.mutate();
  }

  return (
    <Modal open onClose={onClose} title={pessoa ? 'Editar cadastro' : 'Novo cadastro'} size="lg"
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit" form="pessoa-form" loading={save.isPending}>{pessoa ? 'Salvar alterações' : 'Criar cadastro'}</Button>
      </>}>
      <form id="pessoa-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Tipo" required>
          <Select value={f.tipo} onChange={(e) => set('tipo', e.target.value as TipoPessoa)}>
            {Object.entries(tipoLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
        <Field label="CPF / CNPJ" required error={msg('documento')}>
          <Input value={f.documento} inputMode="numeric" placeholder="000.000.000-00" error={!!msg('documento')}
            onChange={(e) => set('documento', maskDocumento(e.target.value))} onBlur={() => setTocado(true)} />
        </Field>
        <Field label="Nome / razão social" required error={msg('razaoSocial')} className="sm:col-span-2">
          <Input value={f.razaoSocial} error={!!msg('razaoSocial')} onChange={(e) => set('razaoSocial', e.target.value)} />
        </Field>
        <Field label="Nome fantasia"><Input value={f.nomeFantasia} onChange={(e) => set('nomeFantasia', e.target.value)} /></Field>
        <Field label="Inscrição estadual"><Input value={f.ie} onChange={(e) => set('ie', e.target.value)} /></Field>
        <Field label="Regime tributário">
          <Select value={f.regimeTributario} onChange={(e) => set('regimeTributario', e.target.value)}>
            <option value="">Não informado</option>
            {REGIMES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Classificação"><Input value={f.classificacao} onChange={(e) => set('classificacao', e.target.value)} /></Field>
        <Field label="Grupo de cliente" className="sm:col-span-2"><Input value={f.grupoCliente} onChange={(e) => set('grupoCliente', e.target.value)} /></Field>
        <Field label="Observações" className="sm:col-span-2"><Textarea value={f.obs} onChange={(e) => set('obs', e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

/* ------------------------------ detalhe ------------------------------ */
function EnderecoForm({ pessoaId, onDone }: { pessoaId: string; onDone(): void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState({ tipo: 'ENTREGA', cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' });
  const [srv, setSrv] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const m = useMutation({
    mutationFn: () => api.post(`/pessoas/${pessoaId}/enderecos`, {
      tipo: f.tipo, cep: opt(soDigitos(f.cep)), logradouro: f.logradouro.trim(), numero: opt(f.numero), complemento: opt(f.complemento),
      bairro: opt(f.bairro), cidade: f.cidade.trim(), uf: f.uf.toUpperCase(),
    }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['pessoa', pessoaId] }); toast.success('Endereço adicionado'); onDone(); },
    onError: (e) => { setSrv(fieldErrors(e)); if (!(e instanceof ApiError && e.status === 422)) toast.error(e instanceof ApiError ? e.friendly : 'Erro'); },
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="mt-3 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-6" noValidate>
      <Field label="Tipo" className="sm:col-span-2"><Select value={f.tipo} onChange={(e) => set('tipo', e.target.value)}><option value="ENTREGA">Entrega</option><option value="FISCAL">Fiscal</option><option value="COBRANCA">Cobrança</option></Select></Field>
      <Field label="CEP" className="sm:col-span-2" error={srv.cep}><Input value={f.cep} inputMode="numeric" onChange={(e) => set('cep', maskCep(e.target.value))} /></Field>
      <Field label="UF" className="sm:col-span-2" error={srv.uf}><Input value={f.uf} maxLength={2} onChange={(e) => set('uf', e.target.value.toUpperCase())} /></Field>
      <Field label="Logradouro" className="sm:col-span-4" required error={srv.logradouro}><Input value={f.logradouro} onChange={(e) => set('logradouro', e.target.value)} /></Field>
      <Field label="Número" className="sm:col-span-2"><Input value={f.numero} onChange={(e) => set('numero', e.target.value)} /></Field>
      <Field label="Bairro" className="sm:col-span-3"><Input value={f.bairro} onChange={(e) => set('bairro', e.target.value)} /></Field>
      <Field label="Cidade" className="sm:col-span-3" required error={srv.cidade}><Input value={f.cidade} onChange={(e) => set('cidade', e.target.value)} /></Field>
      <div className="flex justify-end gap-2 sm:col-span-6">
        <Button variant="ghost" size="sm" onClick={onDone}>Cancelar</Button>
        <Button type="submit" size="sm" loading={m.isPending} disabled={!f.logradouro || !f.cidade || f.uf.length !== 2}>Adicionar endereço</Button>
      </div>
    </form>
  );
}

function ContatoForm({ pessoaId, onDone }: { pessoaId: string; onDone(): void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState({ nome: '', telefone: '', email: '', cargo: '', principal: false });
  const [srv, setSrv] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: () => api.post(`/pessoas/${pessoaId}/contatos`, { nome: opt(f.nome), telefone: opt(f.telefone), email: opt(f.email), cargo: opt(f.cargo), principal: f.principal }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['pessoa', pessoaId] }); toast.success('Contato adicionado'); onDone(); },
    onError: (e) => { setSrv(fieldErrors(e)); if (!(e instanceof ApiError && e.status === 422)) toast.error(e instanceof ApiError ? e.friendly : 'Erro'); },
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="mt-3 grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2" noValidate>
      <Field label="Nome"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
      <Field label="Cargo"><Input value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })} /></Field>
      <Field label="Telefone" error={srv._}><Input value={f.telefone} inputMode="tel" onChange={(e) => setF({ ...f, telefone: e.target.value })} /></Field>
      <Field label="E-mail" error={srv.email ?? srv._}><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.principal} onChange={(e) => setF({ ...f, principal: e.target.checked })} /> Contato principal</label>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button variant="ghost" size="sm" onClick={onDone}>Cancelar</Button>
        <Button type="submit" size="sm" loading={m.isPending} disabled={!f.telefone && !f.email}>Adicionar contato</Button>
      </div>
    </form>
  );
}

function PessoaDrawer({ id, onClose, onEdit }: { id: string; onClose(): void; onEdit(p: Pessoa): void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [novo, setNovo] = useState<'end' | 'cont' | null>(null);
  const q = useQuery({ queryKey: ['pessoa', id], queryFn: () => api.get<PessoaDetalhe>(`/pessoas/${id}`) });
  const rm = useMutation({
    mutationFn: (path: string) => api.del(path),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['pessoa', id] }); toast.success('Removido'); },
    onError: (e) => toast.error(e instanceof ApiError ? e.friendly : 'Erro ao remover'),
  });
  const p = q.data;

  return (
    <Modal open onClose={onClose} variant="drawer" title={p ? p.razaoSocial : 'Cadastro'}>
      {q.isLoading ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div>
        : q.isError || !p ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
        : (
          <div className="space-y-6">
            <section>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="blue">{tipoLabel[p.tipo]}</Badge>
                    <Badge tone={p.status === 'ATIVO' ? 'green' : 'slate'}>{p.status === 'ATIVO' ? 'Ativo' : 'Inativo'}</Badge>
                  </div>
                  {p.nomeFantasia && <p className="mt-2 text-sm text-slate-500">{p.nomeFantasia}</p>}
                </div>
                <Button variant="secondary" size="sm" onClick={() => onEdit(p)}><Pencil className="size-3.5" /> Editar</Button>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                {[
                  [p.tipoDocumento, formatDocumento(p.documento)], ['Inscrição estadual', p.ie], ['Regime tributário', REGIMES.find(([v]) => v === p.regimeTributario)?.[1] ?? p.regimeTributario],
                  ['Classificação', p.classificacao], ['Grupo', p.grupoCliente],
                ].map(([k, v]) => <div key={k}><dt className="text-xs text-slate-400">{k}</dt><dd className="font-medium">{v || '—'}</dd></div>)}
              </dl>
              {p.obs && <p className="mt-3 rounded-md bg-slate-50 p-3 text-sm text-slate-600">{p.obs}</p>}
            </section>

            <section>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Endereços</h3>
                {novo !== 'end' && <Button variant="ghost" size="sm" onClick={() => setNovo('end')}><Plus className="size-3.5" /> Adicionar</Button>}
              </div>
              {novo === 'end' && <EnderecoForm pessoaId={id} onDone={() => setNovo(null)} />}
              {!p.enderecos.length && novo !== 'end' ? <p className="mt-2 text-sm text-slate-400">Nenhum endereço cadastrado.</p> : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {p.enderecos.map((e: Endereco) => (
                    <li key={e.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                      <div className="flex gap-2.5">
                        <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
                        <div>
                          <p className="font-medium">{e.logradouro}{e.numero ? `, ${e.numero}` : ''}{e.complemento ? ` — ${e.complemento}` : ''}</p>
                          <p className="text-xs text-slate-500">{[e.bairro, `${e.cidade}/${e.uf}`, e.cep && maskCep(e.cep)].filter(Boolean).join(' · ')}</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2"><Badge>{e.tipo.charAt(0) + e.tipo.slice(1).toLowerCase()}</Badge>
                        <ConfirmButton loading={rm.isPending} onConfirm={() => rm.mutate(`/pessoas/${id}/enderecos/${e.id}`)}><Trash2 className="size-3.5" /></ConfirmButton></div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Contatos</h3>
                {novo !== 'cont' && <Button variant="ghost" size="sm" onClick={() => setNovo('cont')}><Plus className="size-3.5" /> Adicionar</Button>}
              </div>
              {novo === 'cont' && <ContatoForm pessoaId={id} onDone={() => setNovo(null)} />}
              {!p.contatos.length && novo !== 'cont' ? <p className="mt-2 text-sm text-slate-400">Nenhum contato cadastrado.</p> : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {p.contatos.map((c: Contato) => (
                    <li key={c.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                      <div>
                        <p className="flex items-center gap-1.5 font-medium">{c.nome ?? 'Sem nome'}{c.cargo && <span className="text-xs font-normal text-slate-400">· {c.cargo}</span>}
                          {c.principal && <Star className="size-3.5 fill-brand-400 text-brand-400" aria-label="Contato principal" />}</p>
                        <p className="mt-0.5 flex flex-wrap gap-x-4 text-xs text-slate-500">
                          {c.telefone && <span className="inline-flex items-center gap-1"><Phone className="size-3" />{c.telefone}</span>}
                          {c.email && <span className="inline-flex items-center gap-1"><Mail className="size-3" />{c.email}</span>}
                        </p>
                      </div>
                      <ConfirmButton loading={rm.isPending} onConfirm={() => rm.mutate(`/pessoas/${id}/contatos/${c.id}`)}><Trash2 className="size-3.5" /></ConfirmButton>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
    </Modal>
  );
}

/* ------------------------------ página ------------------------------ */
export function PessoasPage() {
  const { empresaAtiva } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');
  const [status, setStatus] = useState('ATIVO');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ pessoa: Pessoa | null } | null>(null);
  const [detalhe, setDetalhe] = useState<string | null>(null);
  const [inativar, setInativar] = useState<Pessoa | null>(null);
  const b = useDebounced(busca.trim(), 300);

  const q = useQuery({
    queryKey: ['pessoas', empresaAtiva, b, tipo, status, page],
    queryFn: () => api.get<Paged<Pessoa>>(`/pessoas${qs({ busca: b, tipo, status, page, pageSize: PAGE_SIZE })}`),
    placeholderData: (prev) => prev,
  });

  const inat = useMutation({
    mutationFn: (p: Pessoa) => api.del(`/pessoas/${p.id}`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['pessoas'] }); toast.success('Cadastro inativado'); setInativar(null); },
    onError: (e) => toast.error(e instanceof ApiError ? e.friendly : 'Erro ao inativar'),
  });

  const filtro = (set: (v: string) => void) => (e: { target: { value: string } }) => { set(e.target.value); setPage(1); };

  return (
    <>
      <PageHeader title="Clientes e fornecedores" subtitle="Cadastro de pessoas físicas e jurídicas"
        actions={<Button onClick={() => setForm({ pessoa: null })}><Plus className="size-4" /> Novo cadastro</Button>} />

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input className="pl-8" placeholder="Buscar por nome, fantasia ou CPF/CNPJ…" value={busca} onChange={filtro(setBusca)} aria-label="Buscar" />
          </div>
          <Select className="w-auto" value={tipo} onChange={filtro(setTipo)} aria-label="Filtrar por tipo">
            <option value="">Todos os tipos</option>{Object.entries(tipoLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
          <Select className="w-auto" value={status} onChange={filtro(setStatus)} aria-label="Filtrar por situação">
            <option value="ATIVO">Ativos</option><option value="INATIVO">Inativos</option><option value="">Todos</option>
          </Select>
        </div>

        {q.isLoading ? <div className="grid place-items-center py-16"><Spinner className="size-8" /></div>
          : q.isError ? <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Falha ao carregar'} onRetry={() => void q.refetch()} />
          : !q.data?.data.length ? (
            <EmptyState title={b || tipo ? 'Nada encontrado com esses filtros' : 'Nenhum cadastro ainda'}
              hint={b || tipo ? 'Tente ajustar a busca.' : 'Cadastre seus clientes e fornecedores para usá-los em vendas e compras.'}
              action={!b && !tipo ? <Button size="sm" onClick={() => setForm({ pessoa: null })}><Plus className="size-4" /> Novo cadastro</Button> : undefined} />
          ) : (
            <>
              <Table>
                <thead><tr><Th>CPF / CNPJ</Th><Th>Nome / razão social</Th><Th>Tipo</Th><Th>Situação</Th><Th className="text-right">Ações</Th></tr></thead>
                <tbody>
                  {q.data.data.map((p) => (
                    <tr key={p.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setDetalhe(p.id)}>
                      <Td className="whitespace-nowrap tabular-nums text-slate-600">{formatDocumento(p.documento)}</Td>
                      <Td><p className="font-medium">{p.razaoSocial}</p>{p.nomeFantasia && <p className="text-xs text-slate-400">{p.nomeFantasia}</p>}</Td>
                      <Td><Badge tone="blue">{tipoLabel[p.tipo]}</Badge></Td>
                      <Td><Badge tone={p.status === 'ATIVO' ? 'green' : 'slate'}>{p.status === 'ATIVO' ? 'Ativo' : 'Inativo'}</Badge></Td>
                      <Td className="text-right" >
                        <div className="inline-flex gap-1" onClick={(e) => e.stopPropagation()}>
                          <Button variant="ghost" size="sm" onClick={() => setForm({ pessoa: p })} aria-label={`Editar ${p.razaoSocial}`}><Pencil className="size-3.5" /></Button>
                          {p.status === 'ATIVO' && <Button variant="ghost" size="sm" onClick={() => setInativar(p)} aria-label={`Inativar ${p.razaoSocial}`}><Trash2 className="size-3.5" /></Button>}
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

      {detalhe && <PessoaDrawer id={detalhe} onClose={() => setDetalhe(null)} onEdit={(p) => setForm({ pessoa: p })} />}
      {form && <PessoaForm pessoa={form.pessoa} onClose={() => setForm(null)} onSaved={(p) => { setForm(null); setDetalhe(p.id); }} />}
      <ConfirmModal open={!!inativar} title="Inativar cadastro" danger confirmLabel="Inativar" loading={inat.isPending}
        message={<>Inativar <strong>{inativar?.razaoSocial}</strong>? O histórico é mantido e o cadastro deixa de aparecer nas listas de ativos.</>}
        onClose={() => setInativar(null)} onConfirm={() => inativar && inat.mutate(inativar)} />
    </>
  );
}
