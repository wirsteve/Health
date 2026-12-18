import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { decryptJson, encryptJson } from "@/server/crypto";
import { audit } from "./audit";

export type IntegrationId = "peloton" | "usda" | "openfoodfacts" | "llm" | "apple_health" | "webhook" | "claude";

/** Default permissions — the user turns each one on explicitly in Settings. */
export const DEFAULT_PERMISSIONS: Record<IntegrationId, Record<string, boolean>> = {
  peloton: { readWorkouts: true, readClasses: true, manageStack: false },
  usda: { search: true },
  openfoodfacts: { barcodeLookup: true },
  llm: { coachChat: true, textEstimates: false, photoEstimates: true, shareNutritionSummaries: true, shareTrainingSummaries: true, shareHealthConditions: false },
  apple_health: { ingest: true },
  webhook: { send: false },
  // Off until the owner presses Allow on the connector consent page; these narrow what Claude may read.
  claude: { readTraining: true, readHealth: true, readNutrition: true },
};

export async function getIntegration(id: IntegrationId) {
  const rows = await getDb().select().from(schema.integrations).where(eq(schema.integrations.id, id));
  return rows[0] ?? null;
}

/** Safe view for the frontend: never includes credentials. */
export async function listIntegrationsPublic() {
  const rows = await getDb().select().from(schema.integrations);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return (Object.keys(DEFAULT_PERMISSIONS) as IntegrationId[]).map((id) => {
    const r = byId.get(id);
    return {
      id,
      enabled: r?.enabled ?? false,
      status: r?.status ?? "disconnected",
      hasCredentials: Boolean(r?.credentialsEnc),
      permissions: { ...DEFAULT_PERMISSIONS[id], ...(r?.permissions ?? {}) },
      lastSyncAt: r?.lastSyncAt ?? null,
      lastError: r?.lastError ?? null,
      meta: r?.meta ?? {},
    };
  });
}

export async function getPermissions(id: IntegrationId): Promise<Record<string, boolean>> {
  const r = await getIntegration(id);
  return { ...DEFAULT_PERMISSIONS[id], ...(r?.permissions ?? {}) };
}

export async function upsertIntegration(
  id: IntegrationId,
  patch: { enabled?: boolean; status?: string; credentials?: unknown | null; permissions?: Record<string, boolean>; lastSyncAt?: Date | null; lastError?: string | null; meta?: Record<string, unknown> },
) {
  const existing = await getIntegration(id);
  const values = {
    id,
    enabled: patch.enabled ?? existing?.enabled ?? false,
    status: patch.status ?? existing?.status ?? "disconnected",
    credentialsEnc: patch.credentials === undefined ? (existing?.credentialsEnc ?? null) : patch.credentials === null ? null : encryptJson(patch.credentials),
    permissions: { ...DEFAULT_PERMISSIONS[id], ...(existing?.permissions ?? {}), ...(patch.permissions ?? {}) },
    lastSyncAt: patch.lastSyncAt === undefined ? (existing?.lastSyncAt ?? null) : patch.lastSyncAt,
    lastError: patch.lastError === undefined ? (existing?.lastError ?? null) : patch.lastError,
    meta: { ...(existing?.meta ?? {}), ...(patch.meta ?? {}) },
    updatedAt: new Date(),
  };
  await getDb().insert(schema.integrations).values(values).onConflictDoUpdate({ target: schema.integrations.id, set: values });
  if (patch.credentials !== undefined) await audit(patch.credentials === null ? "integration.disconnected" : "integration.credentials_saved", { id });
  if (patch.permissions) await audit("integration.permissions_changed", { id, permissions: patch.permissions });
}

export async function getCredentials<T>(id: IntegrationId): Promise<T | null> {
  const r = await getIntegration(id);
  if (!r?.credentialsEnc) return null;
  return decryptJson<T>(r.credentialsEnc);
}
