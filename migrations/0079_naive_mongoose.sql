CREATE TABLE "editions" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer NOT NULL,
	"jour" text NOT NULL,
	"etape" text DEFAULT 'collecte' NOT NULL,
	"essais" integer DEFAULT 0 NOT NULL,
	"collecte" jsonb,
	"cout_eur" double precision DEFAULT 0 NOT NULL,
	"raison" text,
	"prete_le" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "editions_reglages" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer NOT NULL,
	"ligne_editoriale" text DEFAULT '' NOT NULL,
	"corrections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"gabarit" jsonb,
	"jours" jsonb DEFAULT '[1,2,3,4,5]'::jsonb NOT NULL,
	"plafond_eur" double precision DEFAULT 5 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sujets_edition" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer NOT NULL,
	"edition_id" integer,
	"jour" text NOT NULL,
	"rang" integer DEFAULT 0 NOT NULL,
	"etat" text NOT NULL,
	"marque" text DEFAULT '' NOT NULL,
	"campagne" text NOT NULL,
	"mecanisme" text DEFAULT '' NOT NULL,
	"these" text DEFAULT '' NOT NULL,
	"hypothese" text DEFAULT '' NOT NULL,
	"decision" text DEFAULT '' NOT NULL,
	"stade" text,
	"dates" text DEFAULT '' NOT NULL,
	"date_relance" text,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dossier" jsonb,
	"article" jsonb,
	"carrousel" jsonb,
	"legende" text,
	"images" jsonb,
	"version_precedente" jsonb,
	"raison_ecart" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "editions" ADD CONSTRAINT "editions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editions" ADD CONSTRAINT "editions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editions_reglages" ADD CONSTRAINT "editions_reglages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "editions_reglages" ADD CONSTRAINT "editions_reglages_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sujets_edition" ADD CONSTRAINT "sujets_edition_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sujets_edition" ADD CONSTRAINT "sujets_edition_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sujets_edition" ADD CONSTRAINT "sujets_edition_edition_id_editions_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."editions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "editions_jour_idx" ON "editions" USING btree ("user_id","project_id","jour");--> statement-breakpoint
CREATE UNIQUE INDEX "editions_reglages_projet_idx" ON "editions_reglages" USING btree ("user_id","project_id");--> statement-breakpoint
CREATE INDEX "sujets_edition_jour_idx" ON "sujets_edition" USING btree ("user_id","project_id","jour");--> statement-breakpoint
CREATE INDEX "sujets_edition_edition_idx" ON "sujets_edition" USING btree ("edition_id");