import type { HistoryStatus } from "@/core/analytics/data-quality";

const longDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * The one-time fill of the past year, through the Health Auto Export automation that already
 * syncs every hour: no file to export or upload. Shown until the history arrives.
 */
export function HistoryFill({ h }: { h: HistoryStatus }) {
  if (h.status !== "thin") return null;
  return (
    <section aria-labelledby="history-fill" className="space-y-2 rounded-lg border border-line p-3 text-[14px]">
      <h3 id="history-fill" className="text-[15px] font-semibold">
        Send your past year, once
      </h3>
      <p>
        The coach has {h.daysWith} day{h.daysWith === 1 ? "" : "s"} of Apple Health so far. Your trends, usual numbers and plan get much better with your history, and the app already on your phone can send it in one go:
      </p>
      <ol className="list-decimal space-y-1.5 pl-5">
        <li>
          Open <b>Health Auto Export</b>, tap <b>Export</b>, then <b>Automated</b>, and open the automation that sends to the coach.
        </li>
        <li>
          Turn on <b>Batch Requests</b> (it splits a big send into small pieces) and save.
        </li>
        <li>
          Scroll to the bottom of the automation, to <b>Export Existing Data</b>, and tap <b>Manual Upload</b> (it appears once the automation is saved). Set <b>Start</b> to <b>{longDate(h.fillFrom)}</b> and <b>End</b> to <b>{longDate(h.fillTo)}</b>, then tap <b>Begin Export</b>. Keep the phone unlocked with the app open until it finishes.
        </li>
        <li>If you made a Workouts automation, do the same Manual Upload there.</li>
      </ol>
      <p className="text-slate">This goes away by itself once the history arrives. Lab results are the one thing Health Auto Export can&apos;t send; see below.</p>
    </section>
  );
}
