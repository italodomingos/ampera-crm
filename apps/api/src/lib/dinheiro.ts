/**
 * Aritmética decimal exata (escala 4) sobre bigint — nunca float. Valores trafegam como string ("12.3400").
 */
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

/** Divisão inteira arredondando meio para longe do zero. */
function roundDiv(n: bigint, d: bigint): bigint {
  const neg = n < 0n;
  const a = neg ? -n : n;
  const q = (a + d / 2n) / d;
  return neg ? -q : q;
}

export const mul = (a: bigint, b: bigint) => roundDiv(a * b, F);
/** Arredonda para centavos (2 casas), mantendo a escala 4. */
export const round2 = (n: bigint) => roundDiv(n, 100n) * 100n;
export const sum = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n);
