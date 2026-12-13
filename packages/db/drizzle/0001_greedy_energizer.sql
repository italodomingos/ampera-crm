CREATE TABLE IF NOT EXISTS "entrada_pagamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entrada_id" uuid NOT NULL,
	"forma" text NOT NULL,
	"valor" numeric(16, 4) NOT NULL,
	"vencimento" date,
	"parcela" integer,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "entrada_itens" ADD COLUMN "compra_item_id" uuid;--> statement-breakpoint
ALTER TABLE "entradas" ADD COLUMN "status" text DEFAULT 'ATIVA' NOT NULL;--> statement-breakpoint
ALTER TABLE "entradas" ADD COLUMN "estornada_em" timestamp;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "entrada_pagamentos" ADD CONSTRAINT "entrada_pagamentos_entrada_id_entradas_id_fk" FOREIGN KEY ("entrada_id") REFERENCES "public"."entradas"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_entradapag_entrada" ON "entrada_pagamentos" USING btree ("entrada_id");--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "entrada_itens" ADD CONSTRAINT "entrada_itens_compra_item_id_compra_itens_id_fk" FOREIGN KEY ("compra_item_id") REFERENCES "public"."compra_itens"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
