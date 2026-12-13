import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Hammer, PackageCheck, Search, ThumbsUp, Undo2 } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { dataBR } from '../lib/datas';
import { formatDocumento } from '../lib/documento';
import { dateTime } from '../lib/format';
import { statusGarantiaLabel, statusGarantiaTom, statusOSLabel, statusOSTom } from '../lib/labels';
import type { GarantiaDetalhe, LocalEstoque, Produto } from '../lib/types';
import { Badge, Button, Card, ErrorState, Field, Input, Select, Spinner, Textarea, cx } from '../components/ui';
import { Modal } from '../components/Modal';
import { ProductPicker } from '../components/ProductPicker';
import { useToast } from '../components/Toast';
import { useAuth } from '../lib/auth';

type Acao = null | 'decidir' | 'trocar' | 'concerto' | 'devolver';

export function GarantiaDetalhePage() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { empresaAtiva } = useAuth();
  const [acao, setAcao] = useState<Acao>(null);
  const q = useQuery({ queryKey: ['garantia', id], queryFn: () => api.get<GarantiaDetalhe>(`/garantias/${id}`) });

  const concluiu = (msg: string) => { void qc.invalidateQueries({ queryKey: ['garantia', id] }); void qc.invalidateQueries({ queryKey: ['garantias'] }); void qc.invalidateQueries({ queryKey: ['resumo-garantias'] }); void qc.invalidateQueries({ queryKey: ['ordens-servico'] }); void qc.invalidateQueries({ queryKey: ['saldos'] }); toast.success(msg); setAcao(null); };
  const analisar = useMutation({
    mutationFn: () => api.post(`/garantias/${id}/analisar`, {}),
    onSuccess: () => concluiu('Garantia em análise'),
    onError: (e) => toast.error(e instanceof ApiError ? e.friendly : 'Erro'),
  });

  if (q.isLoading) return <div className="grid place-items-center py-24"><Spinner className="size-8" /></div>;
  if (q.isError || !q.data) return <ErrorState message={q.error instanceof ApiError ? q.error.friendly : 'Garantia não encontrada'} onRetry={() => nav('/garantias')} />;
  const g = q.data;
  const pode = (s: string) => g.proximos.includes(s as never);

  return (
    <>
      <Link to="/garantias" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="size-4" /> Garantias</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3"><h1 className="font-mono text-xl font-semibold tracking-tight">{g.codigo}</h1><Badge tone={statusGarantiaTom[g.status]}>{statusGarantiaLabel[g.status]}</Badge></div>
          <p className="mt-1 text-sm text-slate-500">{g.clienteNome} · {formatDocumento(g.clienteDocumento)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {g.status === 'ATIVA' && <Button variant="secondary" loading={analisar.isPending} onClick={() => analisar.mutate()}><Search className="size-4" /> Iniciar análise</Button>}
          {(g.status === 'ATIVA' || g.status === 'EM_ANALISE') && <Button onClick={() => setAcao('decidir')}><ThumbsUp className="size-4" /> Registrar laudo e decidir</Button>}
          {g.status === 'APROVADA' && <>
            <Button variant="secondary" onClick={() => setAcao('concerto')}><Hammer className="size-4" /> Enviar para concerto</Button>
            <Button onClick={() => setAcao('trocar')}><PackageCheck className="size-4" /> Trocar bateria</Button>
          </>}
          {g.status === 'NEGADA' && <Button variant="secondary" onClick={() => setAcao('devolver')}><Undo2 className="size-4" /> Devolver ao cliente</Button>}
        </div>
      </div>

      {g.foraDoPrazo && g.status !== 'ENCERRADA' && g.status !== 'DEVOLVIDA' && (
        <div className="mb-4 flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"><AlertTriangle className="size-4" /> Aberta fora do prazo: a garantia venceu em {dataBR(g.validadeAte)}. Aprovar exige autorização de exceção.</div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4 lg:col-span-2">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-slate-500">Produto</dt><dd className="font-medium">{g.produtoDescricao} <span className="text-xs text-slate-400">{g.produtoCodigo}</span></dd></div>
            <div><dt className="text-xs text-slate-500">Venda</dt><dd><Link to={`/vendas/${g.vendaId}`} className="font-mono font-medium hover:underline">{g.vendaNumero}</Link> · {dataBR(g.dataVenda)}</dd></div>
            <div><dt className="text-xs text-slate-500">Garantia até</dt><dd className="font-medium">{dataBR(g.validadeAte)}</dd></div>
            <div><dt className="text-xs text-slate-500">Aberta em</dt><dd>{dataBR(g.dataAbertura)}{g.dataEncerramento ? ` · encerrada em ${dataBR(g.dataEncerramento)}` : ''}</dd></div>
            <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Defeito relatado</dt><dd className="whitespace-pre-wrap">{g.defeito}</dd></div>
            {g.laudoTecnico && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Laudo técnico</dt><dd className="whitespace-pre-wrap">{g.laudoTecnico}</dd></div>}
            {g.produtoTrocado && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Trocada por</dt><dd className="font-medium">{g.produtoTrocado.descricao} <span className="text-xs text-slate-400">{g.produtoTrocado.codigo}</span></dd></div>}
            {g.ordens.length > 0 && <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Ordem de serviço</dt><dd className="flex flex-wrap gap-2">{g.ordens.map((o) => <Link key={o.id} to="/ordens-servico" className="inline-flex items-center gap-2 hover:underline"><span className="font-mono">{o.numero}</span><Badge tone={statusOSTom[o.status]}>{statusOSLabel[o.status]}</Badge></Link>)}</dd></div>}
          </dl>
        </Card>
        <Card className="p-4">
          <h2 className="mb-3 text-sm font-semibold">Histórico</h2>
          <ol className="space-y-3 border-l border-slate-200 pl-4">
            {g.eventos.map((e) => (
              <li key={e.id} className="relative text-sm">
                <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-brand-500" />
                <p className="font-medium">{statusGarantiaLabel[e.statusPara]}</p>
                {e.texto && <p className="whitespace-pre-wrap text-slate-600">{e.texto}</p>}
                <p className="text-xs text-slate-400">{dateTime(e.criadoEm)}{e.usuarioNome ? ` · ${e.usuarioNome}` : ''}</p>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {acao === 'decidir' && <DecidirModal g={g} onClose={() => setAcao(null)} onOk={concluiu} />}
      {acao === 'trocar' && <TrocarModal g={g} empresa={empresaAtiva} onClose={() => setAcao(null)} onOk={concluiu} />}
      {acao === 'concerto' && <ConcertoModal g={g} onClose={() => setAcao(null)} onOk={concluiu} />}
      {acao === 'devolver' && <DevolverModal g={g} onClose={() => setAcao(null)} onOk={concluiu} />}
    </>
  );
}

interface ModalProps { g: GarantiaDetalhe; onClose(): void; onOk(msg: string): void }

/** Pequeno helper: mutation de POST que mostra o erro do servidor dentro do modal. */
function useAcao(g: GarantiaDetalhe, caminho: string, ok: string, onOk: (m: string) => void) {
  const [erro, setErro] = useState('');
  const m = useMutation({
    mutationFn: (body: object) => api.post(`/garantias/${g.id}/${caminho}`, body),
    onSuccess: () => onOk(ok),
    onError: (e) => setErro(e instanceof ApiError ? e.friendly : 'Erro ao salvar'),
  });
  return { erro, setErro, m };
}

function Erro({ texto }: { texto: string }) {
  return texto ? <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{texto}</div> : null;
}

function DecidirModal({ g, onClose, onOk }: ModalProps) {
  const [decisao, setDecisao] = useState<'APROVAR' | 'NEGAR'>('APROVAR');
  const [laudo, setLaudo] = useState('');
  const [excecao, setExcecao] = useState(false);
  const { erro, setErro, m } = useAcao(g, 'decidir', 'Decisão registrada', onOk);
  const precisaExcecao = g.foraDoPrazo && decisao === 'APROVAR';
  return (
    <Modal open onClose={onClose} title="Laudo técnico e decisão"
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button>
        <Button variant={decisao === 'NEGAR' ? 'danger' : 'primary'} loading={m.isPending} disabled={laudo.trim().length < 5 || (precisaExcecao && !excecao)}
          onClick={() => { setErro(''); m.mutate({ decisao, laudoTecnico: laudo.trim(), autorizarForaDoPrazo: excecao }); }}>{decisao === 'APROVAR' ? 'Aprovar garantia' : 'Negar garantia'}</Button></>}>
      <div className="space-y-4">
        <Erro texto={erro} />
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Decisão">
          {(['APROVAR', 'NEGAR'] as const).map((d) => (
            <label key={d} className={cx('cursor-pointer rounded-md border px-3 py-2 text-sm', decisao === d ? 'border-brand-500 bg-brand-50 font-medium' : 'border-slate-200')}>
              <input type="radio" className="mr-2" name="decisao" checked={decisao === d} onChange={() => setDecisao(d)} />{d === 'APROVAR' ? 'Defeito procedente (aprovar)' : 'Defeito improcedente (negar)'}
            </label>
          ))}
        </div>
        <Field label="Laudo técnico" required hint="Registre o que foi constatado no teste da bateria."><Textarea rows={4} value={laudo} onChange={(e) => setLaudo(e.target.value)} /></Field>
        {precisaExcecao && (
          <label className="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            <input type="checkbox" className="mt-0.5" checked={excecao} onChange={(e) => setExcecao(e.target.checked)} />
            <span>A garantia venceu em {dataBR(g.validadeAte)}. Autorizo aprovar <strong>como exceção</strong>; isso fica registrado no histórico.</span>
          </label>
        )}
      </div>
    </Modal>
  );
}

function TrocarModal({ g, empresa, onClose, onOk }: ModalProps & { empresa: string | null }) {
  const [produto, setProduto] = useState<Pick<Produto, 'id' | 'codigo' | 'descricao'> | null>(null);
  const [localId, setLocalId] = useState('');
  const [obs, setObs] = useState('');
  const locais = useQuery({ queryKey: ['locais', empresa], queryFn: () => api.get<LocalEstoque[]>('/locais-estoque') });
  const ativos = (locais.data ?? []).filter((l) => l.ativo);
  const { erro, setErro, m } = useAcao(g, 'resolver', 'Bateria trocada — garantia encerrada', onOk);
  return (
    <Modal open onClose={onClose} title="Trocar bateria"
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button>
        <Button loading={m.isPending} disabled={!produto || !(localId || ativos.length === 1)} onClick={() => { setErro(''); m.mutate({ desfecho: 'TROCA', produtoTrocadoId: produto!.id, localId: localId || ativos[0]!.id, obs: obs.trim() || undefined }); }}>Confirmar troca</Button></>}>
      <div className="space-y-4">
        <Erro texto={erro} />
        <p className="text-sm text-slate-600">A bateria nova sai do estoque e a garantia é encerrada.</p>
        <Field label="Bateria entregue ao cliente" required><ProductPicker value={produto} onChange={setProduto} /></Field>
        <Field label="Tirar do estoque de" required>
          <Select value={localId || (ativos.length === 1 ? ativos[0]!.id : '')} onChange={(e) => setLocalId(e.target.value)} aria-label="Local de estoque">
            <option value="">Escolha o local…</option>{ativos.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </Select>
        </Field>
        <Field label="Observação"><Input value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function ConcertoModal({ g, onClose, onOk }: ModalProps) {
  const [tecnico, setTecnico] = useState('');
  const [prioridade, setPrioridade] = useState('NORMAL');
  const [obs, setObs] = useState('');
  const { erro, setErro, m } = useAcao(g, 'resolver', 'Ordem de serviço criada', onOk);
  return (
    <Modal open onClose={onClose} title="Enviar para concerto"
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button><Button loading={m.isPending} onClick={() => { setErro(''); m.mutate({ desfecho: 'CONCERTO', tecnico: tecnico.trim() || undefined, prioridade, obs: obs.trim() || undefined }); }}>Criar ordem de serviço</Button></>}>
      <div className="space-y-4">
        <Erro texto={erro} />
        <p className="text-sm text-slate-600">Abre uma ordem de serviço para a bateria. Ao concluí-la, a garantia é encerrada automaticamente.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Técnico responsável"><Input value={tecnico} onChange={(e) => setTecnico(e.target.value)} /></Field>
          <Field label="Prioridade"><Select value={prioridade} onChange={(e) => setPrioridade(e.target.value)} aria-label="Prioridade"><option value="BAIXA">Baixa</option><option value="NORMAL">Normal</option><option value="ALTA">Alta</option><option value="URGENTE">Urgente</option></Select></Field>
        </div>
        <Field label="Observação"><Input value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function DevolverModal({ g, onClose, onOk }: ModalProps) {
  const [obs, setObs] = useState('');
  const { erro, setErro, m } = useAcao(g, 'resolver', 'Bateria devolvida ao cliente', onOk);
  return (
    <Modal open onClose={onClose} title="Devolver ao cliente" size="sm"
      footer={<><Button variant="ghost" onClick={onClose}>Voltar</Button><Button loading={m.isPending} onClick={() => { setErro(''); m.mutate({ desfecho: 'DEVOLUCAO', obs: obs.trim() || undefined }); }}>Confirmar devolução</Button></>}>
      <div className="space-y-4">
        <Erro texto={erro} />
        <p className="text-sm text-slate-600">A garantia foi negada. Confirme que a bateria foi entregue de volta a <strong>{g.clienteNome}</strong>.</p>
        <Field label="Observação"><Input value={obs} onChange={(e) => setObs(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
