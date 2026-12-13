/** Data de hoje no fuso do Brasil, deslocada por `dias`, no formato AAAA-MM-DD. */
export function hojeISO(dias = 0): string {
  const brasilia = new Date(Date.now() - 3 * 3600_000);
  brasilia.setUTCDate(brasilia.getUTCDate() + dias);
  return brasilia.toISOString().slice(0, 10);
}

/** Soma dias a uma data AAAA-MM-DD (aritmética em UTC, sem surpresas de fuso/horário de verão). */
export function somaDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function dataBR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
