import { z } from 'zod';
import { RegraNegocio } from './errors.js';
import { fromUnits, sum, toUnits } from './dinheiro.js';
import { decPositivo } from './http.js';

export const FORMAS = ['DINHEIRO', 'PIX', 'DEBITO', 'CREDITO', 'BOLETO', 'CHEQUE', 'A_VENCER'] as const;
/** Formas que não são pagas na hora: geram título (a receber/a pagar) e exigem vencimento. */
export const A_PRAZO = new Set<string>(['BOLETO', 'CHEQUE', 'A_VENCER']);

export const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(s)), 'data inválida');

export const pagamentoSchema = z
  .object({ forma: z.enum(FORMAS), valor: decPositivo, vencimento: dataISO.optional(), parcela: z.number().int().min(1).optional() })
  .superRefine((p, ctx) => {
    if (A_PRAZO.has(p.forma) && !p.vencimento) ctx.addIssue({ code: 'custom', path: ['vencimento'], message: 'informe o vencimento' });
  });

export const pagamentosSchema = z.array(pagamentoSchema).min(1, 'informe ao menos um pagamento').max(48);
export type Pagamento = z.infer<typeof pagamentoSchema>;

/** A soma dos pagamentos precisa fechar exatamente com o total (em centavos exatos). */
export function conferirPagamentos(pagamentos: Pagamento[], total: bigint) {
  const pago = sum(pagamentos.map((p) => toUnits(p.valor)));
  if (pago !== total) {
    throw new RegraNegocio(422, 'pagamento_diferente_do_total', `A soma dos pagamentos (${fromUnits(pago)}) é diferente do total (${fromUnits(total)}).`, { total: fromUnits(total), pago: fromUnits(pago) });
  }
}

/** À vista primeiro, depois por vencimento. */
export const ordenarPagamentos = (ps: Pagamento[]) => [...ps].sort((a, b) => (a.vencimento ?? '').localeCompare(b.vencimento ?? ''));
