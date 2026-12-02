CREATE TABLE "plans_objectif" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"goal_id" integer NOT NULL,
	"methode_id" text NOT NULL,
	"methode_version" integer NOT NULL,
	"provisoire" boolean DEFAULT false NOT NULL,
	"methode" jsonb,
	"point_de_depart" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ajouts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reglages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"echeance" date NOT NULL,
	"aujourdhui" date NOT NULL,
	"jalons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"place_jusqua" date,
	"phase_placee" integer,
	"phase_depuis" date,
	"statut" text DEFAULT 'valide' NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "project_milestones" ADD COLUMN "critique" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "critique" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "plans_objectif" ADD CONSTRAINT "plans_objectif_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans_objectif" ADD CONSTRAINT "plans_objectif_goal_id_project_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."project_goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plans_objectif_user_goal_idx" ON "plans_objectif" USING btree ("user_id","goal_id");