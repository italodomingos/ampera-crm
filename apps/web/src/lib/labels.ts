import type { StatusGarantia, StatusOS } from './types';
import type { StatusCompra, StatusTitulo, StatusVenda } from './types';

export const statusVendaLabel: Record<StatusVenda, string> = { ABERTA: 'Aberta', CONCLUIDA: 'Concluída', CANCELADA: 'Cancelada' };
export const statusVendaTom = { ABERTA: 'amber', CONCLUIDA: 'green', CANCELADA: 'slate' } as const;

export const formaLabel: Record<string, string> = {
  DINHEIRO: 'Dinheiro', PIX: 'PIX', DEBITO: 'Cartão de débito', CREDITO: 'Cartão de crédito', BOLETO: 'Boleto', CHEQUE: 'Cheque', A_VENCER: 'A prazo', TRANSFERENCIA: 'Transferência',
};
/** Formas que geram título em Contas a Receber (devem ter vencimento). */
export const formaAPrazo = (f: string) => f === 'BOLETO' || f === 'CHEQUE' || f === 'A_VENCER';

export const statusTituloLabel: Record<StatusTitulo, string> = { ABERTO: 'Em aberto', PAGO: 'Pago', BAIXADO: 'Baixado', ESTORNADO: 'Estornado', CANCELADO: 'Cancelado' };
export const statusTituloTom = { ABERTO: 'amber', PAGO: 'green', BAIXADO: 'green', ESTORNADO: 'slate', CANCELADO: 'slate' } as const;

export const statusCompraLabel: Record<StatusCompra, string> = { ABERTA: 'Aberta', PARCIAL: 'Recebida em parte', RECEBIDA: 'Recebida', CANCELADA: 'Cancelada' };
export const statusCompraTom = { ABERTA: 'amber', PARCIAL: 'blue', RECEBIDA: 'green', CANCELADA: 'slate' } as const;

export const statusGarantiaLabel: Record<StatusGarantia, string> = {
  ATIVA: 'Aberta', EM_ANALISE: 'Em análise', APROVADA: 'Aprovada', NEGADA: 'Negada', EM_CONCERTO: 'Em concerto', DEVOLVIDA: 'Devolvida', ENCERRADA: 'Encerrada',
};
export const statusGarantiaTom = { ATIVA: 'amber', EM_ANALISE: 'blue', APROVADA: 'green', NEGADA: 'red', EM_CONCERTO: 'blue', DEVOLVIDA: 'slate', ENCERRADA: 'slate' } as const;
export const statusOSLabel: Record<StatusOS, string> = { ABERTA: 'Aberta', EM_ATENDIMENTO: 'Em atendimento', AGUARDANDO_PECA: 'Aguardando peça', CONCLUIDA: 'Concluída', CANCELADA: 'Cancelada' };
export const statusOSTom = { ABERTA: 'amber', EM_ATENDIMENTO: 'blue', AGUARDANDO_PECA: 'amber', CONCLUIDA: 'green', CANCELADA: 'slate' } as const;
export const prioridadeLabel = { BAIXA: 'Baixa', NORMAL: 'Normal', ALTA: 'Alta', URGENTE: 'Urgente' } as const;
export const prioridadeTom = { BAIXA: 'slate', NORMAL: 'slate', ALTA: 'amber', URGENTE: 'red' } as const;
