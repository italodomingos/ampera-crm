const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });
const dt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export const money = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '—' : brl.format(Number(v)));
export const qty = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '—' : num.format(Number(v)));
export const dateTime = (v: string | Date | null | undefined) => (v ? dt.format(new Date(v)) : '—');

/** '' → undefined (campos opcionais não vão como string vazia para a API). */
export const opt = (v: string): string | undefined => (v.trim() === '' ? undefined : v.trim());
