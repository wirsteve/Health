CREATE TABLE "set_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"planned_workout_id" integer NOT NULL,
	"date" date NOT NULL,
	"exercise_key" text NOT NULL,
	"set_index" integer NOT NULL,
	"reps" integer,
	"seconds" integer,
	"easier" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "set_logs" ADD CONSTRAINT "set_logs_planned_workout_id_planned_workouts_id_fk" FOREIGN KEY ("planned_workout_id") REFERENCES "public"."planned_workouts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "set_logs_unique" ON "set_logs" USING btree ("planned_workout_id","exercise_key","set_index");--> statement-breakpoint
CREATE INDEX "set_logs_exercise_idx" ON "set_logs" USING btree ("exercise_key","date");