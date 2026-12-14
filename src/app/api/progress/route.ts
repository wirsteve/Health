import { route } from "@/server/api";
import { progressOverview } from "@/server/services/analytics";

export const GET = route(async () => progressOverview());
