/** Aceita "1.234,56", "1234,56" ou "1234.56" e devolve "1234.56" (ou null se inválido). */
export function parseDecimal(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return /^-?\d+(\.\d{1,4})?$/.test(norm) ? norm : null;
}

/** Valor do servidor ("319.9000") → texto de campo ("319,90"): mínimo 2 casas, até 4 se necessário. Sem aritmética de float. */
export function toField(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  const [int = '0', frac = ''] = String(v).split('.');
  return `${int},${frac.replace(/0+$/, '').padEnd(2, '0')}`;
}
