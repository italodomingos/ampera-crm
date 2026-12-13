export interface Usuario {
  id: string;
  email: string;
  nome: string;
  empresaId: string;
  empresas: string[];
}

export interface Empresa {
  id: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  cnpj: string;
  uf: string;
}

export interface Paged<T> {
  data: T[];
  page: number;
  pageSize: number;
  total: number;
}

export type TipoPessoa = 'CLIENTE' | 'FORNECEDOR' | 'AMBOS';

export interface Pessoa {
  id: string;
  tipo: TipoPessoa;
  razaoSocial: string;
  nomeFantasia: string | null;
  documento: string;
  tipoDocumento: 'CPF' | 'CNPJ';
  ie: string | null;
  regimeTributario: string | null;
  cnae: string | null;
  classificacao: string | null;
  grupoCliente: string | null;
  status: 'ATIVO' | 'INATIVO';
  obs: string | null;
}

export interface Endereco {
  id: string;
  tipo: 'FISCAL' | 'ENTREGA' | 'COBRANCA';
  cep: string | null;
  logradouro: string;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string;
  uf: string;
}

export interface Contato {
  id: string;
  nome: string | null;
  telefone: string | null;
  email: string | null;
  cargo: string | null;
  principal: boolean;
}

export interface PessoaDetalhe extends Pessoa {
  enderecos: Endereco[];
  contatos: Contato[];
}

export type TipoProduto = 'MERCEARIA' | 'SERVICO' | 'BATERIA' | 'SUCATA';

export interface Produto {
  id: string;
  codigo: string;
  codigoBarras: string | null;
  tipo: TipoProduto;
  descricao: string;
  unidade: string;
  marca: string | null;
  grupo: string | null;
  ncm: string | null;
  cnae: string | null;
  cst: string | null;
  cfopPadrao: string | null;
  tributado: boolean;
  ativo: boolean;
  precoCusto: string | null;
  precoVendaPadrao: string | null;
  garantiaMeses: number | null;
  voltagem: string | null;
  ampereHora: string | null;
  obs: string | null;
}

export interface LocalEstoque {
  id: string;
  codigo: string;
  nome: string;
  ativo: boolean;
}

export interface Saldo {
  produtoId: string;
  codigo: string;
  descricao: string;
  localId: string;
  local: string;
  quantidade: string;
  reservado: string;
  custoMedio: string | null;
}

export type TipoMov = 'ENTRADA' | 'SAIDA' | 'AJUSTE' | 'DEVOLUCAO' | 'TRANSFERENCIA';

export interface Movimentacao {
  id: string;
  produtoId: string;
  produtoCodigo: string;
  produtoDescricao: string;
  localId: string;
  localNome: string;
  tipo: TipoMov;
  quantidade: string;
  custoUnitario: string | null;
  documentoOrigem: string | null;
  motivo: string | null;
  criadoEm: string;
}

export interface TabelaPreco {
  id: string;
  nome: string;
  ativa: boolean;
}

export interface TabelaItem {
  produtoId: string;
  codigo: string;
  descricao: string;
  preco: string;
  validoAte: string | null;
}

export type StatusVenda = 'ABERTA' | 'CONCLUIDA' | 'CANCELADA';

export interface VendaResumo {
  id: string;
  numero: string;
  status: StatusVenda;
  clienteId: string;
  clienteNome: string;
  totalLiquido: string;
  criadoEm: string;
  emitidoEm: string | null;
}

export interface VendaItem {
  id: string;
  linha: number;
  produtoId: string;
  codigo: string;
  descricao: string;
  unidade: string;
  quantidade: string;
  precoUnitario: string;
  desconto: string;
  subtotal: string;
  obs: string | null;
}

export interface VendaPagamento {
  id: string;
  forma: string;
  valor: string;
  vencimento: string | null;
  parcela: number | null;
}

export type StatusTitulo = 'ABERTO' | 'PAGO' | 'BAIXADO' | 'ESTORNADO' | 'CANCELADO';

export interface Titulo {
  id: string;
  numero: string;
  devedorId?: string;
  credorId?: string;
  origem: string;
  origemRef: string | null;
  titulo: string | null;
  valor: string;
  pagoValor: string | null;
  vencimento: string;
  status: StatusTitulo;
  pagoEm: string | null;
  formaPagamento: string | null;
}

export interface TituloLista extends Titulo {
  devedorNome: string;
  vencido: boolean;
}

