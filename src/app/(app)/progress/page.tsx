import { PageHeader } from "@/components/page-header";
import { LineChart, ColumnChart, TableView } from "@/components/charts";
import { SERIES } from "@/lib/chart-colors";
import { progressOverview } from "@/server/services/analytics";
import { getProfile } from "@/server/services/profile";
import Link from "next/link";
import { fromKg, fmtWeight, timeAgo } from "@/lib/format";
import { healthDays, type HealthDay } from "@/server/services/health-days";
import { healthLinkStatus } from "@/server/services/health-link";
import { labCount } from "@/server/services/labs";

export const dynamic = "force-dynamic";

const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg bg-paper p-3">
      <p className="text-[13px] text-slate">{label}</p>
      <p className="text-[1.6rem] font-semibold leading-tight" style={{ fontFamily: "var(--font-cond)" }}>
        {value}
      </p>
      {note && <p className="text-[12px] text-slate">{note}</p>}
    </div>
  );
}

/** When the Apple Health sync last sent anything, as "12 min ago". */
async function lastHealthSync(): Promise<string | null> {
  const l = await healthLinkStatus();
  return l.lastReceivedAt ? timeAgo(l.lastReceivedAt, Date.now()) : null;
}

export default async function ProgressPage() {
  const [p, profile, health, lastReceived, month, labs] = await Promise.all([progressOverview(), getProfile(), healthDays(7), lastHealthSync(), healthDays(30), labCount()]);
  // Latest value within 30 days: the watch estimates VO2 max only now and then.
  const latest = <K extends keyof Omit<HealthDay, "date">>(k: K) => month.find((d) => d[k] != null);
  const steps = latest("steps");
  const sleep = latest("sleepHours");
  const rhr = latest("restingHeartRate");
  const hrv = latest("hrvMs");
  const vo2 = latest("vo2max");
  const fat = latest("bodyFatPct");
  const imperial = profile.units === "imperial";
  // Everything else Apple Health sends, newest reading within 30 days, shown only when it arrived.
  const more: Array<{ label: string; value: string; note: string }> = [];
  const add = <K extends keyof Omit<HealthDay, "date">>(k: K, label: string, show: (v: number, d: HealthDay) => string, kind: string) => {
    const d = latest(k);
    if (d && d[k] != null) more.push({ label, value: show(d[k] as number, d), note: `${kind}, ${shortDate(d.date)}` });
  };
  add("exerciseMin", "Exercise minutes", (v) => `${v} min`, "Apple Watch");
  add("standHours", "Stand hours", (v) => `${v}`, "Apple Watch");
  add("distanceKm", "Walking and running", (v) => (imperial ? `${(v * 0.621371).toFixed(1)} mi` : `${v.toFixed(1)} km`), "measured");
  add("sleepDeepHours", "Deep sleep", (v) => `${v} h`, "Apple Watch estimate");
  add("sleepRemHours", "REM sleep", (v) => `${v} h`, "Apple Watch estimate");
  add("walkingHeartRate", "Walking heart rate", (v) => `${v} bpm`, "average");
  add("heartRateRecovery", "Cardio recovery", (v) => `${v} bpm`, "drop 1 min after exercise");
  add("respiratoryRate", "Breathing rate", (v) => `${v}/min`, "during sleep");
  add("bloodOxygenPct", "Blood oxygen", (v) => `${v}%`, "measured");
  add("bpSystolic", "Blood pressure", (v, d) => `${v}/${d.bpDiastolic ?? "—"}`, "mmHg, measured");
  add("leanMassKg", "Lean mass", (v) => (imperial ? `${(v / 0.45359237).toFixed(1)} lb` : `${v} kg`), "scale estimate");
  add("waistCm", "Waist", (v) => (imperial ? `${(v / 2.54).toFixed(1)} in` : `${v} cm`), "measured");
  add("waterMl", "Water", (v) => (imperial ? `${Math.round(v / 29.5735)} fl oz` : `${(v / 1000).toFixed(1)} L`), "logged");
  const dash = (n: number | null) => (n == null ? "—" : n.toLocaleString("en-US"));
  const u = profile.units;
  const unit = u === "imperial" ? "lb" : "kg";
  const w = p.weight;
  const wSeries = w.series.slice(-120);
  const ws = w.summary;
  const goal = profile.goalWeightKg ? fromKg(profile.goalWeightKg, u) : null;
  const signed = (kg: number | null) => (kg == null ? "—" : `${kg > 0 ? "+" : kg < 0 ? "−" : ""}${Math.abs(fromKg(kg, u)).toFixed(1)} ${unit}`);
  const weekly = p.weekly;
  const thisWeek = weekly[weekly.length - 1];

  return (
    <>
      <PageHeader title="Progress" sub="Real change, separated from day-to-day noise" />
      <div className="space-y-7">
        <section aria-labelledby="verdict">
          <h2 id="verdict" className="text-[1.4rem]">
            Am I getting in better shape?
          </h2>
          {p.verdict.length ? (
            <ul className="mt-2 space-y-2 text-[15px] leading-snug">
              {p.verdict.map((v) => (
                <li key={v}>{v}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[15px] text-slate">It takes about 4–6 weeks of consistent training before fitness changes show up reliably. Keep going; this section fills in as data arrives.</p>
          )}
        </section>

        <section aria-labelledby="apple-health">
          <h2 id="apple-health" className="section-title">
            From Apple Health
          </h2>
          {month.length === 0 ? (
            <p className="text-[15px] text-slate">
              Nothing from Apple Health in the last 30 days.{" "}
              <Link href="/settings#apple" className="text-spruce underline">
                Set up the sync in Settings
              </Link>
              .
            </p>
          ) : (
            <div className="rounded-lg bg-paper p-4">
              <div className="grid grid-cols-2 gap-2">
                <Stat label="Steps" value={dash(steps?.steps ?? null)} note={steps ? shortDate(steps.date) : undefined} />
                <Stat label="Sleep" value={sleep ? `${sleep.sleepHours} h` : "—"} note={sleep ? shortDate(sleep.date) : undefined} />
                <Stat label="Resting heart rate" value={rhr ? `${rhr.restingHeartRate} bpm` : "—"} note={rhr ? shortDate(rhr.date) : undefined} />
                <Stat label="Heart rate variability" value={hrv ? `${hrv.hrvMs} ms` : "—"} note={hrv ? shortDate(hrv.date) : undefined} />
                {vo2 && <Stat label="Cardio fitness (VO₂ max)" value={`${vo2.vo2max}`} note={`Apple Watch estimate, ${shortDate(vo2.date)}`} />}
                {fat && <Stat label="Body fat" value={`${fat.bodyFatPct}%`} note={`scale estimate, ${shortDate(fat.date)}`} />}
              </div>
              {more.length > 0 && (
                <dl aria-label="More Apple Health readings" className="mt-3 divide-y divide-line border-y border-line">
                  {more.map((m) => (
                    <div key={m.label} className="flex items-baseline justify-between gap-3 py-2">
                      <dt className="min-w-0">
                        <span className="block text-[15px]">{m.label}</span>
                        <span className="block text-[12px] text-slate">{m.note}</span>
                      </dt>
                      <dd className="num shrink-0 text-[1.15rem] font-semibold" style={{ fontFamily: "var(--font-cond)" }}>
                        {m.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {health.length > 0 && (
                <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-[14px]">
                  <caption className="sr-only">Apple Health numbers for the last 7 days</caption>
                  <thead>
                    <tr className="text-slate">
                      <th className="py-1 pr-3 font-medium">Date</th>
                      <th className="py-1 pr-3 font-medium">Steps</th>
                      <th className="py-1 pr-3 font-medium">Sleep (h)</th>
                      <th className="py-1 pr-3 font-medium">Resting HR</th>
                      <th className="py-1 pr-3 font-medium">Active kcal (est.)</th>
                    </tr>
                  </thead>
                  <tbody className="num">
                    {health.map((d) => (
                      <tr key={d.date} className="border-t border-line">
                        <td className="py-1 pr-3">{shortDate(d.date)}</td>
                        <td className="py-1 pr-3">{dash(d.steps)}</td>
                        <td className="py-1 pr-3">{d.sleepHours ?? "—"}</td>
                        <td className="py-1 pr-3">{d.restingHeartRate ?? "—"}</td>
                        <td className="py-1 pr-3">{dash(d.activeKcal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
              <p className="mt-2 text-[13px] text-slate">
                {lastReceived ? `Last received ${lastReceived}. ` : ""}Today&apos;s numbers fill in through the day as your phone sends them. Active calories are your watch&apos;s estimate. Workouts Apple Health sends show up in Training and tick off the matching planned session.
              </p>
            </div>
          )}
        </section>

        <section aria-labelledby="weight">
          <h2 id="weight" className="section-title">
            Weight
          </h2>
          <div className="rounded-lg bg-paper p-4">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
              <div>
                <p className="text-[13px] text-slate">Trend weight</p>
                <p className="text-[3rem] font-semibold leading-none" style={{ fontFamily: "var(--font-cond)" }}>
                  {ws.trendKg != null ? fromKg(ws.trendKg, u).toFixed(1) : "—"}
                  <span className="ml-1 text-[1rem] font-normal text-slate">{unit}</span>
                </p>
              </div>
              <div className="text-[15px]">
                <p>
                  30 days: <span className="num">{signed(ws.change30dKg)}</span>
                </p>
                {p.lostKg != null && p.lostKg > 0 && (
                  <p>
                    Since you started: <span className="num">−{fmtWeight(p.lostKg, u)}</span>
                  </p>
                )}
              </div>
            </div>
            <p className="mt-2 text-[14px] text-slate">{ws.explanation}</p>
            <div className="mt-3">
              <LineChart
                label={`Weight trend over the last ${wSeries.length} days`}
                unit={unit}
                reference={goal ? { value: Math.round(goal * 10) / 10, name: "Goal" } : undefined}
                series={[
                  { name: "Weigh-in", color: SERIES[1], mode: "dots", points: wSeries.map((s) => ({ x: s.date, y: s.scaleKg == null ? null : Math.round(fromKg(s.scaleKg, u) * 10) / 10 })) },
                  { name: "Trend", color: SERIES[0], mode: "line", points: wSeries.map((s) => ({ x: s.date, y: Math.round(fromKg(s.trendKg, u) * 10) / 10 })) },
                ]}
              />
              <TableView caption="Weight by day" columns={["Date", `Weigh-in (${unit})`, `Trend (${unit})`]} rows={wSeries.filter((s) => s.scaleKg != null).map((s) => [shortDate(s.date), fromKg(s.scaleKg!, u).toFixed(1), fromKg(s.trendKg, u).toFixed(1)]).reverse()} />
            </div>
          </div>
        </section>

        <section aria-labelledby="consistency">
          <h2 id="consistency" className="section-title">
            Active minutes per week
          </h2>
          <div className="rounded-lg bg-paper p-4">
            <ColumnChart
              label="Completed workout minutes for each of the last 12 weeks"
              unit="min"
              reference={{ value: 150, name: "Health guideline" }}
              data={weekly.map((x) => ({ key: x.weekStart, label: shortDate(x.weekStart), value: x.completedMinutes, detail: `${x.completedSessions} of ${x.plannedSessions} sessions` }))}
            />
            <p className="mt-2 text-[14px] text-slate">
              The dashed line is the CDC/AHA guideline of 150 minutes of moderate activity a week. You build toward it gradually; it isn&apos;t a week-one target.
              {thisWeek && ` This week so far: ${thisWeek.completedMinutes} of ${thisWeek.plannedMinutes} planned minutes.`}
            </p>
            <TableView caption="Weekly minutes" columns={["Week of", "Done (min)", "Planned (min)", "Sessions"]} rows={weekly.map((x) => [shortDate(x.weekStart), x.completedMinutes, x.plannedMinutes, `${x.completedSessions}/${x.plannedSessions}`]).reverse()} />
          </div>
        </section>

        <section aria-labelledby="fitness">
          <h2 id="fitness" className="section-title">
            Fitness markers
          </h2>
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Longest ride" value={`${p.endurance.longestRideMin} min`} />
            <Stat label="Rides of 30+ min" value={String(p.endurance.ridesOver30)} />
            <Stat label="Strength, 30 days" value={String(p.strength.sessions30d)} note="sessions" />
          </div>
          {p.rpe.early != null && p.rpe.recent != null && (
            <p className="mt-3 text-[15px]">
              Average effort rating: first workouts <span className="num">{p.rpe.early.toFixed(1)}</span>, recent <span className="num">{p.rpe.recent.toFixed(1)}</span> out of 10.
            </p>
          )}
          {p.trends.length > 0 && (
            <ul className="group-list mt-3">
              {p.trends.map((t) => (
                <li key={t.key} className="px-4 py-3 text-[15px]">
                  <p className="font-semibold">{t.label}</p>
                  <p className="text-slate">{t.explanation}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="hint mt-2 text-[13px]">Rides are only compared with similar rides (same type and length). Output per heartbeat rising means your heart is working less for the same work.</p>
        </section>

        {p.nutrition && (
          <section aria-labelledby="food">
            <h2 id="food" className="section-title">
              Food, last 30 days
            </h2>
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Days logged" value={`${p.nutrition.daysLogged}/${p.nutrition.daysTotal}`} />
              <Stat label="Avg protein" value={p.nutrition.avgProteinG != null ? `${p.nutrition.avgProteinG} g` : "—"} note={p.targets ? `goal ${p.targets.proteinG} g` : undefined} />
              <Stat label="Avg fiber" value={p.nutrition.avgFiberG != null ? `${p.nutrition.avgFiberG} g` : "—"} note={p.targets ? `goal ${p.targets.fiberG} g` : undefined} />
            </div>
            <p className="mt-2 text-[14px] text-slate">
              {p.nutrition.daysInCalorieRange} logged days within 200 kcal of your target. Unlogged days aren&apos;t counted, so totals reflect only what you recorded.
            </p>
          </section>
        )}

        {p.sleep.days.length > 2 && (
          <section aria-labelledby="sleep">
            <h2 id="sleep" className="section-title">
              Sleep
            </h2>
            <div className="rounded-lg bg-paper p-4">
              <ColumnChart label="Hours of sleep per night, last 30 days" unit="h" reference={{ value: 7, name: "7 hours" }} data={p.sleep.days.map((s) => ({ key: s.date, label: shortDate(s.date), value: s.hours }))} />
              <p className="mt-2 text-[14px] text-slate">Average {p.sleep.avgHours} h. Adults do best with 7 or more hours (CDC).</p>
              <TableView caption="Sleep by night" columns={["Night", "Hours"]} rows={p.sleep.days.map((s) => [shortDate(s.date), s.hours]).reverse()} />
            </div>
          </section>
        )}

        {p.restingHr.length > 4 && (
          <section aria-labelledby="rhr">
            <h2 id="rhr" className="section-title">
              Resting heart rate
            </h2>
            <div className="rounded-lg bg-paper p-4">
              <LineChart label="Resting heart rate from Apple Health" unit="bpm" series={[{ name: "Resting heart rate", color: SERIES[0], mode: "line", points: p.restingHr.map((r) => ({ x: r.date, y: r.bpm })) }]} />
              <p className="mt-2 text-[14px] text-slate">A slowly falling resting heart rate over months is a sign of better aerobic fitness. Single days vary with sleep, stress and illness.</p>
              <TableView caption="Resting heart rate" columns={["Date", "bpm"]} rows={p.restingHr.map((r) => [shortDate(r.date), Math.round(r.bpm)]).reverse()} />
            </div>
          </section>
        )}

        {labs > 0 && (
          <section aria-labelledby="labs">
            <h2 id="labs" className="section-title">
              Lab results
            </h2>
            <Link href="/progress/labs" className="flex items-center justify-between rounded-lg bg-paper p-4 text-[15px]">
              <span>
                {labs} result{labs === 1 ? "" : "s"} from your health records
                <span className="block text-[13px] text-slate">For reference only; not used for your plan</span>
              </span>
              <span aria-hidden className="text-slate">›</span>
            </Link>
          </section>
        )}

        {p.milestones.length > 0 && (
          <section aria-labelledby="milestones" className="pb-6">
            <h2 id="milestones" className="section-title">
              Milestones
            </h2>
            <ul className="group-list">
              {p.milestones
                .slice()
                .reverse()
                .map((m) => (
                  <li key={m.key} className="px-4 py-3">
                    <p className="font-semibold">{m.title}</p>
                    <p className="text-[13px] text-slate">
                      {m.description} {shortDate(m.achievedOn)}
                    </p>
                  </li>
                ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
