import { route } from "@/server/api";
import { listDecisions } from "@/server/services/decisions";

export const GET = route(async () => listDecisions(100));
