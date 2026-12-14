import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { RegeneratePlan, UseRecipe, GroceryCheck, GroceryAdd, GroceryRebuild, PantryAdd, PantryRemove, RecipeImport } from "@/components/meals/meal-actions";
import { generateWeekMealPlan, getMealPlan, getGroceryList, listPantry, listRecipes, suggestFromPantry } from "@/server/services/meals";
import { today } from "@/server/services/profile";
import { addDays, weekStart } from "@/core/dates";
import { DEPARTMENT_LABEL } from "@/core/meals/grocery";
import { dayLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

const VIEWS = [
  { id: "plan", label: "Plan" },
  { id: "grocery", label: "Groceries" },
  { id: "pantry", label: "Pantry" },
  { id: "recipes", label: "Recipes" },
] as const;
type View = (typeof VIEWS)[number]["id"];

const KIND_LABEL: Record<string, string> = { cook: "Cook", leftovers: "Leftovers", prepped: "Prepped", simple: "Simple", flex: "Flexible" };
const TAG_LABEL: Record<string, string> = { kid_friendly: "Kid-friendly", leftovers: "Leftovers", reheats_well: "Reheats well", freezer_friendly: "Freezes", high_protein: "High protein", high_fiber: "High fiber", vegetarian: "Vegetarian", one_pan: "One pan", sheet_pan: "Sheet pan", slow_cooker: "Slow cooker", no_cook: "No cook", make_ahead: "Make ahead", healthier_classic: "Healthier classic" };

export default async function MealsPage({ searchParams }: { searchParams: Promise<{ view?: string; week?: string; swap?: string; tag?: string }> }) {
  const sp = await searchParams;
  const view: View = (VIEWS.find((v) => v.id === sp.view)?.id ?? (sp.swap ? "recipes" : "plan")) as View;
  const t = await today();
  const ws = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? weekStart(sp.week) : weekStart(t);
  const swap = sp.swap?.match(/^(\d{4}-\d{2}-\d{2}):(breakfast|lunch|dinner|snack)$/);

  return (
    <>
      <PageHeader title="Meals" sub={`Week of ${dayLabel(ws)}`} />
      <nav className="mb-5 grid grid-cols-4 rounded-lg bg-wash p-1 text-center text-[14px]" aria-label="Meals sections">
        {VIEWS.map((v) => (
          <Link key={v.id} href={`/meals?view=${v.id}${ws !== weekStart(t) ? `&week=${ws}` : ""}`} aria-current={view === v.id ? "page" : undefined} className={`rounded-md py-1.5 ${view === v.id ? "bg-paper font-semibold text-ink shadow-sm" : "text-slate"}`}>
            {v.label}
          </Link>
        ))}
      </nav>
      {view === "plan" && <PlanView ws={ws} t={t} />}
      {view === "grocery" && <GroceryView ws={ws} />}
      {view === "pantry" && <PantryView />}
      {view === "recipes" && <RecipesView ws={ws} swap={swap ? { date: swap[1]!, meal: swap[2]! } : null} tag={sp.tag ?? null} />}
    </>
  );
}

async function PlanView({ ws, t }: { ws: string; t: string }) {
  const plan = (await getMealPlan(ws)) ?? (await generateWeekMealPlan(ws));
  return (
    <div className="space-y-5">
      {plan.prepDay.tasks.length > 0 && (
        <section className="rounded-lg bg-paper p-4">
          <h2 className="text-[1.3rem]">Prep on {dayLabel(plan.prepDay.date).split(",")[0]}</h2>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-[15px]">
            {plan.prepDay.tasks.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
      )}
      <ol className="space-y-4">
        {plan.days.map((d) => {
          const dinner = d.meals.find((m) => m.meal === "dinner");
          const others = d.meals.filter((m) => m.meal !== "dinner");
          return (
            <li key={d.date} className={`rounded-lg ${d.date === t ? "bg-paper ring-1 ring-line" : ""}`}>
              <p className={`px-1 text-[13px] ${d.date === t ? "px-4 pt-3 font-bold" : "text-slate"}`}>{d.date === t ? `Today, ${dayLabel(d.date)}` : dayLabel(d.date)}</p>
              <div className={d.date === t ? "px-4 pb-3" : "px-1"}>
                {dinner && (
                  <div className="mt-1 flex items-start justify-between gap-3">
                    <div>
                      {dinner.slug ? (
                        <Link href={`/meals/recipe/${dinner.slug}`} className="text-[1.15rem] font-semibold leading-tight">
                          {dinner.title}
                        </Link>
                      ) : (
                        <span className="text-[1.15rem] font-semibold">{dinner.title}</span>
                      )}
                      <p className="text-[13px] text-slate">
                        Dinner, {KIND_LABEL[dinner.kind]?.toLowerCase()}
                        {dinner.servingsToCook ? `, makes ${dinner.servingsToCook} servings` : ""}
                        {dinner.adultPortion !== 1 ? `, your portion ${dinner.adultPortion}` : ""}
                      </p>
                      {dinner.note && <p className="text-[13px] text-slate">{dinner.note}</p>}
                    </div>
                    <Link href={`/meals?swap=${d.date}:dinner&week=${ws}`} className="shrink-0 text-[14px] text-spruce">
                      Swap
                    </Link>
                  </div>
                )}
                <ul className="mt-1 space-y-0.5 text-[15px]">
                  {others.map((m) => (
                    <li key={m.meal} className="flex justify-between gap-3">
                      <span>
                        <span className="text-slate capitalize">{m.meal}: </span>
                        {m.slug ? <Link href={`/meals/recipe/${m.slug}`}>{m.title}</Link> : m.title}
                      </span>
                      <Link href={`/meals?swap=${d.date}:${m.meal}&week=${ws}`} className="shrink-0 text-[13px] text-spruce">
                        Swap
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="num mt-1 text-[13px] text-slate">
                  About {Math.round(d.adultEstimate.kcal)} kcal and {Math.round(d.adultEstimate.proteinG)} g protein for you (estimate)
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {plan.notes.length > 0 && (
        <ul className="hint space-y-1 text-[14px]">
          {plan.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap justify-between gap-3 pb-4 text-[15px]">
        <RegeneratePlan weekStart={ws} />
        <Link className="self-center text-spruce" href={`/meals?week=${addDays(ws, 7)}`}>
          Next week
        </Link>
      </div>
    </div>
  );
}

async function GroceryView({ ws }: { ws: string }) {
  const g = await getGroceryList(ws);
  return (
    <div className="space-y-5">
      <p className="text-[15px] text-slate">
        {g.total} items for the week, grouped by store section. Items you marked as in the pantry are left off. {g.labelReminder}
      </p>
      {g.groups.map((grp) => (
        <section key={grp.department} aria-labelledby={`dept-${grp.department}`}>
          <h2 id={`dept-${grp.department}`} className="section-title">
            {DEPARTMENT_LABEL[grp.department]}
          </h2>
          <ul className="group-list">
            {grp.items.map((i) => (
              <li key={i.key}>
                <GroceryCheck weekStart={ws} itemKey={i.key} checked={i.checked} label={i.name} detail={i.display} warn={i.checkLabel} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      <GroceryAdd weekStart={ws} />
      <GroceryRebuild weekStart={ws} />
    </div>
  );
}

async function PantryView() {
  const [items, ideas] = await Promise.all([listPantry(), suggestFromPantry(6)]);
  return (
    <div className="space-y-5">
      <section aria-labelledby="ideas">
        <h2 id="ideas" className="section-title">
          Cook with what you have
        </h2>
        {items.length === 0 ? (
          <p className="text-[15px] text-slate">Add what&apos;s in your fridge and cupboard below and I&apos;ll suggest recipes that use it, starting with anything about to expire.</p>
        ) : (
          <ul className="group-list">
            {ideas.map((r) => (
              <li key={r.slug}>
                <Link href={`/meals/recipe/${r.slug}`} className="block px-4 py-3">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold">{r.title}</span>
                    <span className="num text-[14px] text-slate">{r.coverage}% on hand</span>
                  </span>
                  {r.usesExpiring.length > 0 && <span className="block text-[13px] font-medium text-spruce">Uses {r.usesExpiring.join(", ")} before it expires</span>}
                  {r.missing.length > 0 && <span className="block text-[13px] text-slate">Need: {r.missing.slice(0, 5).join(", ")}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="pantry-list">
        <h2 id="pantry-list" className="section-title">
          In the pantry
        </h2>
        {items.length > 0 && (
          <ul className="group-list mb-3">
            {items.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span>
                  {p.name}
                  {p.expiresOn && <span className="ml-2 text-[13px] text-slate">use by {dayLabel(p.expiresOn)}</span>}
                </span>
                <PantryRemove id={p.id} name={p.name} />
              </li>
            ))}
          </ul>
        )}
        <PantryAdd />
      </section>
    </div>
  );
}

async function RecipesView({ ws, swap, tag }: { ws: string; swap: { date: string; meal: string } | null; tag: string | null }) {
  const everything = await listRecipes();
  const all = everything.filter((r) => r.allowed);
  const recipes = all.filter((r) => (!swap || r.mealTypes.includes(swap.meal as never)) && (!tag || r.tags.includes(tag)));
  const tags = ["kid_friendly", "leftovers", "high_protein", "healthier_classic", "make_ahead", "vegetarian", "slow_cooker", "sheet_pan"];
  const blocked = everything.filter((r) => !r.allowed).length;
  return (
    <div className="space-y-5">
      {swap && (
        <p className="rounded-lg bg-paper p-4 text-[15px]">
          Choose a {swap.meal} for {dayLabel(swap.date)}.{" "}
          <Link href="/meals" className="text-spruce">
            Cancel
          </Link>
        </p>
      )}
      <div className="flex flex-wrap gap-2" aria-label="Filter recipes">
        {tags.map((x) => (
          <Link key={x} href={tag === x ? `/meals?view=recipes${swap ? `&swap=${swap.date}:${swap.meal}` : ""}` : `/meals?view=recipes&tag=${x}${swap ? `&swap=${swap.date}:${swap.meal}` : ""}`} className={`rounded-full px-3 py-1 text-[14px] ${tag === x ? "bg-ink text-paper" : "bg-wash"}`}>
            {TAG_LABEL[x]}
          </Link>
        ))}
      </div>
      <ul className="group-list">
        {recipes.map((r) => (
          <li key={r.slug} className="flex items-start justify-between gap-3 px-4 py-3">
            <Link href={`/meals/recipe/${r.slug}`} className="flex-1">
              <span className="block font-semibold">
                {r.title}
                {r.favorite && <span className="sr-only"> (favorite)</span>}
              </span>
              <span className="num text-[13px] text-slate">
                {r.prepMin + r.cookMin} min, {Math.round(r.nutritionPerServing.kcal)} kcal and {Math.round(r.nutritionPerServing.proteinG)} g protein per serving
              </span>
            </Link>
            {swap && <UseRecipe weekStart={ws} date={swap.date} meal={swap.meal} slug={r.slug} />}
          </li>
        ))}
      </ul>
      {blocked > 0 && <p className="hint text-[13px]">{blocked} imported recipe(s) hidden because they contain peanuts or tree nuts.</p>}
      {!swap && (
        <section aria-labelledby="import-title" className="rounded-lg bg-paper p-4">
          <h2 id="import-title" className="mb-2 text-[1.3rem]">
            Add a recipe
          </h2>
          <RecipeImport />
        </section>
      )}
    </div>
  );
}
