CREATE TABLE "lab_results" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"dedupe_key" text NOT NULL,
	"payload_enc" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "lab_results_dedupe" ON "lab_results" USING btree ("dedupe_key");