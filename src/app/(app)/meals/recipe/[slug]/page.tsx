import Link from "next/link";
import { notFound } from "next/navigation";
import { getRecipe } from "@/server/services/meals";
import { getProfile } from "@/server/services/profile";
import { getIngredient } from "@/core/meals/ingredients";
import { isRecipeAllowed } from "@/core/meals/recipes";
import { RecipeFeedback, LogServing } from "@/components/meals/meal-actions";

export const dynamic = "force-dynamic";

function fmtQty(q: number) {
  if (!q) return "";
  const whole = Math.floor(q);
  const frac = q - whole;
  const map: Array<[number, string]> = [
    [0.25, "¼"],
    [0.33, "⅓"],
    [0.5, "½"],
    [0.67, "⅔"],
    [0.75, "¾"],
  ];
  const f = map.find(([v]) => Math.abs(frac - v) < 0.05)?.[1];
  if (f) return `${whole || ""}${f}`;
  return String(Math.round(q * 100) / 100);
}

export default async function RecipePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ warn?: string }> }) {
  const { slug } = await params;
  const { warn } = await searchParams;
  const r = await getRecipe(slug);
  if (!r) notFound();
  const profile = await getProfile();
  const allowed = isRecipeAllowed(r, profile.dietary.householdAllergens);
  const n = r.nutritionPerServing;
  const nutFlags = r.allergenFlags.filter((f) => f.level !== "verify_label");
  const labelFlags = r.allergenFlags.filter((f) => f.level === "verify_label");
  const estimate = r.nutritionConfidence === "estimate";

  return (
    <article className="space-y-5 pt-4">
      <Link href="/meals" className="text-[15px] text-spruce">
        Back to Meals
      </Link>
      <header>
        <h1 className="text-[2rem] leading-tight">{r.title}</h1>
        <p className="mt-1 text-[15px] text-slate">{r.description}</p>
        <p className="num mt-2 text-[15px]">
          {r.servings} servings, {r.prepMin} min prep, {r.cookMin} min cooking
        </p>
      </header>

      {!allowed && (
        <p role="alert" className="rounded-lg border-2 border-alert bg-paper p-4 font-semibold text-alert">
          This recipe contains an ingredient your household avoids. It is excluded from meal plans.
        </p>
      )}
      {nutFlags.length > 0 && (
        <ul className="space-y-1 text-[15px] font-semibold text-alert">
          {nutFlags.map((f) => (
            <li key={f.reason}>{f.reason}</li>
          ))}
        </ul>
      )}
      {warn && <p className="rounded-lg bg-paper p-4 text-[15px]">{warn}</p>}

      <section aria-labelledby="nutrition" className="rounded-lg bg-paper p-4">
        <h2 id="nutrition" className="text-[1.2rem]">
          Per serving {estimate && <span className="tag-estimate ml-1 align-middle">estimate</span>}
        </h2>
        <dl className="num mt-2 grid grid-cols-3 gap-y-2 text-[15px]">
          {[
            ["Calories", `${Math.round(n.kcal)}`],
            ["Protein", `${Math.round(n.proteinG)} g`],
            ["Fiber", `${Math.round(n.fiberG ?? 0)} g`],
            ["Carbs", `${Math.round(n.carbsG)} g`],
            ["Fat", `${Math.round(n.fatG)} g`],
            ["Sodium", `${Math.round(n.sodiumMg ?? 0)} mg`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[13px] text-slate">{k}</dt>
              <dd className="text-[1.1rem]">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="hint mt-2 text-[12px]">Calculated from USDA-based ingredient data. Brands vary; these are for your portion planning, not the kids&apos;.</p>
        <div className="mt-3">{allowed && <LogServing recipeId={r.id} title={r.title} perServing={n} confidence={r.nutritionConfidence} portion={1} />}</div>
      </section>

      <section aria-labelledby="ingredients">
        <h2 id="ingredients" className="section-title">
          Ingredients
        </h2>
        <ul className="group-list">
          {r.ingredients.map((i, idx) => {
            const info = i.ingredientKey.startsWith("unmatched:") ? null : getIngredient(i.ingredientKey);
            const name = info?.name ?? i.ingredientKey.replace(/^unmatched:/, "");
            return (
              <li key={idx} className="px-4 py-2 text-[15px]">
                {info ? (
                  <>
                    <span className="num font-medium">
                      {fmtQty(i.qty)} {i.unit !== "each" ? i.unit : ""}
                    </span>{" "}
                    {name}
                    {i.note && <span className="text-slate">, {i.note}</span>}
                    {i.optional && <span className="text-slate"> (optional)</span>}
                  </>
                ) : (
                  <>
                    {i.note ?? name} <span className="text-[13px] text-slate">(not counted in nutrition)</span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {labelFlags.length > 0 && <p className="hint mt-2 text-[13px]">Check labels for nut warnings on: {labelFlags.map((f) => getIngredient(f.ingredientKey ?? "")?.name ?? f.ingredientKey).filter(Boolean).join(", ")}.</p>}
      </section>

      <section aria-labelledby="steps">
        <h2 id="steps" className="section-title">
          Steps
        </h2>
        <ol className="space-y-3">
          {r.steps.map((s, i) => (
            <li key={i} className="flex gap-3 text-[16px] leading-relaxed">
              <span className="num w-6 shrink-0 text-[1.2rem] font-semibold text-spruce">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </section>

      {(r.storage || r.reheating || r.equipment.length > 0) && (
        <section className="space-y-2 text-[15px]">
          {r.equipment.length > 0 && (
            <p>
              <span className="font-semibold">You&apos;ll need:</span> {r.equipment.join(", ")}.
            </p>
          )}
          {r.storage && (
            <p>
              <span className="font-semibold">Leftovers:</span> {r.storage}
            </p>
          )}
          {r.reheating && (
            <p>
              <span className="font-semibold">Reheat:</span> {r.reheating}
            </p>
          )}
        </section>
      )}

      <div className="flex flex-wrap gap-3 pb-6">
        <RecipeFeedback slug={r.slug} favorite={r.favorite} />
        {r.sourceUrl && (
          <a href={r.sourceUrl} rel="noopener noreferrer" target="_blank" className="self-center text-[15px] text-spruce">
            Original recipe
          </a>
        )}
      </div>
    </article>
  );
}
