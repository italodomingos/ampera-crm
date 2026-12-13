import { relations } from 'drizzle-orm';
import { empresas } from './empresas';
import { usuarios, sessoes, permissoesUsuario, usuarioEmpresas } from './usuarios';
import { pessoas, enderecos, contatos, contasBancariasPessoa } from './pessoas';
import { produtos, locaisEstoque, estoqueSaldo, estoqueMovimentacoes, tabelasPreco, tabelaPrecoItens } from './catalogo';
import { pedidos, pedidoItens, vendas, vendaItens, vendaPagamentos } from './comercial';
import { compras, compraItens, entradas, entradaItens } from './compras';
import { contasReceber, contasPagar, contasCorrentes, contaCorrenteLancamentos, cheques } from './financeiro';
import { garantias, ordensServico } from './garantias';
import { notas, notaItens, sefazAuditoria } from './fiscal';

export const empresaRelations = relations(empresas, ({ many }) => ({
  usuarios: many(usuarios),
  pessoas: many(pessoas),
  produtos: many(produtos),
  pedidos: many(pedidos),
  vendas: many(vendas),
  compras: many(compras),
  contasReceber: many(contasReceber),
  contasPagar: many(contasPagar),
  garantias: many(garantias),
  ordensServico: many(ordensServico),
  notas: many(notas),
}));

export const usuarioRelations = relations(usuarios, ({ one, many }) => ({
  empresa: one(empresas, { fields: [usuarios.empresaId], references: [empresas.id] }),
  permissoes: many(permissoesUsuario),
}));

export const sessaoRelations = relations(sessoes, ({ one }) => ({
  usuario: one(usuarios, { fields: [sessoes.usuarioId], references: [usuarios.id] }),
}));

export const pessoaRelations = relations(pessoas, ({ one, many }) => ({
  empresa: one(empresas, { fields: [pessoas.empresaId], references: [empresas.id] }),
  enderecos: many(enderecos),
  contatos: many(contatos),
}));

export const enderecoRelations = relations(enderecos, ({ one }) => ({
  pessoa: one(pessoas, { fields: [enderecos.pessoaId], references: [pessoas.id] }),
}));

export const produtoRelations = relations(produtos, ({ one, many }) => ({
  empresa: one(empresas, { fields: [produtos.empresaId], references: [empresas.id] }),
  estoqueSaldo: many(estoqueSaldo),
  vendaItens: many(vendaItens),
  pedidoItens: many(pedidoItens),
}));

export const estoqueSaldoRelations = relations(estoqueSaldo, ({ one }) => ({
  produto: one(produtos, { fields: [estoqueSaldo.produtoId], references: [produtos.id] }),
  local: one(locaisEstoque, { fields: [estoqueSaldo.localId], references: [locaisEstoque.id] }),
}));

export const pedidoRelations = relations(pedidos, ({ one, many }) => ({
  empresa: one(empresas, { fields: [pedidos.empresaId], references: [empresas.id] }),
  pessoa: one(pessoas, { fields: [pedidos.pessoaId], references: [pessoas.id] }),
  tabelaPreco: one(tabelasPreco, { fields: [pedidos.tabelaPrecoId], references: [tabelasPreco.id] }),
  itens: many(pedidoItens),
}));

export const vendaRelations = relations(vendas, ({ one, many }) => ({
  empresa: one(empresas, { fields: [vendas.empresaId], references: [empresas.id] }),
  cliente: one(pessoas, { fields: [vendas.clienteId], references: [pessoas.id] }),
  pedido: one(pedidos, { fields: [vendas.pedidoId], references: [pedidos.id] }),
  nota: one(notas, { fields: [vendas.notaId], references: [notas.id] }),
  itens: many(vendaItens),
  pagamentos: many(vendaPagamentos),
  garantias: many(garantias),
}));

export const compraRelations = relations(compras, ({ one, many }) => ({
  empresa: one(empresas, { fields: [compras.empresaId], references: [empresas.id] }),
  fornecedor: one(pessoas, { fields: [compras.fornecedorId], references: [pessoas.id] }),
  itens: many(compraItens),
  entradas: many(entradas),
}));

export const entradaRelations = relations(entradas, ({ one, many }) => ({
  empresa: one(empresas, { fields: [entradas.empresaId], references: [empresas.id] }),
  fornecedor: one(pessoas, { fields: [entradas.fornecedorId], references: [pessoas.id] }),
  compra: one(compras, { fields: [entradas.compraId], references: [compras.id] }),
  itens: many(entradaItens),
}));

export const contaReceberRelations = relations(contasReceber, ({ one }) => ({
  empresa: one(empresas, { fields: [contasReceber.empresaId], references: [empresas.id] }),
  devedor: one(pessoas, { fields: [contasReceber.devedorId], references: [pessoas.id] }),
}));

export const contaPagarRelations = relations(contasPagar, ({ one }) => ({
  empresa: one(empresas, { fields: [contasPagar.empresaId], references: [empresas.id] }),
  credor: one(pessoas, { fields: [contasPagar.credorId], references: [pessoas.id] }),
}));

export const garantiasRelations = relations(garantias, ({ one }) => ({
  empresa: one(empresas, { fields: [garantias.empresaId], references: [empresas.id] }),
  venda: one(vendas, { fields: [garantias.vendaId], references: [vendas.id] }),
  produto: one(produtos, { fields: [garantias.produtoId], references: [produtos.id] }),
  cliente: one(pessoas, { fields: [garantias.clienteId], references: [pessoas.id] }),
}));

export const ordemServicoRelations = relations(ordensServico, ({ one }) => ({
  empresa: one(empresas, { fields: [ordensServico.empresaId], references: [empresas.id] }),
  cliente: one(pessoas, { fields: [ordensServico.clienteId], references: [pessoas.id] }),
  garantia: one(garantias, { fields: [ordensServico.garantiaId], references: [garantias.id] }),
}));

export const notaRelations = relations(notas, ({ one, many }) => ({
  empresa: one(empresas, { fields: [notas.empresaId], references: [empresas.id] }),
  pessoaDestinatario: one(pessoas, { fields: [notas.pessoaDestinatarioId], references: [pessoas.id] }),
  venda: one(vendas, { fields: [notas.vendaId], references: [vendas.id] }),
  compra: one(compras, { fields: [notas.compraId], references: [compras.id] }),
  itens: many(notaItens),
  auditoria: many(sefazAuditoria),
}));

export const sefazAuditoriaRelations = relations(sefazAuditoria, ({ one }) => ({
  empresa: one(empresas, { fields: [sefazAuditoria.empresaId], references: [empresas.id] }),
  nota: one(notas, { fields: [sefazAuditoria.notaId], references: [notas.id] }),
}));
