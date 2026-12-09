ALTER TABLE "appels_offres" ADD COLUMN "avis_lies" text[] DEFAULT ARRAY[]::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "appels_offres" ADD COLUMN "dossier" text;--> statement-breakpoint
ALTER TABLE "appels_offres" ADD COLUMN "modifications" jsonb DEFAULT '[]'::jsonb NOT NULL;