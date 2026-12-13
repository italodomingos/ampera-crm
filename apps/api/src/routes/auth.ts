import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import argon2 from 'argon2';
import { db, usuarios, sessoes, usuarioEmpresas } from '@ampera/db';
import type { AuthPayload } from '../types.js';

const loginSchema = z.object({
  email: z.string().email().transform((e) => e.toLowerCase()),
  senha: z.string().min(6),
});

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const DUMMY_HASH = await argon2.hash('dummy-password-for-timing');
const PUBLIC_ROUTES = new Set(['/auth/login', '/health', '/']);

export async function registerAuthRoutes(app: FastifyInstance) {
  // Todo request (exceto rotas públicas) precisa de sessão válida; define req.auth e req.empresaId.
  app.addHook('onRequest', async (req, reply) => {
    if (PUBLIC_ROUTES.has(req.routeOptions.url ?? '')) return;
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) return reply.code(401).send({ error: 'unauthorized' });
    const token = auth.slice(7);

    let payload: AuthPayload;
    try {
      payload = app.jwt.verify<AuthPayload>(token);
    } catch {
      return reply.code(401).send({ error: 'unauthorized' });
    }

    // Assinatura válida não basta: a sessão precisa existir, não estar revogada nem expirada.
    const [sessao] = await db()
      .select({ id: sessoes.id })
      .from(sessoes)
      .where(and(eq(sessoes.tokenHash, hashToken(token)), isNull(sessoes.revogadaEm), gt(sessoes.expiraEm, new Date())))
      .limit(1);
    if (!sessao) return reply.code(401).send({ error: 'session_revoked' });

    // Empresa ativa: header X-Empresa-Id só vale se o usuário tem acesso a ela.
    const pedida = req.headers['x-empresa-id'];
    let empresaId = payload.empresaId;
    if (typeof pedida === 'string' && pedida.length > 0) {
      if (!payload.empresas.includes(pedida)) return reply.code(403).send({ error: 'forbidden_empresa' });
      empresaId = pedida;
    }
    req.auth = payload;
    req.empresaId = empresaId;
  });

  app.post('/auth/login', async (req, reply) => {
    const { email, senha } = loginSchema.parse(req.body);

    const [user] = await db().select().from(usuarios).where(eq(usuarios.email, email)).limit(1);
    // Hash real e descartável: mantém o tempo de resposta parecido quando o usuário não existe.
    const hash = user?.senhaHash ?? DUMMY_HASH;
    const ok = await argon2.verify(hash, senha).catch(() => false);
    if (!user || !ok || !user.ativo || user.status !== 'ATIVO') {
      return reply.code(401).send({ error: 'invalid_credentials' });
    }

    const links = await db().select().from(usuarioEmpresas).where(eq(usuarioEmpresas.usuarioId, user.id));
    const empresas = [...new Set([user.empresaId, ...links.map((l) => l.empresaId)])];

    const payload: AuthPayload = { sub: user.id, email: user.email, nome: user.nome, empresaId: user.empresaId, empresas };
    // jti único: sem ele, dois logins no mesmo segundo geram o mesmo token e o logout de um revogaria o outro.
    const token = app.jwt.sign(payload, { jti: randomUUID() });

    await db().insert(sessoes).values({
      usuarioId: user.id,
      tokenHash: hashToken(token),
      userAgent: String(req.headers['user-agent'] ?? ''),
      ipOrigem: req.ip,
      expiraEm: new Date(Date.now() + 8 * 3600 * 1000),
    });
    await db().update(usuarios).set({ ultimoLoginEm: new Date() }).where(eq(usuarios.id, user.id));

    return { token, usuario: { id: user.id, email: user.email, nome: user.nome, empresaId: user.empresaId, empresas } };
  });

  app.post('/auth/logout', async (req) => {
    const token = req.headers.authorization!.slice(7);
    await db().update(sessoes).set({ revogadaEm: new Date() }).where(eq(sessoes.tokenHash, hashToken(token)));
    return { ok: true };
  });

  app.get('/auth/me', async (req) => ({ ...req.auth, empresaAtiva: req.empresaId }));
}
