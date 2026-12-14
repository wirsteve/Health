import { z } from "zod";
import { route, body } from "@/server/api";
import { listNotifications, markAllRead, savePushSubscription, vapidPublicKey } from "@/server/services/notify";

export const GET = route(async () => ({ notifications: await listNotifications(40), vapidPublicKey: vapidPublicKey() }));

export const POST = route(async (req) => {
  const b = await body(req, z.union([z.object({ action: z.literal("read_all") }), z.object({ action: z.literal("subscribe"), subscription: z.object({ endpoint: z.string().url().max(2000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) }) })]));
  if (b.action === "read_all") await markAllRead();
  else await savePushSubscription(b.subscription);
  return { ok: true };
});
