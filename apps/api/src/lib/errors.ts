/** Regra de negócio violada: vira resposta HTTP com `error` (código estável) e `message` (texto para o usuário). */
export class RegraNegocio extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public detail?: unknown,
  ) {
    super(message);
  }
}
