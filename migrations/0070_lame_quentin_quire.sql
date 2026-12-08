CREATE TABLE "relais" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer NOT NULL,
	"source_content_id" integer NOT NULL,
	"source_instagram_id" integer,
	"semaine" date NOT NULL,
	"score" integer NOT NULL,
	"question" text NOT NULL,
	"reponse" text,
	"texte_linkedin" text,
	"textes_stories" jsonb,
	"statut" text DEFAULT 'propose' NOT NULL,
	"raison" text,
	"tache_id" integer,
	"content_id" integer,
	"tache_stories_id" integer,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "reshare_parent" text;--> statement-breakpoint
ALTER TABLE "relais" ADD CONSTRAINT "relais_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relais" ADD CONSTRAINT "relais_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "relais_user_source_idx" ON "relais" USING btree ("user_id","source_content_id");