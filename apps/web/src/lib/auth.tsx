import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, EMPRESA_KEY, TOKEN_KEY, UNAUTHORIZED_EVENT } from './api';
import type { Empresa, Usuario } from './types';

interface AuthCtx {
  usuario: Usuario | null;
  /** false enquanto valida o token salvo (evita piscar a tela de login) */
  ready: boolean;
  empresaAtiva: string | null;
  empresas: Empresa[];
  login(email: string, senha: string): Promise<void>;
  logout(): Promise<void>;
  setEmpresa(id: string): void;
}

const Ctx = createContext<AuthCtx | null>(null);

interface Me {
  sub: string;
  email: string;
  nome: string;
  empresaId: string;
  empresas: string[];
  empresaAtiva: string;
}

const toUsuario = (m: Me): Usuario => ({ id: m.sub, email: m.email, nome: m.nome, empresaId: m.empresaId, empresas: m.empresas });

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [empresaAtiva, setEmpresaAtiva] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(EMPRESA_KEY);
    setUsuario(null);
    setEmpresaAtiva(null);
    qc.clear();
  }, [qc]);

  // Restaura a sessão ao abrir o app: valida o token salvo no servidor.
  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!localStorage.getItem(TOKEN_KEY)) return setReady(true);
      try {
        let me: Me;
        try {
          me = await api.get<Me>('/auth/me');
        } catch (e) {
          // empresa salva que o usuário não acessa mais: tenta de novo com a padrão
          if (e instanceof ApiError && e.code === 'forbidden_empresa') {
            localStorage.removeItem(EMPRESA_KEY);
            me = await api.get<Me>('/auth/me');
          } else throw e;
        }
        if (!vivo) return;
        setUsuario(toUsuario(me));
        setEmpresaAtiva(me.empresaAtiva);
      } catch {
        if (vivo) clearSession();
      } finally {
        if (vivo) setReady(true);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [clearSession]);

  // Qualquer 401 vindo da API derruba a sessão local.
  useEffect(() => {
    const on = () => clearSession();
    window.addEventListener(UNAUTHORIZED_EVENT, on);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, on);
  }, [clearSession]);

  const login = useCallback(
    async (email: string, senha: string) => {
      const r = await api.post<{ token: string; usuario: Usuario }>('/auth/login', { email, senha });
      localStorage.setItem(TOKEN_KEY, r.token);
      localStorage.removeItem(EMPRESA_KEY);
      qc.clear();
      setUsuario(r.usuario);
      setEmpresaAtiva(r.usuario.empresaId);
    },
    [qc],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* sessão já inválida: segue o logout local */
    }
    clearSession();
  }, [clearSession]);

  const setEmpresa = useCallback(
    (id: string) => {
      localStorage.setItem(EMPRESA_KEY, id);
      setEmpresaAtiva(id);
      qc.clear(); // nunca reaproveitar cache de outra empresa
    },
    [qc],
  );

  const { data: empresas = [] } = useQuery({
    queryKey: ['empresas', usuario?.id],
    queryFn: () => api.get<Empresa[]>('/empresas'),
    enabled: !!usuario,
    staleTime: 5 * 60_000,
  });

  const value = useMemo<AuthCtx>(
    () => ({ usuario, ready, empresaAtiva, empresas, login, logout, setEmpresa }),
    [usuario, ready, empresaAtiva, empresas, login, logout, setEmpresa],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fora do AuthProvider');
  return c;
}
