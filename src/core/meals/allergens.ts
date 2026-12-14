/**
 * Allergen enforcement for recipes, foods and AI-generated suggestions.
 * Household exclusions (default: peanut, tree_nut) are HARD constraints: any item
 * that contains them is rejected. Items that might contain them are flagged for
 * label verification. Labels and cross-contact must always be checked by the user.
 */
import type { AllergenFlag } from "../types";

export const ALLERGEN_LABELS: Record<string, string> = {
  peanut: "Peanuts",
  tree_nut: "Tree nuts",
  milk: "Milk",
  egg: "Egg",
  wheat: "Wheat",
  gluten: "Gluten",
  soy: "Soy",
  fish: "Fish",
  shellfish: "Shellfish",
  sesame: "Sesame",
};

const CONTAINS: Record<string, RegExp> = {
  peanut: /\b(peanuts?|peanut butter|groundnuts?|arachis|goober|monkey nuts?|beer nuts?|satay)\b/i,
  tree_nut: /\b(almonds?|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|filberts?|macadamias?|brazil nuts?|pine nuts?|pignoli|chestnuts?|praline|marzipan|nougat|gianduja|nutella|frangipane|amaretti|almond (milk|flour|extract)|nut (butter|milk|flour|meal|oil)|mixed nuts|trail mix|pesto|baklava)\b/i,
  milk: /\b(milk|cheese|butter(?!nut)|cream|yogurt|yoghurt|whey|casein|ghee|mozzarella|parmesan|cheddar|ricotta|feta)\b/i,
  egg: /\b(eggs?|egg whites?|mayonnaise|mayo|meringue)\b/i,
  wheat: /\b(wheat|flour|bread|pasta|spaghetti|tortillas?(?! chips)|panko|breadcrumbs?|couscous|naan|pita|buns?|bagel|english muffin|crackers?)\b/i,
  soy: /\b(soy|soya|tofu|edamame|tempeh|miso|soy sauce|tamari)\b/i,
  fish: /\b(salmon|tuna|cod|tilapia|trout|halibut|anchov(y|ies)|sardines?|fish sauce|fish)\b/i,
  shellfish: /\b(shrimp|prawns?|crab|lobster|scallops?|clams?|mussels?|oysters?|crawfish)\b/i,
  sesame: /\b(sesame|tahini|hummus|benne)\b/i,
};

/** Items where nut cross-contact or hidden nut ingredients are common: always check the label. */
const VERIFY_LABEL = /\b(granola|cereal bars?|energy bars?|protein bars?|chocolate( chips)?|baked goods|cookies?|brownies?|muffins?|pastr(y|ies)|ice cream|mole|curry paste|bbq sauce|barbecue sauce|asian sauce|stir[- ]?fry sauce|salad dressing|veggie burgers?|plant[- ]based (burger|meat)|cereal|crackers?|bakery|donuts?|doughnuts?|cake|pie crust)\b/i;
/** Coconut is no longer an FDA-listed tree nut (2025 guidance) but many allergists still advise caution. */
const UNCERTAIN = /\b(coconut|shea|nutmeg|water chestnut|butternut)\b/i;
const FALSE_POSITIVES = /\b(nutmegs?|butternuts?|water chestnuts?|doughnuts?|donuts?|coconuts?)\b/gi;

export function detectAllergens(text: string): { contains: string[]; verifyLabel: boolean; uncertain: string[] } {
  const cleaned = text.replace(FALSE_POSITIVES, (m) => m.replace(/nut/gi, "n_t"));
  const contains = Object.entries(CONTAINS)
    .filter(([, re]) => re.test(cleaned))
    .map(([k]) => k);
  if (contains.includes("wheat")) contains.push("gluten");
  const uncertain: string[] = [];
  const u = text.match(UNCERTAIN);
  if (u) uncertain.push(u[0].toLowerCase());
  return { contains: [...new Set(contains)], verifyLabel: VERIFY_LABEL.test(text), uncertain };
}

export interface AllergenCheck {
  allowed: boolean;
  flags: AllergenFlag[];
}

/**
 * Check a list of ingredient names/descriptions against household exclusions.
 * `knownAllergens` lets callers pass structured allergen tags (e.g. from Open Food Facts).
 */
export function checkItems(
  items: Array<{ name: string; key?: string; knownAllergens?: string[]; traces?: string[]; checkLabel?: boolean }>,
  excluded: string[],
): AllergenCheck {
  const flags: AllergenFlag[] = [];
  let allowed = true;
  for (const item of items) {
    const det = detectAllergens(item.name);
    const all = new Set([...(item.knownAllergens ?? []), ...det.contains]);
    for (const ex of excluded) {
      if (all.has(ex)) {
        allowed = false;
        flags.push({ allergen: ex, level: "contains", reason: `${item.name} contains ${ALLERGEN_LABELS[ex] ?? ex}.`, ingredientKey: item.key });
      } else if (item.traces?.includes(ex)) {
        allowed = false;
        flags.push({ allergen: ex, level: "may_contain", reason: `${item.name}: label lists possible traces of ${ALLERGEN_LABELS[ex] ?? ex}.`, ingredientKey: item.key });
      }
    }
    if (excluded.some((e) => e === "peanut" || e === "tree_nut")) {
      if (item.checkLabel || det.verifyLabel) {
        flags.push({ allergen: "tree_nut", level: "verify_label", reason: `${item.name}: brands vary — check the label for nuts and "may contain" / shared-facility statements.`, ingredientKey: item.key });
      }
      if (det.uncertain.length) {
        flags.push({ allergen: "tree_nut", level: "verify_label", reason: `${item.name}: ${det.uncertain.join(", ")} — confirm with your allergist whether this is safe for your family.`, ingredientKey: item.key });
      }
    }
  }
  return { allowed, flags: dedupe(flags) };
}

function dedupe(flags: AllergenFlag[]): AllergenFlag[] {
  const seen = new Set<string>();
  return flags.filter((f) => {
    const k = `${f.allergen}|${f.level}|${f.reason}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export const LABEL_REMINDER =
  "Always read the ingredient list and allergen statement on every package, every time — recipes change, and 'may contain' warnings are voluntary. Watch for cross-contact at restaurants and bakeries.";
