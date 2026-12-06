CREATE TABLE "essais" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer NOT NULL,
	"envie" text NOT NULL,
	"titre" text NOT NULL,
	"format" text NOT NULL,
	"reseau" text NOT NULL,
	"pilier" text,
	"consigne" text NOT NULL,
	"statut" text DEFAULT 'propose' NOT NULL,
	"lundi_debut" date,
	"semaines" integer DEFAULT 3 NOT NULL,
	"reprend_de" integer,
	"bilan" jsonb,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "essai_id" integer;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "constats_masques" jsonb;--> statement-breakpoint
ALTER TABLE "essais" ADD CONSTRAINT "essais_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "essais" ADD CONSTRAINT "essais_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "essais_projet_idx" ON "essais" USING btree ("user_id","project_id","statut");--> statement-breakpoint
ALTER TABLE "content" ADD CONSTRAINT "content_essai_id_essais_id_fk" FOREIGN KEY ("essai_id") REFERENCES "public"."essais"("id") ON DELETE set null ON UPDATE no action;