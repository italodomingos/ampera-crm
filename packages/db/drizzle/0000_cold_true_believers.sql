CREATE TABLE IF NOT EXISTS "empresas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"razao_social" text NOT NULL,
	"nome_fantasia" text,
	"cnpj" text NOT NULL,
	"ie" text,
	"cnae" text,
	"regime_tributario" text DEFAULT 'SIMPLES_NACIONAL' NOT NULL,
	"uf" varchar(2) NOT NULL,
	"cnae_tributavel" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'ATIVA' NOT NULL,
	"criada_em" timestamp DEFAULT now() NOT NULL,
	"atualizada_em" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ck_empresas_cnpj_digits" CHECK ("empresas"."cnpj" ~ '^[0-9]{14}$'),
	CONSTRAINT "ck_empresas_uf" CHECK ("empresas"."uf" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "permissoes_usuario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"escopo" text NOT NULL,
	"concedida_em" timestamp DEFAULT now() NOT NULL,
	"concedida_por" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sessoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"user_agent" text,
	"ip_origem" text,
	"expira_em" timestamp NOT NULL,
	"revogada_em" timestamp,
	"criada_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "usuario_empresas" (
	"usuario_id" uuid NOT NULL,
	"empresa_id" uuid NOT NULL,
	"papel" text DEFAULT 'OPERADOR' NOT NULL,
	"criada_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"email" text NOT NULL,
	"senha_hash" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'ATIVO' NOT NULL,
	"ultimo_login_em" timestamp,
	"mfa_obrigatorio" boolean DEFAULT false NOT NULL,
	"criada_em" timestamp DEFAULT now() NOT NULL,
	"atualizada_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "contas_bancarias_pessoa" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pessoa_id" uuid NOT NULL,
	"banco" text NOT NULL,
	"agencia" text,
	"conta" text,
	"dv_conta" text,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "contatos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pessoa_id" uuid NOT NULL,
	"nome" text,
	"telefone" text,
	"email" text,
	"cargo" text,
	"principal" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "enderecos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pessoa_id" uuid NOT NULL,
	"tipo" text DEFAULT 'ENTREGA' NOT NULL,
	"cep" text,
	"logradouro" text NOT NULL,
	"numero" text,
	"complemento" text,
	"bairro" text,
	"cidade" text NOT NULL,
	"uf" varchar(2) NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pessoas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"tipo" text DEFAULT 'AMBOS' NOT NULL,
	"razao_social" text NOT NULL,
	"nome_fantasia" text,
	"documento" text NOT NULL,
	"tipo_documento" text DEFAULT 'CNPJ' NOT NULL,
	"ie" text,
	"regime_tributario" text,
	"cnae" text,
	"classificacao" text,
	"grupo_cliente" text,
	"status" text DEFAULT 'ATIVO' NOT NULL,
	"obs" text,
	"criada_em" timestamp DEFAULT now() NOT NULL,
	"atualizada_em" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ck_pessoas_doc_digits" CHECK (("pessoas"."documento" ~ '^[0-9]{11}$' OR "pessoas"."documento" ~ '^[0-9]{14}$'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "estoque_movimentacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"produto_id" uuid NOT NULL,
	"local_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"quantidade" numeric(16, 4) NOT NULL,
	"custo_unitario" numeric(14, 4),
	"documento_origem" text,
	"motivo" text,
	"responsavel_id" uuid,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "estoque_saldo" (
	"produto_id" uuid NOT NULL,
	"local_id" uuid NOT NULL,
	"quantidade" numeric(16, 4) DEFAULT '0' NOT NULL,
	"reservado" numeric(16, 4) DEFAULT '0' NOT NULL,
	"custo_medio" numeric(14, 4) DEFAULT '0',
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "locais_estoque" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"nome" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "produtos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"codigo_barras" text,
	"tipo" text DEFAULT 'MERCEARIA' NOT NULL,
	"descricao" text NOT NULL,
	"unidade" text DEFAULT 'UN' NOT NULL,
	"marca" text,
	"grupo" text,
	"ncm" text,
	"cnae" text,
	"cst" text,
	"cfop_padrao" text,
	"tributado" boolean DEFAULT true NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"preco_custo" numeric(14, 4) DEFAULT '0',
	"preco_venda_padrao" numeric(14, 4),
	"garantia_meses" integer,
	"voltagem" text,
	"ampere_hora" numeric(6, 1),
	"obs" text,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tabela_preco_itens" (
	"tabela_id" uuid NOT NULL,
	"produto_id" uuid NOT NULL,
	"preco" numeric(14, 4) NOT NULL,
	"valido_ate" timestamp,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tabelas_preco" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	"criada_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pedido_itens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pedido_id" uuid NOT NULL,
	"produto_id" uuid NOT NULL,
	"quantidade" numeric(16, 4) NOT NULL,
	"unidade" text DEFAULT 'UN' NOT NULL,
	"preco_unitario" numeric(14, 4) NOT NULL,
	"desconto" numeric(14, 4) DEFAULT '0',
	"subtotal" numeric(16, 4) NOT NULL,
	"linha" integer DEFAULT 1 NOT NULL,
	"obs" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pedidos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"tipo" text DEFAULT 'VENDA' NOT NULL,
	"cliente_id" uuid,
	"pessoa_id" uuid NOT NULL,
	"status" text DEFAULT 'ABERTO' NOT NULL,
	"condicao_pagamento" text,
	"tabela_preco_id" uuid,
	"vendedor_id" uuid,
	"local_entrega_id" uuid,
	"observacao" text,
	"total_bruto" numeric(16, 4) DEFAULT '0',
	"total_desconto" numeric(16, 4) DEFAULT '0',
	"total_liquido" numeric(16, 4) DEFAULT '0',
	"emitido_em" timestamp,
	"cancelado_em" timestamp,
	"criado_por_id" uuid,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "venda_itens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venda_id" uuid NOT NULL,
	"produto_id" uuid NOT NULL,
	"quantidade" numeric(16, 4) NOT NULL,
	"unidade" text DEFAULT 'UN' NOT NULL,
	"preco_unitario" numeric(14, 4) NOT NULL,
	"desconto" numeric(14, 4) DEFAULT '0',
	"subtotal" numeric(16, 4) NOT NULL,
	"icms_al" numeric(8, 4),
	"icms_valor" numeric(16, 4),
	"cfop" text,
	"ncm" text,
	"cst" text,
	"linha" integer DEFAULT 1 NOT NULL,
	"obs" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "venda_pagamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venda_id" uuid NOT NULL,
	"forma" text NOT NULL,
	"valor" numeric(16, 4) NOT NULL,
	"vencimento" date,
	"parcela" integer,
	"cheques" text,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vendas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"tipo" text DEFAULT 'VENDA' NOT NULL,
	"status" text DEFAULT 'ABERTA' NOT NULL,
	"cliente_id" uuid NOT NULL,
	"pedido_id" uuid,
	"condicao_pagamento" text,
	"local_entrega_id" uuid,
	"total_bruto" numeric(16, 4) DEFAULT '0',
	"total_desconto" numeric(16, 4) DEFAULT '0',
	"total_icms" numeric(16, 4) DEFAULT '0',
	"total_liquido" numeric(16, 4) DEFAULT '0',
	"nota_id" uuid,
	"base_troca" boolean DEFAULT false NOT NULL,
	"codigo_garantia" text,
	"obs" text,
	"emitido_em" timestamp,
	"criado_por_id" uuid,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "compra_itens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"compra_id" uuid NOT NULL,
	"produto_id" uuid NOT NULL,
	"quantidade" numeric(16, 4) NOT NULL,
	"quantidade_recebida" numeric(16, 4) DEFAULT '0',
	"unidade" text DEFAULT 'UN' NOT NULL,
	"custo_unitario" numeric(14, 4) NOT NULL,
	"subtotal" numeric(16, 4) NOT NULL,
	"linha" integer DEFAULT 1 NOT NULL,
	"obs" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "compras" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"fornecedor_id" uuid NOT NULL,
	"status" text DEFAULT 'ABERTA' NOT NULL,
	"condicao_pagamento" text,
	"local_recebimento_id" uuid,
	"total_valor" numeric(16, 4) DEFAULT '0',
	"total_frete" numeric(16, 4) DEFAULT '0',
	"total_despesa" numeric(16, 4) DEFAULT '0',
	"nota_entrada_id" uuid,
	"obs" text,
	"criada_em" timestamp DEFAULT now() NOT NULL,
	"atualizada_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "entrada_itens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entrada_id" uuid NOT NULL,
	"produto_id" uuid NOT NULL,
	"quantidade" numeric(16, 4) NOT NULL,
	"custo_unitario" numeric(14, 4) NOT NULL,
	"subtotal" numeric(16, 4) NOT NULL,
	"linha" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "entradas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"compra_id" uuid,
	"fornecedor_id" uuid NOT NULL,
	"local_estoque_id" uuid,
	"tipo" text DEFAULT 'MERCEARIA' NOT NULL,
	"data_entrada" date DEFAULT now() NOT NULL,
	"total_valor" numeric(16, 4) DEFAULT '0',
	"obs" text,
	"criada_por_id" uuid,
	"criada_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cheques" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"tipo" text NOT NULL,
	"banco" text NOT NULL,
	"agencia" text,
	"conta" text,
	"favorecido" text,
	"valor" numeric(16, 4) NOT NULL,
	"emissao" date NOT NULL,
	"vencimento" date,
	"status" text DEFAULT 'EM_ABERTO' NOT NULL,
	"titulo_id" uuid,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "conta_corrente_lancamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"valor" numeric(16, 4) NOT NULL,
	"data" date NOT NULL,
	"descricao" text NOT NULL,
	"documento_origem" text,
	"origem" text DEFAULT 'MANUAL' NOT NULL,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "contas_correntes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"banco" text NOT NULL,
	"agencia" text,
	"conta" text,
	"dv_conta" text,
	"titular" text,
	"saldo_abertura" numeric(16, 4) DEFAULT '0',
	"ativa" boolean DEFAULT true NOT NULL,
	"criada_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "contas_pagar" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"credor_id" uuid NOT NULL,
	"origem" text DEFAULT 'COMPRA' NOT NULL,
	"origem_ref" uuid,
	"titulo" text,
	"valor" numeric(16, 4) NOT NULL,
	"vencimento" date NOT NULL,
	"status" text DEFAULT 'ABERTO' NOT NULL,
	"pago_em" timestamp,
	"pago_valor" numeric(16, 4) DEFAULT '0',
	"forma_pagamento" text,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "contas_receber" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"devedor_id" uuid NOT NULL,
	"origem" text DEFAULT 'VENDA' NOT NULL,
	"origem_ref" uuid,
	"titulo" text,
	"valor" numeric(16, 4) NOT NULL,
	"vencimento" date NOT NULL,
	"status" text DEFAULT 'ABERTO' NOT NULL,
	"pago_em" timestamp,
	"pago_valor" numeric(16, 4) DEFAULT '0',
	"forma_pagamento" text,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "garantias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"venda_id" uuid NOT NULL,
	"produto_id" uuid NOT NULL,
	"cliente_id" uuid NOT NULL,
	"data_venda" date NOT NULL,
	"validade_ate" date NOT NULL,
	"defeito" text NOT NULL,
	"laudo_tecnico" text,
	"status" text DEFAULT 'ATIVA' NOT NULL,
	"data_abertura" date DEFAULT now() NOT NULL,
	"data_encerramento" date,
	"produto_trocado_id" uuid,
	"obs" text,
	"criado_por_id" uuid,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ordens_servico" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"cliente_id" uuid NOT NULL,
	"garantia_id" uuid,
	"produto_id" uuid,
	"descricao" text NOT NULL,
	"status" text DEFAULT 'ABERTA' NOT NULL,
	"prioridade" text DEFAULT 'NORMAL' NOT NULL,
	"tecnico" text,
	"data_abertura" date DEFAULT now() NOT NULL,
	"data_conclusao" date,
	"custo" text,
	"obs" text,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "nota_itens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nota_id" uuid NOT NULL,
	"produto_id" uuid,
	"codigo_item" text NOT NULL,
	"descricao" text NOT NULL,
	"ncm" text,
	"cst" text,
	"cfop" text,
	"quantidade" numeric(16, 4) NOT NULL,
	"unidade" text DEFAULT 'UN' NOT NULL,
	"valor_unitario" numeric(14, 4) NOT NULL,
	"valor_total" numeric(16, 4) NOT NULL,
	"valor_icms" numeric(16, 4) DEFAULT '0',
	"icms_al" numeric(8, 4),
	"valor_ipi" numeric(16, 4) DEFAULT '0',
	"valor_pis" numeric(16, 4) DEFAULT '0',
	"valor_cofins" numeric(16, 4) DEFAULT '0',
	"linha" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "notas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"serie" text DEFAULT '1' NOT NULL,
	"tipo" text DEFAULT 'NFE' NOT NULL,
	"modelo" text NOT NULL,
	"natureza_operacao" text NOT NULL,
	"cfop" text NOT NULL,
	"pessoa_destinatario_id" uuid,
	"venda_id" uuid,
	"compra_id" uuid,
	"valor_total" numeric(16, 4) DEFAULT '0' NOT NULL,
	"valor_icms" numeric(16, 4) DEFAULT '0',
	"valor_icms_st" numeric(16, 4) DEFAULT '0',
	"valor_iss" numeric(16, 4) DEFAULT '0',
	"valor_pis" numeric(16, 4) DEFAULT '0',
	"valor_cofins" numeric(16, 4) DEFAULT '0',
	"valor_frete" numeric(16, 4) DEFAULT '0',
	"chave_acesso" text,
	"protocolo" text,
	"status" text DEFAULT 'ENVIADA' NOT NULL,
	"xml_assinado" text,
	"xml_retorno" text,
	"data_emissao" timestamp DEFAULT now() NOT NULL,
	"data_autorizacao" timestamp,
	"data_cancelamento" timestamp,
	"motivo_cancelamento" text,
	"base_troca" boolean DEFAULT false NOT NULL,
	"consignacao" boolean DEFAULT false NOT NULL,
	"ambiente" text DEFAULT 'PRODUCAO' NOT NULL,
	"uf_emissao" varchar(2) NOT NULL,
	"uf_destino" varchar(2),
	"criado_por_id" uuid,
	"criado_em" timestamp DEFAULT now() NOT NULL,
	"atualizado_em" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ck_notas_chave_44" CHECK (("notas"."chave_acesso" IS NULL OR "notas"."chave_acesso" ~ '^[0-9]{44}$'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sefaz_auditoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nota_id" uuid,
	"empresa_id" uuid NOT NULL,
	"operacao" text NOT NULL,
	"ambiente" text DEFAULT 'HOMOLOGACAO' NOT NULL,
	"uf" varchar(2) NOT NULL,
	"xml_solicitacao" text,
	"xml_resposta" text,
	"protocolo" text,
	"status_retorno" text,
	"duracao_ms" integer,
	"erro" text,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "permissoes_usuario" ADD CONSTRAINT "permissoes_usuario_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "permissoes_usuario" ADD CONSTRAINT "permissoes_usuario_concedida_por_usuarios_id_fk" FOREIGN KEY ("concedida_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "sessoes" ADD CONSTRAINT "sessoes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "usuario_empresas" ADD CONSTRAINT "usuario_empresas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "usuario_empresas" ADD CONSTRAINT "usuario_empresas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "contas_bancarias_pessoa" ADD CONSTRAINT "contas_bancarias_pessoa_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoas"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "contatos" ADD CONSTRAINT "contatos_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoas"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "enderecos" ADD CONSTRAINT "enderecos_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoas"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pessoas" ADD CONSTRAINT "pessoas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "estoque_movimentacoes" ADD CONSTRAINT "estoque_movimentacoes_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "estoque_movimentacoes" ADD CONSTRAINT "estoque_movimentacoes_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "estoque_movimentacoes" ADD CONSTRAINT "estoque_movimentacoes_local_id_locais_estoque_id_fk" FOREIGN KEY ("local_id") REFERENCES "public"."locais_estoque"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "estoque_movimentacoes" ADD CONSTRAINT "estoque_movimentacoes_responsavel_id_usuarios_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "estoque_saldo" ADD CONSTRAINT "estoque_saldo_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "estoque_saldo" ADD CONSTRAINT "estoque_saldo_local_id_locais_estoque_id_fk" FOREIGN KEY ("local_id") REFERENCES "public"."locais_estoque"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "locais_estoque" ADD CONSTRAINT "locais_estoque_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "produtos" ADD CONSTRAINT "produtos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "tabela_preco_itens" ADD CONSTRAINT "tabela_preco_itens_tabela_id_tabelas_preco_id_fk" FOREIGN KEY ("tabela_id") REFERENCES "public"."tabelas_preco"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "tabela_preco_itens" ADD CONSTRAINT "tabela_preco_itens_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "tabelas_preco" ADD CONSTRAINT "tabelas_preco_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pedido_itens" ADD CONSTRAINT "pedido_itens_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedidos"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pedido_itens" ADD CONSTRAINT "pedido_itens_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cliente_id_pessoas_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."pessoas"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_pessoa_id_pessoas_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_tabela_preco_id_tabelas_preco_id_fk" FOREIGN KEY ("tabela_preco_id") REFERENCES "public"."tabelas_preco"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_vendedor_id_usuarios_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_local_entrega_id_locais_estoque_id_fk" FOREIGN KEY ("local_entrega_id") REFERENCES "public"."locais_estoque"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "venda_itens" ADD CONSTRAINT "venda_itens_venda_id_vendas_id_fk" FOREIGN KEY ("venda_id") REFERENCES "public"."vendas"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "venda_itens" ADD CONSTRAINT "venda_itens_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "venda_pagamentos" ADD CONSTRAINT "venda_pagamentos_venda_id_vendas_id_fk" FOREIGN KEY ("venda_id") REFERENCES "public"."vendas"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "vendas" ADD CONSTRAINT "vendas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "vendas" ADD CONSTRAINT "vendas_cliente_id_pessoas_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."pessoas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "vendas" ADD CONSTRAINT "vendas_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedidos"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "vendas" ADD CONSTRAINT "vendas_local_entrega_id_locais_estoque_id_fk" FOREIGN KEY ("local_entrega_id") REFERENCES "public"."locais_estoque"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "vendas" ADD CONSTRAINT "vendas_nota_id_notas_id_fk" FOREIGN KEY ("nota_id") REFERENCES "public"."notas"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "vendas" ADD CONSTRAINT "vendas_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "compra_itens" ADD CONSTRAINT "compra_itens_compra_id_compras_id_fk" FOREIGN KEY ("compra_id") REFERENCES "public"."compras"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "compra_itens" ADD CONSTRAINT "compra_itens_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "compras" ADD CONSTRAINT "compras_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "compras" ADD CONSTRAINT "compras_fornecedor_id_pessoas_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "public"."pessoas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "compras" ADD CONSTRAINT "compras_local_recebimento_id_locais_estoque_id_fk" FOREIGN KEY ("local_recebimento_id") REFERENCES "public"."locais_estoque"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "compras" ADD CONSTRAINT "compras_nota_entrada_id_notas_id_fk" FOREIGN KEY ("nota_entrada_id") REFERENCES "public"."notas"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "entrada_itens" ADD CONSTRAINT "entrada_itens_entrada_id_entradas_id_fk" FOREIGN KEY ("entrada_id") REFERENCES "public"."entradas"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "entrada_itens" ADD CONSTRAINT "entrada_itens_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "entradas" ADD CONSTRAINT "entradas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "entradas" ADD CONSTRAINT "entradas_compra_id_compras_id_fk" FOREIGN KEY ("compra_id") REFERENCES "public"."compras"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "entradas" ADD CONSTRAINT "entradas_fornecedor_id_pessoas_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "public"."pessoas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "entradas" ADD CONSTRAINT "entradas_local_estoque_id_locais_estoque_id_fk" FOREIGN KEY ("local_estoque_id") REFERENCES "public"."locais_estoque"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "entradas" ADD CONSTRAINT "entradas_criada_por_id_usuarios_id_fk" FOREIGN KEY ("criada_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "cheques" ADD CONSTRAINT "cheques_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "conta_corrente_lancamentos" ADD CONSTRAINT "conta_corrente_lancamentos_conta_id_contas_correntes_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."contas_correntes"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "contas_correntes" ADD CONSTRAINT "contas_correntes_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "contas_pagar" ADD CONSTRAINT "contas_pagar_credor_id_pessoas_id_fk" FOREIGN KEY ("credor_id") REFERENCES "public"."pessoas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "contas_receber" ADD CONSTRAINT "contas_receber_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "contas_receber" ADD CONSTRAINT "contas_receber_devedor_id_pessoas_id_fk" FOREIGN KEY ("devedor_id") REFERENCES "public"."pessoas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garantias" ADD CONSTRAINT "garantias_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garantias" ADD CONSTRAINT "garantias_venda_id_vendas_id_fk" FOREIGN KEY ("venda_id") REFERENCES "public"."vendas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garantias" ADD CONSTRAINT "garantias_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garantias" ADD CONSTRAINT "garantias_cliente_id_pessoas_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."pessoas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garantias" ADD CONSTRAINT "garantias_produto_trocado_id_produtos_id_fk" FOREIGN KEY ("produto_trocado_id") REFERENCES "public"."produtos"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garantias" ADD CONSTRAINT "garantias_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_cliente_id_pessoas_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."pessoas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_garantia_id_garantias_id_fk" FOREIGN KEY ("garantia_id") REFERENCES "public"."garantias"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ordens_servico" ADD CONSTRAINT "ordens_servico_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "nota_itens" ADD CONSTRAINT "nota_itens_nota_id_notas_id_fk" FOREIGN KEY ("nota_id") REFERENCES "public"."notas"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "nota_itens" ADD CONSTRAINT "nota_itens_produto_id_produtos_id_fk" FOREIGN KEY ("produto_id") REFERENCES "public"."produtos"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "notas" ADD CONSTRAINT "notas_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "notas" ADD CONSTRAINT "notas_pessoa_destinatario_id_pessoas_id_fk" FOREIGN KEY ("pessoa_destinatario_id") REFERENCES "public"."pessoas"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "notas" ADD CONSTRAINT "notas_venda_id_vendas_id_fk" FOREIGN KEY ("venda_id") REFERENCES "public"."vendas"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "notas" ADD CONSTRAINT "notas_compra_id_compras_id_fk" FOREIGN KEY ("compra_id") REFERENCES "public"."compras"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "notas" ADD CONSTRAINT "notas_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "sefaz_auditoria" ADD CONSTRAINT "sefaz_auditoria_nota_id_notas_id_fk" FOREIGN KEY ("nota_id") REFERENCES "public"."notas"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "sefaz_auditoria" ADD CONSTRAINT "sefaz_auditoria_empresa_id_empresas_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "public"."empresas"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_empresas_cnpj" ON "empresas" USING btree ("cnpj");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_permissoes_usuario_escopo" ON "permissoes_usuario" USING btree ("usuario_id","escopo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_permissoes_usuario" ON "permissoes_usuario" USING btree ("usuario_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_sessoes_token" ON "sessoes" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_sessoes_usuario" ON "sessoes" USING btree ("usuario_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_usuario_empresas" ON "usuario_empresas" USING btree ("usuario_id","empresa_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_usuarios_email" ON "usuarios" USING btree ("email");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_usuarios_empresa" ON "usuarios" USING btree ("empresa_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_cbp_pessoa" ON "contas_bancarias_pessoa" USING btree ("pessoa_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_contatos_pessoa" ON "contatos" USING btree ("pessoa_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_enderecos_pessoa" ON "enderecos" USING btree ("pessoa_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_enderecos_tipo" ON "enderecos" USING btree ("tipo");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_pessoas_empresa_documento" ON "pessoas" USING btree ("empresa_id","documento");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_pessoas_empresa" ON "pessoas" USING btree ("empresa_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_pessoas_tipo" ON "pessoas" USING btree ("tipo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_estmov_produto" ON "estoque_movimentacoes" USING btree ("produto_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_estmov_empresa" ON "estoque_movimentacoes" USING btree ("empresa_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_estmov_doc" ON "estoque_movimentacoes" USING btree ("documento_origem");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_estoque_produto_local" ON "estoque_saldo" USING btree ("produto_id","local_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_locais_empresa_codigo" ON "locais_estoque" USING btree ("empresa_id","codigo");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_produtos_empresa_codigo" ON "produtos" USING btree ("empresa_id","codigo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_produtos_empresa" ON "produtos" USING btree ("empresa_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_produtos_tipo" ON "produtos" USING btree ("tipo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_produtos_nem" ON "produtos" USING btree ("ncm");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_tabela_item" ON "tabela_preco_itens" USING btree ("tabela_id","produto_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_tabela_empresa" ON "tabelas_preco" USING btree ("empresa_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_pedido_itens_pedido" ON "pedido_itens" USING btree ("pedido_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_pedido_itens_produto" ON "pedido_itens" USING btree ("produto_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_pedidos_empresa_numero" ON "pedidos" USING btree ("empresa_id","numero");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_pedidos_cliente" ON "pedidos" USING btree ("pessoa_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_pedidos_status" ON "pedidos" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_venda_itens_venda" ON "venda_itens" USING btree ("venda_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_venda_itens_produto" ON "venda_itens" USING btree ("produto_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_vendapag_venda" ON "venda_pagamentos" USING btree ("venda_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_vendas_empresa_numero" ON "vendas" USING btree ("empresa_id","numero");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_vendas_cliente" ON "vendas" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_vendas_status" ON "vendas" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_vendas_nota" ON "vendas" USING btree ("nota_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_compra_itens_compra" ON "compra_itens" USING btree ("compra_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_compra_itens_produto" ON "compra_itens" USING btree ("produto_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_compras_empresa_numero" ON "compras" USING btree ("empresa_id","numero");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_compras_fornecedor" ON "compras" USING btree ("fornecedor_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_compras_status" ON "compras" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_entrada_itens_entrada" ON "entrada_itens" USING btree ("entrada_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_entrada_itens_produto" ON "entrada_itens" USING btree ("produto_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_entradas_empresa_numero" ON "entradas" USING btree ("empresa_id","numero");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_entradas_fornecedor" ON "entradas" USING btree ("fornecedor_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_entradas_data" ON "entradas" USING btree ("data_entrada");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_cheques_empresa_numero" ON "cheques" USING btree ("empresa_id","numero");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_cheques_status" ON "cheques" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_ccl_conta" ON "conta_corrente_lancamentos" USING btree ("conta_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_ccl_data" ON "conta_corrente_lancamentos" USING btree ("data");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_cc_empresa" ON "contas_correntes" USING btree ("empresa_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_pagar_empresa_numero" ON "contas_pagar" USING btree ("empresa_id","numero");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_pagar_credor" ON "contas_pagar" USING btree ("credor_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_pagar_status" ON "contas_pagar" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_pagar_vencimento" ON "contas_pagar" USING btree ("vencimento");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_receber_empresa_numero" ON "contas_receber" USING btree ("empresa_id","numero");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_receber_devedor" ON "contas_receber" USING btree ("devedor_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_receber_status" ON "contas_receber" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_receber_vencimento" ON "contas_receber" USING btree ("vencimento");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_garantias_empresa_codigo" ON "garantias" USING btree ("empresa_id","codigo");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_garantias_venda" ON "garantias" USING btree ("venda_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_garantias_cliente" ON "garantias" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_garantias_status" ON "garantias" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_garantias_validade" ON "garantias" USING btree ("validade_ate");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_ordens_empresa_numero" ON "ordens_servico" USING btree ("empresa_id","numero");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_ordens_cliente" ON "ordens_servico" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_ordens_status" ON "ordens_servico" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_nota_itens_nota" ON "nota_itens" USING btree ("nota_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "uk_notas_empresa_tipo_numero_serie" ON "notas" USING btree ("empresa_id","tipo","numero","serie");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_notas_venda" ON "notas" USING btree ("venda_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_notas_pessoa" ON "notas" USING btree ("pessoa_destinatario_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_notas_status" ON "notas" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_notas_emissao" ON "notas" USING btree ("data_emissao");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_sefaz_nota" ON "sefaz_auditoria" USING btree ("nota_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_sefaz_empresa" ON "sefaz_auditoria" USING btree ("empresa_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_sefaz_operacao" ON "sefaz_auditoria" USING btree ("operacao");