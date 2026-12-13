import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CheckCircle2, XCircle, X } from 'lucide-react';

type Kind = 'success' | 'error';
interface Item { id: number; kind: Kind; msg: string }
interface ToastApi { success(m: string): void; error(m: string): void }

const Ctx = createContext<ToastApi | null>(null);
let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const dismiss = useCallback((id: number) => setItems((s) => s.filter((i) => i.id !== id)), []);
  const push = useCallback(
    (kind: Kind, msg: string) => {
      const id = ++seq;
      setItems((s) => [...s, { id, kind, msg }]);
      setTimeout(() => dismiss(id), kind === 'error' ? 6000 : 3500);
    },
    [dismiss],
  );
  const api: ToastApi = { success: (m) => push('success', m), error: (m) => push('error', m) };

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-80 flex-col gap-2" role="status" aria-live="polite">
        {items.map((i) => (
          <div
            key={i.id}
            className={`pointer-events-auto flex items-start gap-2 rounded-lg border bg-white p-3 text-sm shadow-lg ${
              i.kind === 'error' ? 'border-red-200' : 'border-emerald-200'
            }`}
          >
            {i.kind === 'error' ? <XCircle className="mt-0.5 size-4 shrink-0 text-red-500" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />}
            <span className="flex-1">{i.msg}</span>
            <button onClick={() => dismiss(i.id)} aria-label="Fechar" className="text-slate-400 hover:text-slate-600">
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useToast fora do ToastProvider');
  return c;
}
