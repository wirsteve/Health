import { route } from "@/server/api";
import { weightOverview } from "@/server/services/nutrition";

export const GET = route(async () => weightOverview(365));
