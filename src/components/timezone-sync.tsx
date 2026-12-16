"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { deviceTimeZone } from "@/lib/timezone";

/**
 * Days, briefings and Apple Health totals follow the profile's time zone. It starts as the
 * server's default, which is rarely right, so the first visit from a phone sets it to the
 * phone's zone. A zone chosen in Settings (anything but the default) is never overwritten.
 */
export function TimezoneSync({ current, serverDefault }: { current: string; serverDefault: string }) {
  const router = useRouter();
  useEffect(() => {
    const tz = deviceTimeZone();
    if (!tz || tz === current || current !== serverDefault) return;
    api("/api/profile", { method: "PATCH", body: { timezone: tz } })
      .then(() => router.refresh())
      .catch(() => undefined);
  }, [current, serverDefault, router]);
  return null;
}
