ALTER TABLE "plans_objectif" ADD COLUMN "evenements" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_objectif" ADD COLUMN "echeance_suggeree" date;