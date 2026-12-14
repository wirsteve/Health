/**
 * Deterministic natural-language food parser — works with no LLM configured.
 * "I had two slices of pepperoni pizza and a glass of milk" →
 *   [2 × pepperoni pizza slice, 1 × glass of milk]
 * Unmatched phrases are returned so the caller can ask the LLM or the user.
 */
import type { CommonFood, Nutrients } from "../types";
import { COMMON_FOODS, findCommonFood } from "./common-foods";
import { scaleNutrients, roundNutrients } from "../meals/recipes";

export interface ParsedFoodItem {
  phrase: string;
  food: CommonFood;
  quantity: number;
  unit: string;
  multiplier: number; // relative to the food's default portion
  nutrients: Nutrients;
  confidence: "estimate";
  uncertainty: string[];
}

export interface ParseResult {
  items: ParsedFoodItem[];
  unmatched: string[];
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  half: 0.5, "a half": 0.5, "half a": 0.5, "a couple": 2, "a couple of": 2, couple: 2, "a few": 3, few: 3, several: 3, dozen: 12, "a dozen": 12,
  quarter: 0.25, "a quarter": 0.25, "one and a half": 1.5, "1 1/2": 1.5, "two and a half": 2.5,
};

const UNIT_WORDS = [
  "slices", "slice", "glasses", "glass", "cups", "cup", "bowls", "bowl", "plates", "plate", "pieces", "piece", "cans", "can", "bottles", "bottle",
  "ounces", "ounce", "oz", "fl oz", "tablespoons", "tablespoon", "tbsp", "teaspoons", "teaspoon", "tsp", "servings", "serving", "handfuls", "handful",
  "scoops", "scoop", "pints", "pint", "mugs", "mug", "small", "medium", "large", "regular", "sticks", "stick", "strips", "strip", "links", "link", "eggs", "egg",
];
const SINGULAR: Record<string, string> = { slices: "slice", glasses: "glass", cups: "cup", bowls: "bowl", plates: "plate", pieces: "piece", cans: "can", bottles: "bottle", ounces: "oz", ounce: "oz", tablespoons: "tbsp", tablespoon: "tbsp", teaspoons: "tsp", teaspoon: "tsp", servings: "serving", handfuls: "handful", scoops: "scoop", pints: "pint", mugs: "mug", sticks: "stick", strips: "strip", links: "link", eggs: "egg" };

const LEAD_IN = /^(and\s+)?(i\s+)?(just\s+)?(had|ate|drank|grabbed|got|snacked on|for (breakfast|lunch|dinner|a snack)( i (had|ate))?)\s+/i;
const FILLER = /\b(for (breakfast|lunch|dinner|snack)|today|this (morning|afternoon|evening)|tonight|earlier|about|around|roughly|maybe|like)\b/gi;

export function splitPhrases(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/,|;|\band then\b|\bplus\b|\balso\b|\band\b(?! (?:cheese|sour cream|sauce|gravy|butter|jelly|jam|cream|sugar|mustard|chips|fries)\b)/i)
    .filter((s): s is string => typeof s === "string")
    .map((s) => s.replace(LEAD_IN, "").replace(FILLER, "").replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 1);
}

function parseQuantity(phrase: string): { quantity: number; rest: string; explicit: boolean } {
  let p = phrase.toLowerCase().trim();
  const frac = p.match(/^(\d+)\s+(\d+)\/(\d+)\s+/);
  if (frac) return { quantity: Number(frac[1]) + Number(frac[2]) / Number(frac[3]), rest: p.slice(frac[0].length), explicit: true };
  const simpleFrac = p.match(/^(\d+)\/(\d+)\s+/);
  if (simpleFrac) return { quantity: Number(simpleFrac[1]) / Number(simpleFrac[2]), rest: p.slice(simpleFrac[0].length), explicit: true };
  const num = p.match(/^(\d+(?:\.\d+)?)\s*/);
  if (num) return { quantity: Number(num[1]), rest: p.slice(num[0].length), explicit: true };
  const words = Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length);
  for (const w of words) {
    if (p.startsWith(w + " ")) {
      p = p.slice(w.length + 1).replace(/^of\s+/, "");
      return { quantity: NUMBER_WORDS[w]!, rest: p, explicit: w !== "a" && w !== "an" };
    }
  }
  return { quantity: 1, rest: p, explicit: false };
}

function parseUnit(rest: string): { unit: string | null; rest: string } {
  const r = rest.trim();
  for (const u of [...UNIT_WORDS].sort((a, b) => b.length - a.length)) {
    if (r.startsWith(u + " ")) {
      const after = r.slice(u.length + 1).replace(/^of\s+/, "");
      // Units like "eggs" are also foods: keep them in the food phrase.
      if (u === "egg" || u === "eggs") return { unit: null, rest: r };
      return { unit: SINGULAR[u] ?? u, rest: after };
    }
  }
  return { unit: null, rest: r };
}

export function parseFoodText(text: string, foods: CommonFood[] = COMMON_FOODS): ParseResult {
  const items: ParsedFoodItem[] = [];
  const unmatched: string[] = [];
  for (const phrase of splitPhrases(text)) {
    const q = parseQuantity(phrase);
    const u = parseUnit(q.rest);
    // Size words act as variants: "large fries" should match the "large fries" entry.
    const sized = u.unit && ["small", "medium", "large", "regular"].includes(u.unit) ? `${u.unit} ${u.rest}` : u.rest;
    const food = findCommonFood(sized) ?? findCommonFood(u.rest) ?? (foods !== COMMON_FOODS ? foods.find((f) => f.aliases.some((a) => sized.includes(a))) : undefined);
    if (!food) {
      unmatched.push(phrase);
      continue;
    }
    const uncertainty: string[] = [];
    let unit = u.unit && !["small", "medium", "large", "regular"].includes(u.unit) ? u.unit : food.portion.unit;
    let mult = 1;
    const um = food.unitMultipliers[unit];
    if (um !== undefined) mult = um;
    else if (unit !== food.portion.unit) {
      uncertainty.push(`Couldn't size "${u.unit}" for ${food.name}; assumed a standard portion (${food.portion.description}).`);
      unit = food.portion.unit;
    }
    if (!q.explicit && !u.unit) uncertainty.push(`Portion not specified — assumed ${food.portion.description}.`);
    if (food.portionUncertain) uncertainty.push(`${food.name} portions vary a lot (restaurant vs homemade). Adjust if yours was bigger or smaller.`);
    const multiplier = q.quantity * mult;
    items.push({ phrase, food, quantity: q.quantity, unit, multiplier, nutrients: roundNutrients(scaleNutrients(food.nutrients, multiplier)), confidence: "estimate", uncertainty });
  }
  return { items, unmatched };
}
