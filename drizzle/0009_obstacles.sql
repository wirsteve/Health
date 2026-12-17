CREATE TABLE "obstacles" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"planned_workout_id" integer,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "obstacles_planned_idx" ON "obstacles" USING btree ("planned_workout_id");--> statement-breakpoint
CREATE INDEX "obstacles_date_idx" ON "obstacles" USING btree ("date");