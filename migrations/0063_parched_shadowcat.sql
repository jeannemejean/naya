CREATE TABLE "regles_contenu" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer,
	"texte" text NOT NULL,
	"sens" text NOT NULL,
	"source" text NOT NULL,
	"source_ref" text,
	"statut" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "regles_appliquees" jsonb;--> statement-breakpoint
ALTER TABLE "regles_contenu" ADD CONSTRAINT "regles_contenu_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regles_contenu" ADD CONSTRAINT "regles_contenu_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "regles_contenu_projet_idx" ON "regles_contenu" USING btree ("user_id","project_id","statut");