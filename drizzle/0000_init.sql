CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"action" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "briefings" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"kind" text NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "checkins" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"kind" text NOT NULL,
	"sleep_hours" real,
	"sleep_quality" integer,
	"energy" integer,
	"soreness" integer,
	"soreness_areas" jsonb,
	"stress" integer,
	"hunger" integer,
	"rpe" integer,
	"pain" boolean DEFAULT false NOT NULL,
	"symptoms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"workout_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "decisions" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"domain" text NOT NULL,
	"title" text NOT NULL,
	"rationale" text NOT NULL,
	"change" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" text DEFAULT 'engine' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "favorite_meals" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"meal" text,
	"items" jsonb NOT NULL,
	"times_used" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "food_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"meal" text NOT NULL,
	"description" text NOT NULL,
	"food_id" integer,
	"recipe_id" integer,
	"quantity" real DEFAULT 1 NOT NULL,
	"unit" text DEFAULT 'serving' NOT NULL,
	"kcal" real NOT NULL,
	"protein_g" real DEFAULT 0 NOT NULL,
	"carbs_g" real DEFAULT 0 NOT NULL,
	"fat_g" real DEFAULT 0 NOT NULL,
	"fiber_g" real,
	"sat_fat_g" real,
	"sodium_mg" real,
	"added_sugar_g" real,
	"confidence" text NOT NULL,
	"method" text NOT NULL,
	"uncertainty" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "foods" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"brand" text,
	"barcode" text,
	"source" text NOT NULL,
	"source_id" text,
	"serving_desc" text NOT NULL,
	"serving_grams" real,
	"kcal" real NOT NULL,
	"protein_g" real DEFAULT 0 NOT NULL,
	"carbs_g" real DEFAULT 0 NOT NULL,
	"fat_g" real DEFAULT 0 NOT NULL,
	"fiber_g" real,
	"sat_fat_g" real,
	"sodium_mg" real,
	"sugar_g" real,
	"added_sugar_g" real,
	"allergens" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"allergen_traces" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ingredients_text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "grocery_lists" (
	"id" serial PRIMARY KEY NOT NULL,
	"week_start" date NOT NULL,
	"items" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grocery_lists_week_start_unique" UNIQUE("week_start")
);
--> statement-breakpoint
CREATE TABLE "health_metrics" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"kind" text NOT NULL,
	"value" real NOT NULL,
	"source" text DEFAULT 'apple_health' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integrations" (
	"id" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"permissions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"credentials_enc" text,
	"status" text DEFAULT 'disconnected' NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_error" text,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meal_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"week_start" date NOT NULL,
	"plan" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meal_plans_week_start_unique" UNIQUE("week_start")
);
--> statement-breakpoint
CREATE TABLE "memories" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"content" text NOT NULL,
	"source" text DEFAULT 'user' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"url" text,
	"channel" text NOT NULL,
	"status" text NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nutrition_targets" (
	"id" serial PRIMARY KEY NOT NULL,
	"effective_from" date NOT NULL,
	"calories" integer NOT NULL,
	"calories_min" integer NOT NULL,
	"calories_max" integer NOT NULL,
	"protein_g" integer NOT NULL,
	"carbs_g" integer NOT NULL,
	"fat_g" integer NOT NULL,
	"fiber_g" integer NOT NULL,
	"sat_fat_max_g" integer NOT NULL,
	"sodium_max_mg" integer NOT NULL,
	"added_sugar_max_g" integer NOT NULL,
	"water_ml" integer NOT NULL,
	"maintenance_estimate" integer NOT NULL,
	"method" jsonb NOT NULL,
	"rationale" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pantry_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"quantity" real,
	"unit" text,
	"department" text,
	"expires_on" date,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "peloton_classes" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"instructor_id" text,
	"instructor_name" text,
	"duration_sec" integer NOT NULL,
	"discipline" text NOT NULL,
	"difficulty_estimate" real,
	"difficulty_rating" real,
	"class_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"description" text,
	"image_url" text,
	"original_air_time" timestamp with time zone,
	"is_explicit" boolean DEFAULT false NOT NULL,
	"url" text NOT NULL,
	"source" text DEFAULT 'peloton_api' NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "planned_workouts" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"slot" integer DEFAULT 0 NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"target_minutes" integer NOT NULL,
	"intensity" text NOT NULL,
	"rpe_target" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"class_search" jsonb,
	"recommended_class_id" text,
	"status" text DEFAULT 'planned' NOT NULL,
	"completed_workout_id" integer,
	"rationale" text,
	"program_week" integer,
	"phase" integer,
	"created_by" text DEFAULT 'engine' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "private_health" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"payload_enc" text NOT NULL,
	"clearance_recommended" boolean DEFAULT false NOT NULL,
	"clearance_obtained" boolean DEFAULT false NOT NULL,
	"screening_completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"name" text DEFAULT 'Steve' NOT NULL,
	"birth_year" integer,
	"age_years" integer DEFAULT 38 NOT NULL,
	"sex" text DEFAULT 'male' NOT NULL,
	"height_cm" real DEFAULT 180.3 NOT NULL,
	"start_weight_kg" real,
	"goal_weight_kg" real,
	"goal_weight_confirmed" boolean DEFAULT false NOT NULL,
	"units" text DEFAULT 'imperial' NOT NULL,
	"timezone" text DEFAULT 'America/New_York' NOT NULL,
	"experience" text DEFAULT 'beginner' NOT NULL,
	"occupation_activity" text DEFAULT 'sedentary' NOT NULL,
	"equipment" jsonb DEFAULT '["peloton_bike_plus"]'::jsonb NOT NULL,
	"schedule" jsonb DEFAULT '{"availableDays":[1,2,3,4,5,6],"typicalMinutes":30,"busyDayMinutes":15,"preferredTime":"morning","restDay":0}'::jsonb NOT NULL,
	"dietary" jsonb DEFAULT '{"likes":[],"dislikes":[],"restrictions":[],"householdAllergens":["peanut","tree_nut"],"cookingSkill":"basic","weeknightMaxMinutes":40,"budget":"moderate"}'::jsonb NOT NULL,
	"household" jsonb DEFAULT '{"adults":2,"children":2,"childAges":[]}'::jsonb NOT NULL,
	"training_prefs" jsonb DEFAULT '{"favoriteInstructors":[],"dislikedInstructors":[],"musicGenres":[],"dislikedWorkouts":[],"explicitOk":true}'::jsonb NOT NULL,
	"notification_prefs" jsonb DEFAULT '{"morningTime":"06:30","eveningTime":"20:30","weeklyDay":0,"weeklyTime":"17:00","channels":{"push":true,"webhook":false},"quietHours":{"start":"21:30","end":"06:00"}}'::jsonb NOT NULL,
	"clinician_targets" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"onboarding_step" integer DEFAULT 0 NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "program_state" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"phase" integer DEFAULT 1 NOT NULL,
	"level" integer DEFAULT 1 NOT NULL,
	"program_week" integer DEFAULT 1 NOT NULL,
	"phase_started_on" date,
	"program_started_on" date,
	"weekly_minutes_target" integer DEFAULT 75 NOT NULL,
	"ftp_watts" integer,
	"ftp_estimated" boolean DEFAULT true NOT NULL,
	"safety_hold" boolean DEFAULT false NOT NULL,
	"safety_hold_reason" text,
	"concepts_taught" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"endpoint" text NOT NULL,
	"keys" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "recipes" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"meal_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"servings" integer NOT NULL,
	"prep_min" integer NOT NULL,
	"cook_min" integer NOT NULL,
	"ingredients" jsonb NOT NULL,
	"steps" jsonb NOT NULL,
	"equipment" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"storage" text,
	"reheating" text,
	"nutrition_per_serving" jsonb NOT NULL,
	"nutrition_confidence" text DEFAULT 'estimate' NOT NULL,
	"allergen_flags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"healthier_version_of" text,
	"source" text DEFAULT 'builtin' NOT NULL,
	"source_url" text,
	"favorite" boolean DEFAULT false NOT NULL,
	"rating" integer,
	"archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recipes_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "water_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"ml" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weight_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"weight_kg" real NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workouts" (
	"id" serial PRIMARY KEY NOT NULL,
	"external_id" text,
	"source" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"duration_sec" integer NOT NULL,
	"discipline" text NOT NULL,
	"title" text,
	"instructor" text,
	"class_id" text,
	"class_duration_sec" integer,
	"difficulty" real,
	"total_output_kj" real,
	"avg_output_w" real,
	"avg_cadence" real,
	"avg_resistance" real,
	"avg_hr" real,
	"max_hr" real,
	"distance_km" real,
	"calories_est" real,
	"rpe" integer,
	"notes" text,
	"metrics" jsonb,
	"planned_workout_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "briefings_unique" ON "briefings" USING btree ("date","kind");--> statement-breakpoint
