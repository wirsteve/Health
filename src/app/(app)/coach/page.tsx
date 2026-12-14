import { PageHeader } from "@/components/page-header";
import { CoachChat, ClearChat, type Msg } from "@/components/coach-chat";
import { history } from "@/server/services/coach";
import { getLlm } from "@/integrations/llm";

export const dynamic = "force-dynamic";

export default async function CoachPage() {
  const rows = await history(60);
  const msgs: Msg[] = rows.map((r) => ({ id: r.id, role: r.role, content: r.content, meta: r.meta as Msg["meta"] }));
  return (
    <>
      <PageHeader title="Coach" sub="Quick answers, grounded in your plan and data">
        {rows.length > 0 && <ClearChat />}
      </PageHeader>
      <CoachChat key={rows.length ? rows[rows.length - 1]!.id : 0} initial={msgs} llm={Boolean(getLlm())} />
    </>
  );
}
