import 'fastify';
import '@fastify/jwt';

export interface AuthPayload {
  sub: string;
  email: string;
  nome: string;
  /** empresa padrão do usuário */
  empresaId: string;
  /** todas as empresas que o usuário pode acessar (inclui a padrão) */
  empresas: string[];
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AuthPayload;
    user: AuthPayload;
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    /** empresa ativa da requisição (validada contra o token) */
    empresaId?: string;
    auth?: AuthPayload;
  }
}
