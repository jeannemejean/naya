CREATE TABLE "salon_rencontres" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"salon_id" integer NOT NULL,
	"lead_id" integer,
	"nom" text NOT NULL,
	"vue" boolean DEFAULT true NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"canal" text,
	"message" jsonb,
	"envoye_le" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "salons" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"nom" text NOT NULL,
	"genre" text DEFAULT 'salon' NOT NULL,
	"lieu" text,
	"debut" text NOT NULL,
	"fin" text NOT NULL,
	"jours" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"statut" text DEFAULT 'propose' NOT NULL,
	"campagnes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"suite" jsonb,
	"signal" jsonb,
	"changement" jsonb,
	"notes" text DEFAULT '' NOT NULL,
	"photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"valide_le" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "salon_id" integer;--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "salon_role" text;--> statement-breakpoint
ALTER TABLE "prospection_campaigns" ADD COLUMN "salons_lus" text;--> statement-breakpoint
ALTER TABLE "salon_rencontres" ADD CONSTRAINT "salon_rencontres_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salon_rencontres" ADD CONSTRAINT "salon_rencontres_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salon_rencontres" ADD CONSTRAINT "salon_rencontres_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salons" ADD CONSTRAINT "salons_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "salon_rencontres_lead_idx" ON "salon_rencontres" USING btree ("salon_id","lead_id");--> statement-breakpoint
CREATE INDEX "salons_user_idx" ON "salons" USING btree ("user_id","statut");--> statement-breakpoint
ALTER TABLE "content" ADD CONSTRAINT "content_salon_id_salons_id_fk" FOREIGN KEY ("salon_id") REFERENCES "public"."salons"("id") ON DELETE set null ON UPDATE no action;