CREATE INDEX "checkins_date_idx" ON "checkins" USING btree ("date");--> statement-breakpoint
CREATE INDEX "coach_messages_created_idx" ON "coach_messages" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "decisions_date_idx" ON "decisions" USING btree ("date");--> statement-breakpoint
CREATE INDEX "food_logs_date_idx" ON "food_logs" USING btree ("date");--> statement-breakpoint
CREATE UNIQUE INDEX "foods_barcode_unique" ON "foods" USING btree ("barcode");--> statement-breakpoint
CREATE INDEX "foods_name_idx" ON "foods" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "health_metric_unique" ON "health_metrics" USING btree ("date","kind","source");--> statement-breakpoint
CREATE INDEX "peloton_classes_disc_idx" ON "peloton_classes" USING btree ("discipline","duration_sec");--> statement-breakpoint
CREATE INDEX "planned_date_idx" ON "planned_workouts" USING btree ("date");--> statement-breakpoint
CREATE INDEX "weight_date_idx" ON "weight_entries" USING btree ("date");--> statement-breakpoint
CREATE UNIQUE INDEX "workouts_external_unique" ON "workouts" USING btree ("source","external_id");--> statement-breakpoint
CREATE INDEX "workouts_started_idx" ON "workouts" USING btree ("started_at");