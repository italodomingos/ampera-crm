const BASE = '/api';
export const TOKEN_KEY = 'ampera.token';
export const EMPRESA_KEY = 'ampera.empresa';
export const UNAUTHORIZED_EVENT = 'ampera:unauthorized';

export interface ApiIssue {
  path: (string | number)[];
  message: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public issues: ApiIssue[] = [],
    /** texto pronto para o usuário, quando o servidor/regra de negócio envia um */
    public serverMessage?: string,
  ) {
    super(serverMessage ?? code);
  }

  /** Mensagem legível para o usuário final. */
  get friendly(): string {
    const map: Record<string, string> = {
      estoque_insuficiente: 'Estoque insuficiente para essa operação.',
      conflict: 'Já existe um registro com esses dados (código ou documento duplicado).',
      reference_violation: 'Este registro está em uso e não pode ser alterado dessa forma.',
      invalid_credentials: 'E-mail ou senha inválidos.',
      forbidden_empresa: 'Você não tem acesso a essa empresa.',
      session_revoked: 'Sua sessão expirou. Entre novamente.',
      invalid_input: 'Verifique os campos destacados.',
      internal_error: 'Erro interno no servidor. Tente novamente.',
    };
    return this.serverMessage ?? map[this.code] ?? this.message;
  }
}

export const getToken = () => localStorage.getItem(TOKEN_KEY);

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  const empresa = localStorage.getItem(EMPRESA_KEY);
  if (empresa) headers['x-empresa-id'] = empresa;
  if (body !== undefined) headers['content-type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, 'network', [], 'Sem conexão com o servidor. Verifique se a API está rodando.');
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const json = text ? safeJson(text) : undefined;

  if (!res.ok) {
    const code = (json as any)?.error ?? `http_${res.status}`;
    if (res.status === 401 && token && path !== '/auth/login') window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new ApiError(res.status, code, (json as any)?.issues ?? [], (json as any)?.message);
  }
  return json as T;
}

function safeJson(t: string): unknown {
  try {
    return JSON.parse(t);
  } catch {
    return undefined;
  }
}

export const api = {
  get: <T>(p: string) => request<T>('GET', p),
  post: <T>(p: string, b?: unknown) => request<T>('POST', p, b ?? {}),
  patch: <T>(p: string, b: unknown) => request<T>('PATCH', p, b),
  put: <T>(p: string, b: unknown) => request<T>('PUT', p, b),
  del: <T = void>(p: string) => request<T>('DELETE', p),
};

/** Monta querystring ignorando valores vazios. */
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

/** issues do zod (422) → { campo: mensagem } */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError)) return {};
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const key = String(i.path[0] ?? '_');
    if (!(key in out)) out[key] = i.message;
  }
  return out;
}
