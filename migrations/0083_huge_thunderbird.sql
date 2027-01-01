CREATE TABLE "reels_edito" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer NOT NULL,
	"sujet_id" integer NOT NULL,
	"jour" text NOT NULL,
	"etat" text DEFAULT 'a_ecrire' NOT NULL,
	"essais" integer DEFAULT 0 NOT NULL,
	"raison" text,
	"texte" jsonb,
	"version_texte" integer DEFAULT 0 NOT NULL,
	"version_video" integer,
	"legende" text DEFAULT '' NOT NULL,
	"comptes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"demandes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reserve_jusqua" timestamp,
	"media_id" integer,
	"duree_s" double precision,
	"images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"video_le" timestamp,
	"prevu_le" timestamp,
	"envoi_metricool" jsonb,
	"metricool_ref" text,
	"provider_container_id" text,
	"post_status" text DEFAULT 'pending' NOT NULL,
	"last_error" text,
	"relu_le" timestamp,
	"publie_le" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reels_edito" ADD CONSTRAINT "reels_edito_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reels_edito" ADD CONSTRAINT "reels_edito_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reels_edito" ADD CONSTRAINT "reels_edito_sujet_id_sujets_edition_id_fk" FOREIGN KEY ("sujet_id") REFERENCES "public"."sujets_edition"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reels_edito" ADD CONSTRAINT "reels_edito_media_id_media_library_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_library"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reels_edito_sujet_idx" ON "reels_edito" USING btree ("sujet_id");--> statement-breakpoint
CREATE INDEX "reels_edito_user_idx" ON "reels_edito" USING btree ("user_id","etat");--> statement-breakpoint
CREATE INDEX "reels_edito_media_idx" ON "reels_edito" USING btree ("media_id");