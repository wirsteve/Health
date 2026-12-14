import { z } from "zod";

/**
 * Server-only configuration. Never import this from client components:
 * secrets must not reach the browser bundle.
 */
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_PASSPHRASE_HASH: z.string().optional(),
  SESSION_SECRET: z.string().min(32).optional(),
  APP_ENCRYPTION_KEY: z.string().optional(),
  APP_TIMEZONE: z.string().default("America/New_York"),
  APP_BASE_URL: z.string().default("http://localhost:3000"),
  /** anthropic | openai_compatible | none */
  LLM_PROVIDER: z.enum(["anthropic", "openai_compatible", "none"]).default("none"),
  LLM_MODEL: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_COMPATIBLE_BASE_URL: z.string().optional(),
  OPENAI_COMPATIBLE_API_KEY: z.string().optional(),
  USDA_FDC_API_KEY: z.string().optional(),
  OFF_USER_AGENT: z.string().default("PersonalCoach/0.1 (self-hosted personal app)"),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default("mailto:admin@localhost"),
  NOTIFY_WEBHOOK_URL: z.string().optional(),
  HEALTH_INGEST_TOKEN: z.string().optional(),
  PELOTON_MODE: z.enum(["live", "fixture", "disabled"]).default("live"),
  ALLOW_INSECURE_DEV_AUTH: z.enum(["true", "false"]).default("false"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;
export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}

/** For tests. */
export function resetEnvCache(): void {
  cached = undefined;
}
