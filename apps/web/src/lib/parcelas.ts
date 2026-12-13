import { dividir, fromUnits } from './dinheiro';
import { somaDias } from './datas';

export interface ParcelaGerada {
  valor: string;
  vencimento: string;
}

/** Gera `n` parcelas do valor restante, a cada `intervalo` dias a partir de `primeiro` (a soma sempre fecha o total). */
export function gerarParcelas(total: bigint, n: number, primeiro: string, intervalo = 30): ParcelaGerada[] {
  return dividir(total, n).map((v, i) => ({ valor: fromUnits(v), vencimento: somaDias(primeiro, i * intervalo) }));
}
