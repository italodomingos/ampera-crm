import { describe, expect, it } from 'vitest';
import { documentoValido, maskCep, maskDocumento, validaCnpj, validaCpf } from './documento';
import { parseDecimal, toField } from './decimal';
import { ApiError, fieldErrors, qs } from './api';
import { money, opt, qty } from './format';

describe('documento', () => {
  it('valida CPF e CNPJ pelos dígitos verificadores', () => {
    expect(validaCnpj('11.222.333/0001-81')).toBe(true);
    expect(validaCnpj('11222333000182')).toBe(false);
    expect(validaCnpj('00000000000000')).toBe(false);
    expect(validaCpf('529.982.247-25')).toBe(true);
    expect(validaCpf('529.982.247-24')).toBe(false);
    expect(validaCpf('111.111.111-11')).toBe(false);
    expect(documentoValido('123')).toBe(false);
  });

  it('aplica máscara enquanto digita (CPF até 11 dígitos, depois CNPJ)', () => {
    expect(maskDocumento('52998224725')).toBe('529.982.247-25');
    expect(maskDocumento('11222333000181')).toBe('11.222.333/0001-81');
    expect(maskDocumento('1122')).toBe('112.2');
    expect(maskDocumento('abc')).toBe('');
    expect(maskCep('74000000')).toBe('74000-000');
  });
});

describe('decimal', () => {
  it('aceita vírgula, ponto e milhar; rejeita lixo', () => {
    expect(parseDecimal('1.234,56')).toBe('1234.56');
    expect(parseDecimal('320,5')).toBe('320.5');
    expect(parseDecimal('12.5')).toBe('12.5');
    expect(parseDecimal('-2')).toBe('-2');
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('1,23456')).toBeNull();
    expect(parseDecimal('')).toBeNull();
  });

  it('formata valor do servidor para o campo', () => {
    expect(toField('319.9000')).toBe('319,90');
    expect(toField('250.0000')).toBe('250,00');
    expect(toField('0.3333')).toBe('0,3333');
    expect(toField(null)).toBe('');
  });
});

describe('format', () => {
  it('moeda, quantidade e opcionais', () => {
    expect(money('450.9')).toMatch(/450,90/);
    expect(money(null)).toBe('—');
    expect(qty('0.3000')).toBe('0,3');
    expect(opt('  ')).toBeUndefined();
    expect(opt(' x ')).toBe('x');
  });
});

describe('api helpers', () => {
  it('qs ignora valores vazios', () => {
    expect(qs({ a: 1, b: '', c: undefined, d: 'x y', e: false })).toBe('?a=1&d=x+y&e=false');
    expect(qs({})).toBe('');
  });

  it('fieldErrors pega a primeira mensagem por campo; ApiError traduz códigos', () => {
    const e = new ApiError(422, 'invalid_input', [
      { path: ['documento'], message: 'inválido' },
      { path: ['documento'], message: 'outra' },
      { path: ['razaoSocial'], message: 'curto' },
    ]);
    expect(fieldErrors(e)).toEqual({ documento: 'inválido', razaoSocial: 'curto' });
    expect(fieldErrors(new Error('x'))).toEqual({});
    expect(new ApiError(409, 'estoque_insuficiente').friendly).toBe('Estoque insuficiente para essa operação.');
  });
});
