import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { api, qs } from '../lib/api';
import { formatDocumento } from '../lib/documento';
import { useDebounced } from '../lib/hooks';
import type { Paged, Pessoa } from '../lib/types';
import { Input, Spinner } from './ui';

export type PessoaRef = Pick<Pessoa, 'id' | 'razaoSocial' | 'documento'>;

/** Busca cliente/fornecedor ativo por nome ou documento no servidor. */
export function PessoaPicker({ value, onChange, error, placeholder = 'Buscar por nome ou CPF/CNPJ…' }: {
  value: PessoaRef | null;
  onChange(p: Pessoa | null): void;
  error?: boolean;
  placeholder?: string;
}) {
  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(false);
  const busca = useDebounced(texto.trim(), 250);
  const box = useRef<HTMLDivElement>(null);

  const q = useQuery({
    queryKey: ['picker-pessoas', busca],
    queryFn: () => api.get<Paged<Pessoa>>(`/pessoas${qs({ busca, status: 'ATIVO', pageSize: 8 })}`),
    enabled: aberto && busca.length >= 1,
  });

  useEffect(() => {
    const fora = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setAberto(false);
    document.addEventListener('mousedown', fora);
    return () => document.removeEventListener('mousedown', fora);
  }, []);

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
        <span className="truncate"><span className="font-medium">{value.razaoSocial}</span> <span className="text-xs text-slate-400">{formatDocumento(value.documento)}</span></span>
        <button type="button" onClick={() => { onChange(null); setTexto(''); }} aria-label="Trocar cliente" className="ml-2 text-slate-400 hover:text-slate-600"><X className="size-4" /></button>
      </div>
    );
  }
  return (
    <div ref={box} className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
      <Input className="pl-8" error={error} value={texto} placeholder={placeholder} role="combobox" aria-expanded={aberto} aria-autocomplete="list"
        onFocus={() => setAberto(true)} onChange={(e) => { setTexto(e.target.value); setAberto(true); }} />
      {aberto && busca.length >= 1 && (
        <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg" role="listbox">
          {q.isFetching && !q.data ? <li className="grid place-items-center py-3"><Spinner /></li>
            : !q.data?.data.length ? <li className="px-3 py-2 text-sm text-slate-400">Nenhum cadastro encontrado</li>
            : q.data.data.map((p) => (
              <li key={p.id} role="option" aria-selected={false}>
                <button type="button" className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50"
                  onClick={() => { onChange(p); setTexto(''); setAberto(false); }}>
                  <span className="truncate font-medium">{p.razaoSocial}</span>
                  <span className="shrink-0 text-xs text-slate-400">{formatDocumento(p.documento)}</span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
