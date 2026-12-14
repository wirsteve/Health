import type { PelotonClient } from "../types";
import { LivePelotonClient, type LivePelotonClientOptions } from "./client";
import { FixturePelotonClient } from "./fixture-client";

export type PelotonMode = "live" | "fixture" | "disabled";

export type CreatePelotonClientOptions = LivePelotonClientOptions;

/** Returns null when the integration is disabled. */
export function createPelotonClient(mode: PelotonMode, opts: CreatePelotonClientOptions = {}): PelotonClient | null {
  switch (mode) {
    case "live":
      return new LivePelotonClient(opts);
    case "fixture":
      return new FixturePelotonClient({ now: opts.now });
    case "disabled":
      return null;
    default:
      return null;
  }
}

export { LivePelotonClient, buildOnDemandJoinToken, decodeJwtPayload, JUST_RIDE_ID, PELOTON_DEFAULT_CLIENT_ID } from "./client";
export type { LivePelotonClientOptions } from "./client";
export { FixturePelotonClient, DEMO_USER_ID } from "./fixture-client";
export { parsePelotonCsv, parsePelotonTimestamp } from "./csv";
export { PelotonError } from "../types";
export type { PelotonClient, PelotonTokens, PelotonWorkoutRecord, PelotonClassRecord, BrowseQuery } from "../types";