export interface VendaDetalhe {
  id: string;
  numero: string;
  status: StatusVenda;
  clienteId: string;
  clienteNome: string;
  clienteDocumento: string;
  localEntregaId: string | null;
  localNome: string | null;
  condicaoPagamento: string | null;
  obs: string | null;
  baseTroca: boolean;
  codigoGarantia: string | null;
  totalBruto: string;
  totalDesconto: string;
  totalLiquido: string;
  criadoEm: string;
  emitidoEm: string | null;
  itens: VendaItem[];
  pagamentos: VendaPagamento[];
  titulos: Titulo[];
}

export interface ResumoReceber {
  emAberto: string;
  vencido: string;
  vence7dias: string;
  qtdVencidos: number;
}

export type StatusCompra = 'ABERTA' | 'PARCIAL' | 'RECEBIDA' | 'CANCELADA';

export interface CompraResumo {
  id: string;
  numero: string;
  status: StatusCompra;
  fornecedorId: string;
  fornecedorNome: string;
  totalValor: string;
  criadaEm: string;
}

export interface CompraItem {
  id: string;
  linha: number;
  produtoId: string;
  codigo: string;
  descricao: string;
  unidade: string;
  quantidade: string;
  quantidadeRecebida: string | null;
  pendente: string;
  custoUnitario: string;
  subtotal: string;
  obs: string | null;
}

export interface Entrada {
  id: string;
  numero: string;
  status: 'ATIVA' | 'ESTORNADA';
  dataEntrada: string;
  totalValor: string;
  obs: string | null;
  criadaEm: string;
  pagamentos: VendaPagamento[];
  titulos: Titulo[];
}

export interface CompraDetalhe {
  id: string;
  numero: string;
  status: StatusCompra;
  fornecedorId: string;
  fornecedorNome: string;
  fornecedorDocumento: string;
  localRecebimentoId: string | null;
  localNome: string | null;
  condicaoPagamento: string | null;
  obs: string | null;
  totalValor: string;
  criadaEm: string;
  itens: CompraItem[];
  entradas: Entrada[];
}

export interface TituloPagarLista extends Titulo {
  credorNome: string;
  vencido: boolean;
}

export type StatusGarantia = 'ATIVA' | 'EM_ANALISE' | 'APROVADA' | 'NEGADA' | 'EM_CONCERTO' | 'DEVOLVIDA' | 'ENCERRADA';
export type StatusOS = 'ABERTA' | 'EM_ATENDIMENTO' | 'AGUARDANDO_PECA' | 'CONCLUIDA' | 'CANCELADA';

export interface GarantiaResumo {
  id: string; codigo: string; status: StatusGarantia; clienteNome: string; produtoDescricao: string; vendaNumero: string;
  defeito: string; validadeAte: string; dataAbertura: string; foraDoPrazo: boolean;
}
export interface GarantiaEvento { id: string; tipo: string; statusDe: StatusGarantia | null; statusPara: StatusGarantia; texto: string | null; criadoEm: string; usuarioNome: string | null }
export interface GarantiaDetalhe extends GarantiaResumo {
  vendaId: string; produtoId: string; clienteId: string; clienteDocumento: string; produtoCodigo: string; dataVenda: string;
  laudoTecnico: string | null; dataEncerramento: string | null; obs: string | null;
  produtoTrocado: { codigo: string; descricao: string } | null;
  eventos: GarantiaEvento[]; ordens: { id: string; numero: string; status: StatusOS }[]; proximos: StatusGarantia[];
}
export interface ResumoGarantias { porStatus: Record<StatusGarantia, number>; emAndamento: number }
export interface ItemGarantiaVenda {
  produtoId: string; codigo: string; descricao: string; quantidade: string; garantiaMeses: number | null;
  validadeAte: string | null; vencida: boolean | null; garantiasAbertas: number; disponiveis: number;
}
export interface GarantiaVendaInfo { venda: { id: string; numero: string; status: string; dataVenda: string }; itens: ItemGarantiaVenda[] }
export interface OrdemServico {
  id: string; numero: string; clienteId: string; clienteNome: string; garantiaId: string | null; garantiaCodigo: string | null;
  produtoId: string | null; produtoDescricao: string | null; descricao: string; status: StatusOS; prioridade: 'BAIXA' | 'NORMAL' | 'ALTA' | 'URGENTE';
  tecnico: string | null; dataAbertura: string; dataConclusao: string | null; custo: string | null; obs: string | null; proximos: StatusOS[];
}
