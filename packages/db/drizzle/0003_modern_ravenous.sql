CREATE TABLE IF NOT EXISTS "garantia_eventos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"garantia_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"status_de" text,
	"status_para" text NOT NULL,
	"texto" text,
	"usuario_id" uuid,
	"criado_em" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garantia_eventos" ADD CONSTRAINT "garantia_eventos_garantia_id_garantias_id_fk" FOREIGN KEY ("garantia_id") REFERENCES "public"."garantias"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "garantia_eventos" ADD CONSTRAINT "garantia_eventos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ix_garantia_eventos_garantia" ON "garantia_eventos" USING btree ("garantia_id");