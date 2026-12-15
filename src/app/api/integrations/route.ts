import { z } from "zod";
import { route, body } from "@/server/api";
import { listIntegrationsPublic, upsertIntegration, type IntegrationId } from "@/server/services/integrations";

export const GET = route(async () => ({
  integrations: await listIntegrationsPublic(),
  server: {
    llmProvider: process.env.LLM_PROVIDER ?? "none",
    llmModel: process.env.LLM_PROVIDER === "anthropic" ? process.env.LLM_MODEL || "claude-opus-5-5" : process.env.LLM_MODEL ?? null,
    usdaConfigured: Boolean(process.env.USDA_FDC_API_KEY),
    pushConfigured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
    webhookConfigured: Boolean(process.env.NOTIFY_WEBHOOK_URL),
    healthIngestConfigured: Boolean(process.env.HEALTH_INGEST_TOKEN),
    pelotonMode: process.env.PELOTON_MODE ?? "live",
  },
}));

export const PATCH = route(async (req) => {
  const b = await body(req, z.object({ id: z.enum(["peloton", "usda", "openfoodfacts", "llm", "apple_health", "webhook", "claude"]), permissions: z.record(z.string().max(40), z.boolean()).optional(), enabled: z.boolean().optional() }));
  await upsertIntegration(b.id as IntegrationId, { permissions: b.permissions, enabled: b.enabled });
  return { ok: true };
});
