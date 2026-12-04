ALTER TABLE "content" ADD COLUMN "source_id" integer;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "budget_production" jsonb;--> statement-breakpoint
ALTER TABLE "content" ADD CONSTRAINT "content_source_id_content_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."content"("id") ON DELETE set null ON UPDATE no action;