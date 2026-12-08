CREATE TABLE "engagement_abonnes" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"provider_id" text NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "engagement_personnes" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer NOT NULL,
	"cle" text NOT NULL,
	"nom" text,
	"titre" text,
	"profil_url" text,
	"linkedin_provider_id" text,
	"instagram_handle" text,
	"reseau" text NOT NULL,
	"compte" text NOT NULL,
	"reaction" text NOT NULL,
	"post_cle" text,
	"post_forme" text,
	"post_idee" text,
	"relation_directe" boolean DEFAULT false NOT NULL,
	"statut" text DEFAULT 'vu' NOT NULL,
	"raison" text,
	"campagne_id" integer,
	"lead_id" integer,
	"enrichi_le" timestamp,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "engagement_posts" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"cle" text NOT NULL,
	"compte" text NOT NULL,
	"social_id" text,
	"texte" text,
	"forme" text,
	"idee" text,
	"publie_le" timestamp,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "engagement_abonnes" ADD CONSTRAINT "engagement_abonnes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_personnes" ADD CONSTRAINT "engagement_personnes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_personnes" ADD CONSTRAINT "engagement_personnes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "engagement_posts" ADD CONSTRAINT "engagement_posts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "engagement_abonne_idx" ON "engagement_abonnes" USING btree ("user_id","provider_id");--> statement-breakpoint
CREATE UNIQUE INDEX "engagement_personne_cle_idx" ON "engagement_personnes" USING btree ("user_id","cle");--> statement-breakpoint
CREATE UNIQUE INDEX "engagement_post_cle_idx" ON "engagement_posts" USING btree ("user_id","cle");