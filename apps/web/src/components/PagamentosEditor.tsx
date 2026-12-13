import { useState, type Dispatch, type SetStateAction } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { fromUnits, parseUnits, sum, toApi } from '../lib/dinheiro';
import { toField } from '../lib/decimal';
import { hojeISO } from '../lib/datas';
import { money } from '../lib/format';
import { formaAPrazo, formaLabel } from '../lib/labels';
import { gerarParcelas } from '../lib/parcelas';
import { Button, Field, Input, Select, Table, Td, Th } from './ui';

export interface Pag { key: number; forma: string; valor: string; vencimento: string }
let seq = 0;
const FORMAS_VISTA = ['DINHEIRO', 'PIX', 'DEBITO', 'CREDITO'];

const valorOf = (p: Pag) => parseUnits(p.valor) ?? 0n;
export const totalLancado = (pags: Pag[]) => sum(pags.map(valorOf));
const linhaOk = (p: Pag) => valorOf(p) > 0n && (!formaAPrazo(p.forma) || /^\d{4}-\d{2}-\d{2}$/.test(p.vencimento));

/** Os pagamentos fecham exatamente o total e todas as linhas estão completas. */
export const pagamentosFecham = (total: bigint, pags: Pag[]) => pags.length > 0 && totalLancado(pags) === total && pags.every(linhaOk);

/** Formato esperado pela API. */
export const paraApi = (pags: Pag[]) => pags.map((p) => ({ forma: p.forma, valor: toApi(parseUnits(p.valor)!), vencimento: formaAPrazo(p.forma) ? p.vencimento : undefined }));

/**
 * Monta os pagamentos de um documento (venda ou compra) até zerar o que falta.
 * `agora` = verbo da tela: "Receber" (venda) ou "Pagar" (compra).
 */
export function PagamentosEditor({ total, pags, setPags, rotuloTotal, agora }: {
  total: bigint; pags: Pag[]; setPags: Dispatch<SetStateAction<Pag[]>>; rotuloTotal: string; agora: 'Receber' | 'Pagar';
}) {
  const [parcelas, setParcelas] = useState('2');
  const [primeiro, setPrimeiro] = useState(hojeISO(30));
  const [formaPrazo, setFormaPrazo] = useState('A_VENCER');
  const restante = total - totalLancado(pags);
  const set = (key: number, patch: Partial<Pag>) => setPags((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  const nParc = Math.max(1, Math.min(48, Number(parcelas) || 1));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-center">
        <div><p className="text-xs text-slate-500">{rotuloTotal}</p><p className="text-lg font-semibold tabular-nums">{money(fromUnits(total))}</p></div>
        <div><p className="text-xs text-slate-500">Já lançado</p><p className="text-lg font-semibold tabular-nums">{money(fromUnits(totalLancado(pags)))}</p></div>
        <div><p className="text-xs text-slate-500">Falta lançar</p>
          <p data-testid="restante" className={`text-lg font-semibold tabular-nums ${restante === 0n ? 'text-emerald-600' : restante < 0n ? 'text-red-600' : 'text-amber-600'}`}>{money(fromUnits(restante))}</p></div>
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{agora} agora (o valor que falta)</p>
        <div className="flex flex-wrap gap-2">
          {FORMAS_VISTA.map((f) => (
            <Button key={f} variant="secondary" size="sm" disabled={restante <= 0n}
              onClick={() => setPags((ps) => [...ps, { key: ++seq, forma: f, valor: toField(fromUnits(restante > 0n ? restante : 0n)), vencimento: '' }])}>{formaLabel[f]}</Button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Parcelar o que falta (gera contas a {agora === 'Receber' ? 'receber' : 'pagar'})</p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Parcelas" className="w-20"><Input inputMode="numeric" value={parcelas} onChange={(e) => setParcelas(e.target.value.replace(/\D/g, ''))} /></Field>
          <Field label="1º vencimento"><Input type="date" value={primeiro} onChange={(e) => setPrimeiro(e.target.value)} /></Field>
          <Field label="Forma"><Select value={formaPrazo} onChange={(e) => setFormaPrazo(e.target.value)}><option value="A_VENCER">A prazo</option><option value="BOLETO">Boleto</option><option value="CHEQUE">Cheque</option></Select></Field>
          <Button variant="secondary" disabled={restante <= 0n || !primeiro}
            onClick={() => setPags((ps) => [...ps, ...gerarParcelas(restante, nParc, primeiro).map((p) => ({ key: ++seq, forma: formaPrazo, valor: toField(p.valor), vencimento: p.vencimento }))])}>
            <Plus className="size-4" /> Gerar {nParc}×
          </Button>
        </div>
      </div>

      {pags.length > 0 && (
        <Table>
          <thead><tr><Th>Forma</Th><Th>Valor (R$)</Th><Th>Vencimento</Th><Th className="w-10"> </Th></tr></thead>
          <tbody>
            {pags.map((p, i) => (
              <tr key={p.key}>
                <Td><Select value={p.forma} aria-label={`Forma do pagamento ${i + 1}`} onChange={(e) => set(p.key, { forma: e.target.value, vencimento: formaAPrazo(e.target.value) ? p.vencimento || hojeISO(30) : '' })}>
                  {Object.entries(formaLabel).filter(([k]) => k !== 'TRANSFERENCIA').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Td>
                <Td><Input inputMode="decimal" aria-label={`Valor do pagamento ${i + 1}`} value={p.valor} error={parseUnits(p.valor) === null || valorOf(p) <= 0n} onChange={(e) => set(p.key, { valor: e.target.value })} /></Td>
                <Td>{formaAPrazo(p.forma) ? <Input type="date" aria-label={`Vencimento do pagamento ${i + 1}`} value={p.vencimento} error={!p.vencimento} onChange={(e) => set(p.key, { vencimento: e.target.value })} /> : <span className="text-xs text-slate-400">à vista</span>}</Td>
                <Td><Button variant="ghost" size="sm" aria-label={`Remover pagamento ${i + 1}`} onClick={() => setPags((ps) => ps.filter((x) => x.key !== p.key))}><Trash2 className="size-3.5" /></Button></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {restante < 0n && <p className="text-sm text-red-600">Os pagamentos passam do total em {money(fromUnits(-restante))}.</p>}
    </div>
  );
}
