CREATE TABLE "connector_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"client_name" text DEFAULT '' NOT NULL,
	"redirect_uri" text NOT NULL,
	"code_hash" text,
	"code_challenge" text,
	"code_expires_at" timestamp with time zone,
	"refresh_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "connector_grants_code_idx" ON "connector_grants" USING btree ("code_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "connector_grants_refresh_idx" ON "connector_grants" USING btree ("refresh_hash");