import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Meter } from "@/components/meter";
import { FoodComposer } from "@/components/food/food-composer";
import { DeleteLog, MealActions, WaterButtons, WeightEntry, CanIHave } from "@/components/food/day-tools";
import { daySummary, healthFoodTotals, weightOverview } from "@/server/services/nutrition";
import { getProfile, today } from "@/server/services/profile";
import { getPermissions } from "@/server/services/integrations";
import { getLlm } from "@/integrations/llm";
import { addDays } from "@/core/dates";
import { dayLabel, fmtWeight, hourIn } from "@/lib/format";
import { CONFIDENCE_LABEL, MEALS, defaultMeal, type Confidence } from "@/components/food/types";

export const dynamic = "force-dynamic";

export default async function NutritionPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const sp = await searchParams;
  const t = await today();
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && sp.date <= t ? sp.date : t;
  const profile = await getProfile();
  const hour = date === t ? hourIn(profile.timezone) : 21;
  const [day, weight, perms, fromHealth] = await Promise.all([daySummary(date, hour), weightOverview(30), getPermissions("llm"), healthFoodTotals(date)]);
  const llmVision = Boolean(getLlm()) && perms.photoEstimates === true;
  const tg = day.targets;
  const method = (tg?.method ?? {}) as { isEstimate?: boolean; source?: string; clinicianOverride?: boolean };
  const units = profile.units;

  return (
    <>
      <PageHeader title="Nutrition" sub={date === t ? `Today, ${dayLabel(date)}` : dayLabel(date)} />
      <div className="space-y-5">
        <nav className="flex justify-between text-[15px]" aria-label="Day">
          <Link className="text-spruce" href={`/nutrition?date=${addDays(date, -1)}`}>
            Previous day
          </Link>
          {date !== t && (
            <Link className="text-spruce" href={`/nutrition?date=${addDays(date, 1)}`}>
              Next day
            </Link>
          )}
        </nav>

        {tg ? (
          <section aria-labelledby="targets-title" className="space-y-3 rounded-lg bg-paper p-4">
            <div className="flex items-baseline justify-between">
              <h2 id="targets-title" className="text-[1.4rem]">
                {Math.round(day.totals.kcal).toLocaleString()} <span className="text-[1rem] font-normal text-slate">of about {tg.calories.toLocaleString()} kcal</span>
              </h2>
              {day.totals.estimatedShare > 0.3 && <span className="tag-estimate">mostly estimates</span>}
            </div>
            <p className="text-[13px] text-slate">
              Range {tg.caloriesMin.toLocaleString()}–{tg.caloriesMax.toLocaleString()} kcal. {method.clinicianOverride ? "Set by your clinician." : "Targets are estimates and get recalibrated weekly from your weight trend."} Workout calories are not added back.
            </p>
            <Meter label="Protein" value={day.totals.proteinG} max={tg.proteinG} unit="g" />
            <Meter label="Fiber" value={day.totals.fiberG} max={tg.fiberG} unit="g" />
            <Meter label="Carbs" value={day.totals.carbsG} max={tg.carbsG} unit="g" />
            <Meter label="Fat" value={day.totals.fatG} max={tg.fatG} unit="g" />
            <details className="text-[15px]">
              <summary className="cursor-pointer font-medium text-spruce">Limits and water</summary>
              <div className="mt-3 space-y-3">
                <Meter label="Saturated fat" value={day.totals.satFatG} max={tg.satFatMaxG} unit="g" limit />
                <Meter label="Sodium" value={day.totals.sodiumMg} max={tg.sodiumMaxMg} unit="mg" limit />
                <Meter label="Added sugar" value={day.totals.addedSugarG} max={tg.addedSugarMaxG} unit="g" limit />
                <Meter label="Water" value={day.waterMl} max={tg.waterMl} unit="ml" />
                <p className="text-[13px] text-slate">{tg.rationale}</p>
              </div>
            </details>
            {day.advice.length > 0 && (
              <ul className="space-y-1 border-t border-line pt-3 text-[15px]">
                {day.advice.slice(0, 3).map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <p className="rounded-lg bg-paper p-4 text-[15px]">Log your weight below to get calorie and protein targets.</p>
        )}

        {fromHealth && (
          <section aria-labelledby="health-food-title" className="space-y-1 rounded-lg bg-paper p-4 text-[15px]">
            <h2 id="health-food-title" className="font-semibold">
              From your food app, through Apple Health
            </h2>
            <p>
              {[
                fromHealth.kcal !== null && `${Math.round(fromHealth.kcal).toLocaleString()} kcal`,
                fromHealth.proteinG !== null && `${Math.round(fromHealth.proteinG)} g protein`,
                fromHealth.fiberG !== null && `${Math.round(fromHealth.fiberG)} g fiber`,
              ]
                .filter(Boolean)
                .join(", ")}
              {tg && fromHealth.kcal !== null ? <span className="text-slate"> (target about {tg.calories.toLocaleString()} kcal)</span> : null}
            </p>
            <p className="hint text-[13px]">As of the last Apple Health sync, so food logged after it may be missing. These totals are shown here but not added to what you log in this app.</p>
          </section>
        )}

        <FoodComposer date={date} llmVision={llmVision} initialMeal={date === t ? defaultMeal(hour) : "dinner"} />

        <section aria-labelledby="log-list">
          <h2 id="log-list" className="section-title">
            What you&apos;ve logged
          </h2>
          <div className="group-list">
            {MEALS.map((m) => {
              const rows = day.logs.filter((l) => l.meal === m.value);
              const kcal = rows.reduce((a, r) => a + r.kcal, 0);
              return (
                <div key={m.value}>
                  <div className="flex items-baseline justify-between px-4 pt-3">
                    <h3 className="font-semibold">{m.label}</h3>
                    {rows.length > 0 && <span className="num text-[15px] text-slate">{Math.round(kcal)} kcal</span>}
                  </div>
                  <ul>
                    {rows.map((r) => (
                      <li key={r.id} className="flex items-start justify-between gap-3 px-4 py-1.5 text-[15px]">
                        <span>
                          {r.description}
                          <span className="ml-2 text-[13px] text-slate">
                            <span className="num">{Math.round(r.kcal)}</span> kcal, <span className="num">{Math.round(r.proteinG)}</span> g protein
                            {(r.confidence === "estimate" || r.confidence === "photo_estimate") && <span className="tag-estimate ml-1">{CONFIDENCE_LABEL[r.confidence as Confidence]}</span>}
                          </span>
                        </span>
                        <DeleteLog id={r.id} label={r.description} />
                      </li>
                    ))}
                  </ul>
                  <MealActions date={date} meal={m.value} logIds={rows.map((r) => r.id)} yesterday={addDays(date, -1)} />
                </div>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="water-title" className="flex items-center justify-between gap-3">
          <h2 id="water-title" className="text-[1.1rem]">
            Water <span className="num font-normal text-slate">{(day.waterMl / 1000).toFixed(1)} L</span>
          </h2>
          <WaterButtons date={date} />
        </section>

        <section id="weight" aria-labelledby="weight-title" className="scroll-mt-4">
          <h2 id="weight-title" className="section-title">
            Weight
          </h2>
          <p className="mb-2 text-[15px]">
            {weight.summary.trendKg != null ? (
              <>
                Trend <span className="num">{fmtWeight(weight.summary.trendKg, units)}</span>
                {weight.summary.latestScaleKg != null && (
                  <span className="text-slate">
                    {" "}
                    (last weigh-in <span className="num">{fmtWeight(weight.summary.latestScaleKg, units)}</span>)
                  </span>
                )}
              </>
            ) : (
              "No weigh-ins yet."
            )}
          </p>
          <WeightEntry units={units} date={date} />
          <p className="hint mt-1 text-[13px]">Weigh in the morning, after the bathroom, before eating. Daily ups and downs of 1–3 lb are water, not fat.</p>
        </section>

        <section aria-labelledby="ask-title">
          <h2 id="ask-title" className="section-title">
            Can I have…?
          </h2>
          <CanIHave />
        </section>
      </div>
    </>
  );
}
