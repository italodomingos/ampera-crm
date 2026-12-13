/** Remove tudo que não é dígito. */
export const soDigitos = (s: string) => s.replace(/\D/g, '');

export function validaCpf(input: string): boolean {
  const c = soDigitos(input);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(c[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}

export function validaCnpj(input: string): boolean {
  const c = soDigitos(input);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const dv = (len: number) => {
    const pesos = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(c[i]) * pesos[i]!;
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
}

export function tipoDocumento(input: string): 'CPF' | 'CNPJ' | null {
  const c = soDigitos(input);
  if (c.length === 11 && validaCpf(c)) return 'CPF';
  if (c.length === 14 && validaCnpj(c)) return 'CNPJ';
  return null;
}
