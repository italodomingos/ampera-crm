const pad = (n: number) => String(n).padStart(2, '0');

/** Data (AAAA-MM-DD) no fuso do negócio. O Brasil não tem horário de verão desde 2019, então UTC-3 fixo é exato. */
export const dataBR = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
export const hojeBRiso = () => dataBR(new Date());

/** Soma meses a AAAA-MM-DD sem estourar o fim do mês (31/01 + 1 mês = 28/02 ou 29/02). */
export function somaMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + meses;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const ultimoDia = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, ultimoDia))}`;
}

/** AAAA-MM-DD -> DD/MM/AAAA, para textos gravados no histórico. */
export const brData = (iso: string) => iso.split('-').reverse().join('/');
