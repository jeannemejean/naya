CREATE TABLE "messages_communaute" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer,
	"social_account_id" integer NOT NULL,
	"type" text NOT NULL,
	"external_id" text NOT NULL,
	"parent_external_id" text,
	"media_external_id" text,
	"content_id" integer,
	"conversation_id" text,
	"auteur_id" text NOT NULL,
	"auteur_handle" text NOT NULL,
	"auteur_nom" text,
	"texte" text NOT NULL,
	"recu_le" timestamp NOT NULL,
	"categorie" text,
	"motif" text,
	"raison" text,
	"prospect" boolean DEFAULT false NOT NULL,
	"important" boolean DEFAULT false NOT NULL,
	"categorie_corrigee" text,
	"statut" text DEFAULT 'nouveau' NOT NULL,
	"brouillon" text,
	"texte_envoye" text,
	"reponse_external_id" text,
	"envoyer_apres" timestamp,
	"tache_id" integer,
	"lead_id" integer,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "reglages_communaute" (
	"social_account_id" integer PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer,
	"repond_seule" boolean DEFAULT true NOT NULL,
	"pause_jusqua" timestamp,
	"rodage_jusqua" timestamp,
	"premier_releve_le" timestamp,
	"curseur_commentaires" timestamp,
	"curseur_messages" timestamp,
	"tache_groupee_id" integer,
	"tache_groupee_date" text,
	"tache_revue_id" integer,
	"revue_vue_le" timestamp,
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "regles_contenu" ADD COLUMN "portee" text DEFAULT 'contenu' NOT NULL;--> statement-breakpoint
ALTER TABLE "messages_communaute" ADD CONSTRAINT "messages_communaute_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages_communaute" ADD CONSTRAINT "messages_communaute_social_account_id_social_accounts_id_fk" FOREIGN KEY ("social_account_id") REFERENCES "public"."social_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reglages_communaute" ADD CONSTRAINT "reglages_communaute_social_account_id_social_accounts_id_fk" FOREIGN KEY ("social_account_id") REFERENCES "public"."social_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reglages_communaute" ADD CONSTRAINT "reglages_communaute_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "messages_communaute_compte_externe_idx" ON "messages_communaute" USING btree ("social_account_id","external_id");--> statement-breakpoint
CREATE INDEX "messages_communaute_statut_idx" ON "messages_communaute" USING btree ("user_id","statut");