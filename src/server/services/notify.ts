import * as webpush from "web-push";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getProfile } from "./profile";
import { getPermissions } from "./integrations";

export interface NotifyInput {
  kind: string;
  title: string;
  body: string;
  url?: string;
  /** Bypass quiet hours (used only for safety-related messages). */
  urgent?: boolean;
}

function inQuietHours(hhmm: string, q: { start: string; end: string }) {
  return q.start <= q.end ? hhmm >= q.start && hhmm < q.end : hhmm >= q.start || hhmm < q.end;
}

let vapidReady = false;
function vapid(): boolean {
  if (vapidReady) return true;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@localhost", pub, priv);
  vapidReady = true;
  return true;
}

/** Always stored in-app; delivered via Web Push and/or webhook per user preferences. */
export async function notify(n: NotifyInput) {
  const db = getDb();
  const profile = await getProfile();
  const prefs = profile.notificationPrefs;
  const now = new Date().toLocaleTimeString("en-GB", { timeZone: profile.timezone, hour: "2-digit", minute: "2-digit" });
  const quiet = !n.urgent && inQuietHours(now, prefs.quietHours);
  const channels: string[] = [];
  if (!quiet && prefs.channels.push && vapid()) {
    const subs = await db.select().from(schema.pushSubscriptions);
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title: n.title, body: n.body, url: n.url ?? "/" }), { TTL: 6 * 3600 });
        channels.push("push");
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, s.id));
      }
    }
  }
  const hook = process.env.NOTIFY_WEBHOOK_URL;
  if (!quiet && prefs.channels.webhook && hook && (await getPermissions("webhook")).send) {
    try {
      // Only the title/body leave the server — keep them free of medical detail.
      await fetch(hook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: n.title, message: n.body, url: n.url }), signal: AbortSignal.timeout(10_000) });
      channels.push("webhook");
    } catch {
      /* in-app copy remains */
    }
  }
  const [row] = await db
    .insert(schema.notifications)
    .values({ kind: n.kind, title: n.title, body: n.body, url: n.url ?? null, channel: [...new Set(["in_app", ...channels])].join(","), status: quiet ? "held_quiet_hours" : "sent" })
    .returning();
  return row!;
}

export async function savePushSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  if (!/^https:\/\//.test(sub.endpoint)) throw new Error("Invalid push endpoint");
  await getDb().insert(schema.pushSubscriptions).values({ endpoint: sub.endpoint, keys: sub.keys }).onConflictDoUpdate({ target: schema.pushSubscriptions.endpoint, set: { keys: sub.keys } });
}

export async function listNotifications(limit = 30) {
  return getDb().select().from(schema.notifications).orderBy(desc(schema.notifications.createdAt)).limit(limit);
}

export async function markAllRead() {
  await getDb().update(schema.notifications).set({ read: true }).where(eq(schema.notifications.read, false));
}

export function vapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY ?? null;
}
