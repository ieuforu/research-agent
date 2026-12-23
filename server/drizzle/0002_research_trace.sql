ALTER TABLE "research_tasks" ADD COLUMN "verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "research_tasks" ADD COLUMN "trace" jsonb;