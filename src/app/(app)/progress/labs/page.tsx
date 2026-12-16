import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { LabDelete } from "@/components/lab-delete";
import { groupLabs, rangeLabel, rangeStatus, type LabResult } from "@/integrations/fhir-labs";
import { listLabs } from "@/server/services/labs";

export const dynamic = "force-dynamic";

const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const result = (l: LabResult) => `${l.value ?? l.valueText}${l.unit && l.value != null ? ` ${l.unit}` : ""}`;

export default async function LabsPage() {
  const groups = groupLabs(await listLabs());
  const outCount = groups.filter((g) => rangeStatus(g.latest).tone === "out").length;
  return (
    <>
      <PageHeader title="Lab results" sub="From your health records in Apple Health" />
      <p className="mb-4">
        <Link href="/progress" className="text-[15px] text-spruce underline">
          Back to Progress
        </Link>
      </p>
      <div className="space-y-6">
        <p className="rounded-lg bg-paper p-4 text-[14px] leading-snug text-slate">
          Shown for reference, exactly as the lab reported them. The coach doesn&apos;t use them to change your training or food targets. Ask your clinician what they mean for you.
        </p>

        {groups.length === 0 ? (
          <section aria-labelledby="no-labs">
            <h2 id="no-labs" className="section-title">
              No lab results yet
            </h2>
            <p className="text-[15px] text-slate">
              They come from Health Records in Apple Health. In{" "}
              <Link href="/settings#s-apple" className="text-spruce underline">
                Settings → Apple Health → Bring in your history
              </Link>
              , tick &ldquo;Also bring in lab results&rdquo; before choosing your export.
            </p>
          </section>
        ) : (
          <section aria-labelledby="tests">
            <h2 id="tests" className="section-title">
              {groups.length} test{groups.length === 1 ? "" : "s"}
              {outCount ? `, ${outCount} outside the lab's range last time` : ""}
            </h2>
            <ul className="group-list" aria-label="Lab tests">
              {groups.map((g) => {
                const st = rangeStatus(g.latest);
                const range = rangeLabel(g.latest);
                return (
                  <li key={`${g.name}-${g.latest.loinc ?? ""}`} className="px-4 py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="min-w-0 text-[15px] font-semibold">{g.name}</h3>
                      <p className="num shrink-0 text-[1.15rem] font-semibold" style={{ fontFamily: "var(--font-cond)" }}>
                        {result(g.latest)}
                      </p>
                    </div>
                    <p className="text-[13px] text-slate">
                      {longDate(g.latest.date)}
                      {range ? (g.latest.low ?? g.latest.high) != null ? `. Lab range ${range}` : `. Expected ${range.toLowerCase()}` : ""}
                      {g.latest.source ? `. ${g.latest.source}` : ""}
                    </p>
                    {st.tone !== "none" && (
                      <p className={`mt-1 text-[13px] font-medium ${st.tone === "out" ? "text-alert" : "text-slate"}`}>
                        {st.tone === "out" ? "! " : "✓ "}
                        {st.text}
                      </p>
                    )}
                    {g.history.length > 0 && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-[13px] text-spruce">
                          {g.history.length} earlier result{g.history.length === 1 ? "" : "s"}
                        </summary>
                        <table className="mt-1 w-full text-left text-[13px]">
                          <caption className="sr-only">Earlier {g.name} results</caption>
                          <thead>
                            <tr className="text-slate">
                              <th className="py-1 pr-3 font-medium">Date</th>
                              <th className="py-1 pr-3 font-medium">Result</th>
                              <th className="py-1 font-medium">Against the lab&apos;s range</th>
                            </tr>
                          </thead>
                          <tbody className="num">
                            {g.history.map((h, i) => (
                              <tr key={`${h.date}-${i}`} className="border-t border-line">
                                <td className="py-1 pr-3">{longDate(h.date)}</td>
                                <td className="py-1 pr-3">{result(h)}</td>
                                <td className="py-1">{rangeStatus(h).text || "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {groups.length > 0 && (
          <section aria-labelledby="labs-privacy" className="pb-6">
            <h2 id="labs-privacy" className="section-title">
              Privacy
            </h2>
            <p className="mb-3 text-[14px] text-slate">Stored encrypted on your server and shown only to you. They aren&apos;t sent to any other service, including the Claude connector.</p>
            <LabDelete />
          </section>
        )}
      </div>
    </>
  );
}
