import { z } from "zod";
import { route, body } from "@/server/api";
import { listNotifications, markAllRead, notify, savePushSubscription, vapidPublicKey } from "@/server/services/notify";

export const GET = route(async () => ({ notifications: await listNotifications(40), vapidPublicKey: vapidPublicKey() }));

export const POST = route(async (req) => {
  const b = await body(req, z.union([z.object({ action: z.literal("read_all") }), z.object({ action: z.literal("test") }), z.object({ action: z.literal("subscribe"), subscription: z.object({ endpoint: z.string().url().max(2000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }) })]));
  if (b.action === "read_all") await markAllRead();
  else if (b.action === "test") await notify({ kind: "test", title: "Coach", body: "Test notification. If you can read this, notifications work.", url: "/settings", urgent: true });
  else await savePushSubscription(b.subscription);
  return { ok: true };
});
