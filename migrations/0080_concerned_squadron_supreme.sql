CREATE TABLE "strategies" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer NOT NULL,
	"goal_id" integer,
	"plan_id" integer,
	"statut" text DEFAULT 'brouillon' NOT NULL,
	"but" text DEFAULT '' NOT NULL,
	"mesure" text,
	"unite" text DEFAULT '' NOT NULL,
	"depart" double precision,
	"cible" double precision,
	"echeance" date,
	"echeance_initiale" date,
	"facon" jsonb,
	"heures_semaine" integer,
	"arret_date" date,
	"arret_mesure" text,
	"arret_seuil" double precision,
	"arret_initial" date,
	"attente" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reference" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rattrapage" jsonb,
	"releves" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"changements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"annulation" jsonb,
	"brouillon" jsonb,
	"posee_le" date,
	"conclue_le" date,
	"verdict" text,
	"lecon" text,
	"bilan" jsonb,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "plans_objectif" ADD COLUMN "retirees" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "appels_offres" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "pause" jsonb;--> statement-breakpoint
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_goal_id_project_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."project_goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategies" ADD CONSTRAINT "strategies_plan_id_plans_objectif_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans_objectif"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "strategies_une_en_cours" ON "strategies" USING btree ("project_id") WHERE "strategies"."statut" = 'en_cours';--> statement-breakpoint
CREATE UNIQUE INDEX "strategies_un_brouillon" ON "strategies" USING btree ("project_id") WHERE "strategies"."statut" = 'brouillon';--> statement-breakpoint
CREATE INDEX "strategies_user_statut_idx" ON "strategies" USING btree ("user_id","statut");--> statement-breakpoint
-- Ajouté à la main (spec 2026-12-27, « Appels d'offres ») : premier remplissage. Pour les seuls comptes qui
-- ont des appels d'offres, l'option s'allume sur le projet qui en porte le plus, sinon sur le projet principal.
-- Seule la colonne créée ci-dessus est écrite.
UPDATE "projects" p SET "appels_offres" = true WHERE p."id" IN (
  SELECT COALESCE(
    (SELECT a."project_id" FROM "appels_offres" a WHERE a."user_id" = u."user_id" AND a."project_id" IS NOT NULL
      GROUP BY a."project_id" ORDER BY count(*) DESC, a."project_id" LIMIT 1),
    (SELECT q."id" FROM "projects" q WHERE q."user_id" = u."user_id" AND q."is_primary" = true ORDER BY q."id" LIMIT 1))
  FROM (SELECT DISTINCT "user_id" FROM "appels_offres") u
);
