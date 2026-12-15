CREATE TABLE "move_feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"planned_workout_id" integer NOT NULL,
	"date" date NOT NULL,
	"exercise_key" text NOT NULL,
	"feel" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "move_feedback" ADD CONSTRAINT "move_feedback_planned_workout_id_planned_workouts_id_fk" FOREIGN KEY ("planned_workout_id") REFERENCES "public"."planned_workouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "move_feedback_unique" ON "move_feedback" USING btree ("planned_workout_id","exercise_key");--> statement-breakpoint
CREATE INDEX "move_feedback_date_idx" ON "move_feedback" USING btree ("date");