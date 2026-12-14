ALTER TABLE "program_state" ADD COLUMN "level_started_on" date;--> statement-breakpoint
ALTER TABLE "program_state" ADD COLUMN "last_deload_week" date;--> statement-breakpoint
ALTER TABLE "program_state" ADD COLUMN "deload_next_week" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "program_state" ADD COLUMN "last_reviewed_week" date;