CREATE TABLE "reels_essai_jour" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" varchar NOT NULL,
	"project_id" integer NOT NULL,
	"jour" date NOT NULL,
	"nombre" integer NOT NULL,
	"maj_le" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "metricool_ref" text;--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "remplace_content_id" integer;--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "rapprochement" text;--> statement-breakpoint
CREATE UNIQUE INDEX "reels_essai_jour_user_project_jour_idx" ON "reels_essai_jour" USING btree ("user_id","project_id","jour");--> statement-breakpoint
ALTER TABLE "content" ADD CONSTRAINT "content_remplace_content_id_content_id_fk" FOREIGN KEY ("remplace_content_id") REFERENCES "public"."content"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "content_user_metricool_ref_idx" ON "content" USING btree ("user_id","metricool_ref") WHERE "content"."metricool_ref" is not null;