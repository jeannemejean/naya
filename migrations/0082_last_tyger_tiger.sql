CREATE TABLE "weekends" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"samedi" date NOT NULL,
	"statut" text DEFAULT 'ouvert' NOT NULL,
	"choix" text,
	"jour" date,
	"heure" text,
	"duree_min" integer,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reponse" text,
	"raison" text,
	"appels_ia" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "se_fait_le_weekend" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "weekend_memoire" jsonb;--> statement-breakpoint
ALTER TABLE "weekends" ADD CONSTRAINT "weekends_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "weekends_user_samedi_uq" ON "weekends" USING btree ("user_id","samedi");