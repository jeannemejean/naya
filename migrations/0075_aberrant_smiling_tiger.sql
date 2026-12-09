CREATE TABLE "connecteur_clients" (
	"client_id" text PRIMARY KEY NOT NULL,
	"nom" text,
	"redirect_uris" text[] NOT NULL,
	"secret_hache" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connecteur_jetons" (
	"id" serial PRIMARY KEY NOT NULL,
	"hache" text NOT NULL,
	"type" text NOT NULL,
	"user_id" varchar NOT NULL,
	"client_id" text NOT NULL,
	"code_challenge" text,
	"redirect_uri" text,
	"expire_a" timestamp NOT NULL,
	"revoque_le" timestamp,
	"utilise_le" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "echanges_reel" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"content_id" integer,
	"source" text NOT NULL,
	"genre" text,
	"script" text NOT NULL,
	"demande" text,
	"corrections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"refus" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"resume" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "connecteur_jetons" ADD CONSTRAINT "connecteur_jetons_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connecteur_jetons" ADD CONSTRAINT "connecteur_jetons_client_id_connecteur_clients_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."connecteur_clients"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_reel" ADD CONSTRAINT "echanges_reel_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_reel" ADD CONSTRAINT "echanges_reel_content_id_content_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."content"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "connecteur_jeton_hache_idx" ON "connecteur_jetons" USING btree ("hache");--> statement-breakpoint
CREATE INDEX "connecteur_jeton_user_idx" ON "connecteur_jetons" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE INDEX "echanges_reel_user_idx" ON "echanges_reel" USING btree ("user_id","content_id");