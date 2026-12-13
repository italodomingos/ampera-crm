/** Aritmética decimal exata (escala 4) sobre bigint — espelho de apps/api/src/lib/dinheiro.ts. */
const F = 10_000n;

export function toUnits(s: string): bigint {
  const m = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(s.trim());
  if (!m) throw new Error(`decimal inválido: ${s}`);
  const v = BigInt(m[2]!) * F + BigInt((m[3] ?? '').padEnd(4, '0'));
  return m[1] ? -v : v;
}

export function fromUnits(n: bigint): string {
  const neg = n < 0n;
  const a = neg ? -n : n;
  return `${neg ? '-' : ''}${a / F}.${(a % F).toString().padStart(4, '0')}`;
}

function roundDiv(n: bigint, d: bigint): bigint {
  const neg = n < 0n;
  const a = neg ? -n : n;
  const q = (a + d / 2n) / d;
  return neg ? -q : q;
}

export const mul = (a: bigint, b: bigint) => roundDiv(a * b, F);
export const round2 = (n: bigint) => roundDiv(n, 100n) * 100n;
export const sum = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n);

/** Texto do usuário ("1.234,56", "12,5", "12.5") → unidades; null se inválido. */
export function parseUnits(input: string): bigint | null {
  const s = input.trim();
  if (!s) return null;
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return /^-?\d+(\.\d{1,4})?$/.test(norm) ? toUnits(norm) : null;
}

/** Unidades → string decimal para a API ("1251.7000"). */
export const toApi = fromUnits;

/** Divide `total` em `n` parcelas iguais; a diferença de centavos vai para a última. */
export function dividir(total: bigint, n: number): bigint[] {
  if (n < 1) return [];
  const base = (total / BigInt(n) / 100n) * 100n; // trunca em centavos
  const parcelas = Array.from({ length: n }, () => base);
  parcelas[n - 1] = total - base * BigInt(n - 1);
  return parcelas;
}
