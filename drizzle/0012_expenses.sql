CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"category" text DEFAULT 'other' NOT NULL,
	"description" text,
	"amount_cents" integer NOT NULL,
	"spent_on" date NOT NULL,
	"recurring" boolean DEFAULT false NOT NULL,
	"client_mutation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expenses_ws_spent_idx" ON "expenses" USING btree ("workshop_id","spent_on");--> statement-breakpoint
CREATE UNIQUE INDEX "expenses_ws_cmid_uq" ON "expenses" USING btree ("workshop_id","client_mutation_id");--> statement-breakpoint
-- Supabase: a API pública não enxerga a tabela nova (mesma regra da 0009).
ALTER TABLE "expenses" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON "expenses" FROM anon, authenticated; END IF; END $$;
