import { describe, expect, it } from 'vitest';
import { dividir, fromUnits, mul, parseUnits, round2, sum, toUnits } from './dinheiro';
import { gerarParcelas } from './parcelas';
import { hojeISO, somaDias, dataBR } from './datas';

describe('dinheiro', () => {
  it('converte sem float e arredonda meio para cima', () => {
    expect(fromUnits(toUnits('12.5'))).toBe('12.5000');
    expect(fromUnits(round2(mul(toUnits('3'), toUnits('33.335'))))).toBe('100.0100');
    expect(fromUnits(sum([toUnits('0.1'), toUnits('0.2')]))).toBe('0.3000'); // em float: 0.30000000000000004
    expect(fromUnits(toUnits('-1.5'))).toBe('-1.5000');
  });

  it('aceita formatos brasileiros e rejeita lixo', () => {
    expect(parseUnits('1.234,56')).toBe(toUnits('1234.56'));
    expect(parseUnits('12,5')).toBe(toUnits('12.5'));
    expect(parseUnits('')).toBeNull();
    expect(parseUnits('abc')).toBeNull();
    expect(parseUnits('1,23456')).toBeNull();
  });

  it('divide em parcelas que sempre fecham o total', () => {
    for (const [total, n] of [['100.00', 3], ['1251.70', 7], ['0.10', 3], ['999.99', 12], ['50', 1]] as const) {
      const ps = dividir(toUnits(total), n);
      expect(ps).toHaveLength(n);
      expect(sum(ps)).toBe(toUnits(total));
      expect(ps.slice(0, -1).every((p) => p === ps[0])).toBe(true);
    }
    expect(dividir(toUnits('100.00'), 3).map(fromUnits)).toEqual(['33.3300', '33.3300', '33.3400']);
  });
});

describe('parcelas e datas', () => {
  it('gera vencimentos a cada 30 dias, atravessando virada de mês/ano', () => {
    const p = gerarParcelas(toUnits('300'), 3, '2030-12-15');
    expect(p.map((x) => x.vencimento)).toEqual(['2030-12-15', '2031-01-14', '2031-02-13']);
    expect(p.map((x) => x.valor)).toEqual(['100.0000', '100.0000', '100.0000']);
  });

  it('somaDias e dataBR', () => {
    expect(somaDias('2028-02-28', 2)).toBe('2028-03-01'); // ano bissexto
    expect(dataBR('2030-01-09')).toBe('09/01/2030');
    expect(dataBR(null)).toBe('—');
    expect(hojeISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(hojeISO(1) > hojeISO(0)).toBe(true);
  });
});
