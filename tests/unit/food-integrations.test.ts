import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { lookupBarcode } from "@/integrations/openfoodfacts";
import { searchFoods, getFood } from "@/integrations/usda";
import {
  importRecipeFromUrl,
  parseRecipeHtml,
  parseRecipeText,
  parseIsoDurationMinutes,
  parseYield,
  matchIngredientKey,
  isBlockedAddress,
  type ResolveHost,
} from "@/integrations/recipe-import";
import type { FetchLike } from "@/integrations/types";
import { INGREDIENTS } from "@/core/meals/ingredients";

const FIX = path.resolve(import.meta.dirname, "../fixtures");
const fixture = (p: string) => readFileSync(path.join(FIX, p), "utf8");

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fn: FetchLike = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  return { fn, calls };
}

// ---------------------------------------------------------------------------
// Open Food Facts
// ---------------------------------------------------------------------------
describe("Open Food Facts lookupBarcode", () => {
  const UA = "SteveCoach/0.1 (test@example.com)";

  it("prefers per-serving nutriments and maps allergens + traces", async () => {
    const { fn, calls } = mockFetch(() => jsonResponse(fixture("off/product-serving.json")));
    const food = await lookupBarcode("0012345678905", { fetchImpl: fn, userAgent: UA });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      "https://world.openfoodfacts.org/api/v2/product/0012345678905.json?fields=code,product_name,brands,serving_size,serving_quantity,nutriments,allergens_tags,traces_tags,ingredients_text,nutrition_data_per",
    );
    expect((calls[0]!.init?.headers as Record<string, string>)["User-Agent"]).toBe(UA);
    expect(food).not.toBeNull();
    expect(food!).toMatchObject({
      name: "Crunchy Oat Granola Bar",
      brand: "Sample Mills",
      barcode: "0012345678905",
      source: "off",
      confidence: "label",
      servingDesc: "1 bar (40 g)",
      servingGrams: 40,
      kcal: 190,
      proteinG: 3,
      carbsG: 29,
      fatG: 7,
      fiberG: 2,
      satFatG: 1,
      sodiumMg: 160,
      sugarG: 12,
      addedSugarG: 11,
      missing: [],
    });
    expect(food!.per100g).toMatchObject({ kcal: 475, sodiumMg: 400 });
    // gluten + wheat (ingredients mention wheat flour), soy
    expect(food!.allergens.sort()).toEqual(["gluten", "soy", "wheat"]);
    expect(food!.allergenTraces.sort()).toEqual(["milk", "peanut", "tree_nut"]);
  });

  it("falls back to per-100g, converts kJ, and lists missing fields instead of zeros", async () => {
    const { fn } = mockFetch(() => jsonResponse(fixture("off/product-100g.json")));
    const food = await lookupBarcode("3017620422003", { fetchImpl: fn, userAgent: UA });
    expect(food!.servingDesc).toBe("100 g");
    expect(food!.servingGrams).toBe(100);
    expect(food!.kcal).toBe(Math.round(247 / 4.184)); // 59
    expect(food!.proteinG).toBe(10.3);
    expect(food!.sodiumMg).toBe(36); // salt 0.09 g / 2.5 * 1000
    expect(food!.fiberG).toBeNull();
    expect(food!.sugarG).toBeNull();
    expect(food!.missing.sort()).toEqual(["addedSugarG", "fiberG", "satFatG", "sugarG"]);
    expect(food!.allergens).toEqual(["milk"]);
    expect(food!.allergenTraces).toEqual([]);
  });

  it("computes serving values from serving_quantity when only per-100g data exist", async () => {
    const body = {
      status: 1,
      product: { code: "12345678", product_name: "Crackers", serving_size: "30 g", serving_quantity: "30", nutriments: { "energy-kcal_100g": 400, proteins_100g: 10, carbohydrates_100g: 70, fat_100g: 10 } },
    };
    const { fn } = mockFetch(() => jsonResponse(body));
    const food = await lookupBarcode("12345678", { fetchImpl: fn, userAgent: UA });
    expect(food).toMatchObject({ kcal: 120, proteinG: 3, carbsG: 21, fatG: 3, servingDesc: "30 g", servingGrams: 30 });
  });

  it("marks required macros as missing when absent", async () => {
    const { fn } = mockFetch(() => jsonResponse({ status: 1, product: { code: "12345670", product_name: "Mystery", nutriments: {} } }));
    const food = await lookupBarcode("12345670", { fetchImpl: fn, userAgent: UA });
    expect(food!.missing).toEqual(expect.arrayContaining(["kcal", "proteinG", "carbsG", "fatG"]));
    expect(food!.per100g).toBeNull();
  });

  it("returns null for 404 and status 0", async () => {
    const notFound = mockFetch(() => new Response("not found", { status: 404 }));
    expect(await lookupBarcode("00000000", { fetchImpl: notFound.fn, userAgent: UA })).toBeNull();
    const status0 = mockFetch(() => jsonResponse(fixture("off/not-found.json")));
    expect(await lookupBarcode("00000000", { fetchImpl: status0.fn, userAgent: UA })).toBeNull();
  });

  it("validates barcodes and surfaces rate limiting", async () => {
    const { fn, calls } = mockFetch(() => new Response("", { status: 429 }));
    await expect(lookupBarcode("12ab", { fetchImpl: fn, userAgent: UA })).rejects.toThrow(/Invalid barcode/);
    await expect(lookupBarcode("1234567", { fetchImpl: fn, userAgent: UA })).rejects.toThrow(/Invalid barcode/);
    expect(calls).toHaveLength(0);
    await expect(lookupBarcode("12345678", { fetchImpl: fn, userAgent: UA })).rejects.toThrow("rate_limited");
  });
});

// ---------------------------------------------------------------------------
// USDA FoodData Central
// ---------------------------------------------------------------------------
describe("USDA FoodData Central", () => {
  const apiKey = "SECRET-KEY-123";

  it("searches and maps SR Legacy + Branded (no label) results per 100 g", async () => {
    const { fn, calls } = mockFetch(() => jsonResponse(fixture("usda/search.json")));
    const foods = await searchFoods("chicken breast", { apiKey, fetchImpl: fn, pageSize: 5, dataTypes: ["SR Legacy", "Branded"] });
    expect(calls[0]!.url).toMatch(/^https:\/\/api\.nal\.usda\.gov\/fdc\/v1\/foods\/search\?api_key=SECRET-KEY-123$/);
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ query: "chicken breast", pageSize: 5, pageNumber: 1, dataType: ["SR Legacy", "Branded"] });
    expect(foods).toHaveLength(2);
    const [chicken, tortilla] = foods as [(typeof foods)[0], (typeof foods)[0]];
    expect(chicken).toMatchObject({
      source: "usda",
      sourceId: "171077",
      confidence: "database",
      servingDesc: "100 g",
      servingGrams: 100,
      kcal: 120,
      proteinG: 22.5,
      fatG: 2.62,
      carbsG: 0,
      sodiumMg: 45,
      satFatG: 0.56,
      fiberG: null,
      brand: null,
      barcode: null,
    });
    expect(chicken.missing.sort()).toEqual(["addedSugarG", "fiberG", "sugarG"]);
    expect(tortilla).toMatchObject({ name: "Whole Wheat Tortillas", brand: "SAMPLE", barcode: "012345000111", kcal: 289, sugarG: 2.22, confidence: "database" });
    expect(tortilla.allergens).toEqual(expect.arrayContaining(["wheat", "gluten"]));
    expect(tortilla.allergenTraces).toEqual(["soy"]);
  });

  it("maps Branded detail label nutrients per serving", async () => {
    const { fn, calls } = mockFetch(() => jsonResponse(fixture("usda/branded-detail.json")));
    const food = await getFood(2345678, { apiKey, fetchImpl: fn });
    expect(calls[0]!.url).toBe("https://api.nal.usda.gov/fdc/v1/food/2345678?api_key=SECRET-KEY-123");
    expect(food).toMatchObject({
      confidence: "label",
      servingDesc: "1 tortilla (45 g)",
      servingGrams: 45,
      kcal: 130,
      proteinG: 4,
      carbsG: 22,
      fatG: 3,
      satFatG: 0.5,
      fiberG: 4,
      sugarG: 1,
      sodiumMg: 280,
      addedSugarG: null,
      barcode: "012345000111",
    });
    expect(food!.missing).toEqual(["addedSugarG"]);
    expect(food!.per100g).toMatchObject({ kcal: 289, proteinG: 8.89, sodiumMg: 622 });
  });

  it("maps Foundation detail per 100 g with energy and sugar fallbacks", async () => {
    const { fn } = mockFetch(() => jsonResponse(fixture("usda/foundation-detail.json")));
    const food = await getFood("2346404", { apiKey, fetchImpl: fn });
    expect(food).toMatchObject({ name: "Broccoli, raw", confidence: "database", servingDesc: "100 g", kcal: 31, sugarG: 1.4, fiberG: 2.4, satFatG: null });
  });

  it("returns null on 404 and never leaks the API key in errors", async () => {
    const nf = mockFetch(() => new Response("", { status: 404 }));
    expect(await getFood(1, { apiKey, fetchImpl: nf.fn })).toBeNull();

    const boom = mockFetch((url) => {
      throw new TypeError(`fetch failed for ${url}`);
    });
    const err1 = await searchFoods("x", { apiKey, fetchImpl: boom.fn }).catch((e: Error) => e);
    expect(err1).toBeInstanceOf(Error);
    expect((err1 as Error).message).not.toContain(apiKey);
    expect((err1 as Error).message).toContain("api_key=***");

    const html = mockFetch(() => new Response("<html>OVER_RATE_LIMIT</html>", { status: 200 }));
    const err2 = await getFood(5, { apiKey, fetchImpl: html.fn }).catch((e: Error) => e);
    expect((err2 as Error).message).toMatch(/non-JSON/);
    expect((err2 as Error).message).not.toContain(apiKey);

    const server = mockFetch(() => new Response("oops", { status: 500 }));
    const err3 = await getFood(5, { apiKey, fetchImpl: server.fn }).catch((e: Error) => e);
    expect((err3 as Error).message).not.toContain(apiKey);

    const limited = mockFetch(() => new Response("", { status: 429 }));
    await expect(searchFoods("x", { apiKey, fetchImpl: limited.fn })).rejects.toThrow("rate_limited");
  });
});

// ---------------------------------------------------------------------------
// Recipe import
// ---------------------------------------------------------------------------
const publicDns: ResolveHost = async (host) => {
  const table: Record<string, string[]> = {
    "recipes.example.com": ["93.184.216.34"],
    "cdn.example.com": ["93.184.216.35"],
    "evil.example.com": ["192.168.1.1"],
    "mixed.example.com": ["93.184.216.34", "10.1.2.3"],
    "v6.example.com": ["2606:2800:220:1:248:1893:25c8:1946"],
  };
  const addrs = table[host];
  if (!addrs) throw new Error("ENOTFOUND");
  return addrs.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
};

describe("recipe JSON-LD parsing", () => {
  it("finds a Recipe in @graph and maps all fields", () => {
    const r = parseRecipeHtml(fixture("recipes/graph-recipe.html"), "https://recipes.example.com/sheet-pan");
    expect(r.title).toBe("Sheet Pan Chicken & Veggies");
    expect(r.description).toBe("An easy weeknight dinner with chicken breasts, broccoli & bell peppers.");
    expect(r.servings).toBe(4);
    expect(r.prepMin).toBe(15);
    expect(r.cookMin).toBe(65);
    expect(r.imageUrl).toBe("https://recipes.example.com/images/sheet-pan.jpg");
    expect(r.steps).toEqual([
      "Heat oven to 425°F.",
      "Toss the chicken and vegetables with oil.",
      "Bake 20–25 minutes, until chicken reaches 165°F.",
    ]);
    expect(r.declaredNutrition).toEqual({ kcal: 350, proteinG: 25, carbsG: 12, fatG: 9, fiberG: 4, satFatG: 2, sodiumMg: 500, sugarG: 5 });
    expect(r.ingredientLines).toHaveLength(7);

    const chicken = r.ingredients[0]!;
    expect(chicken).toMatchObject({ qty: 2, unit: "lb", name: "boneless skinless chicken breasts" });
    expect(INGREDIENTS[chicken.ingredientKey!]).toBeDefined();
    expect(chicken.ingredientKey).toBe("chicken_breast_raw");
    expect(r.ingredients[1]).toMatchObject({ qty: 3, unit: "cup", ingredientKey: "broccoli" });
    expect(r.ingredients[2]).toMatchObject({ qty: 1, name: "red bell pepper", ingredientKey: "bell_pepper" });
    expect(r.ingredients[3]).toMatchObject({ qty: 2, unit: "tbsp", ingredientKey: "olive_oil" });
    expect(r.ingredients[4]).toMatchObject({ qty: 1, unit: "tsp", ingredientKey: "garlic_powder" });
    expect(r.ingredients[5]).toMatchObject({ qty: 0.5, unit: "tsp", ingredientKey: "salt" });
    expect(r.ingredients[6]!.ingredientKey).toBeNull(); // dragonfruit: unsure -> null
  });

  it("handles top-level arrays, string yields, totalTime only, and string instructions", () => {
    const r = parseRecipeHtml(fixture("recipes/array-recipe.html"), "https://recipes.example.com/chili");
    expect(r.title).toBe("Turkey Chili");
    expect(r.servings).toBe(6);
    expect(r.cookMin).toBe(45);
    expect(r.prepMin).toBeNull();
    expect(r.steps).toEqual(["Brown the turkey.", "Add onion and beans.", "Simmer 30 minutes."]);
    expect(r.imageUrl).toBe("https://cdn.example.com/chili.jpg");
    expect(r.declaredNutrition).toBeNull();
    expect(r.ingredients.map((i) => i.ingredientKey)).toEqual(["ground_turkey_93", "black_beans_canned", "onion"]);
    expect(r.ingredients[1]).toMatchObject({ qty: 1, unit: "can", name: "black beans" });
  });

  it("throws a helpful error when there is no Recipe JSON-LD", () => {
    expect(() => parseRecipeHtml(fixture("recipes/no-recipe.html"), "https://x.example")).toThrow(
      "This page doesn't include structured recipe data; paste the recipe text instead",
    );
  });

  it("parses ISO durations and yields", () => {
    expect(parseIsoDurationMinutes("PT1H15M")).toBe(75);
    expect(parseIsoDurationMinutes("PT90M")).toBe(90);
    expect(parseIsoDurationMinutes("P0DT0H45M")).toBe(45);
    expect(parseIsoDurationMinutes("PT30S")).toBe(1);
    expect(parseIsoDurationMinutes("30 minutes")).toBeNull();
    expect(parseYield(4)).toBe(4);
    expect(parseYield("4 servings")).toBe(4);
    expect(parseYield(["4", "4 servings"])).toBe(4);
    expect(parseYield("Makes about 12 muffins")).toBe(12);
    expect(parseYield("a lot")).toBeNull();
  });

  it("maps ingredient names conservatively", () => {
    expect(matchIngredientKey("boneless skinless chicken thighs")).toBe("chicken_thigh_raw");
    expect(matchIngredientKey("plain greek yogurt")).toBe("greek_yogurt_nonfat");
    expect(matchIngredientKey("all-purpose flour")).toBe("flour_ap");
    expect(matchIngredientKey("eggs")).toBe("egg");
    expect(matchIngredientKey("lamb chops")).toBeNull();
    expect(matchIngredientKey("peanut butter")).toBeNull();
  });
});

describe("recipe URL import SSRF protection", () => {
  const html = fixture("recipes/graph-recipe.html");
  const okFetch = () => mockFetch(() => new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }));

  it.each([
    "http://127.0.0.1/recipe",
    "http://10.0.0.5/",
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::ffff:127.0.0.1]/",
    "http://[fd00::1]/",
    "http://[fe80::1]/",
    "http://100.64.0.1/",
    "http://0.0.0.0/",
    "http://2130706433/",
    "http://localhost/",
    "http://evil.example.com/recipe",
    "http://mixed.example.com/recipe",
    "file:///etc/passwd",
    "ftp://recipes.example.com/recipe",
    "http://user:pass@recipes.example.com/",
    "http://recipes.example.com:8080/",
  ])("rejects %s without fetching", async (url) => {
    const { fn, calls } = okFetch();
    await expect(importRecipeFromUrl(url, { fetchImpl: fn, resolveHost: publicDns })).rejects.toThrow(/not allowed|Only/);
    expect(calls).toHaveLength(0);
  });

  it("classifies addresses", () => {
    for (const a of ["172.16.0.1", "172.31.255.255", "192.168.0.1", "224.0.0.1", "255.255.255.255", "::", "ff02::1", "fc00::1", "::ffff:10.0.0.1", "64:ff9b::a00:1"]) {
      expect(isBlockedAddress(a), a).toBe(true);
    }
    for (const a of ["93.184.216.34", "172.32.0.1", "8.8.8.8", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) {
      expect(isBlockedAddress(a), a).toBe(false);
    }
  });

  it("imports from a public host (IPv4 or IPv6 DNS)", async () => {
    const { fn, calls } = okFetch();
    const r = await importRecipeFromUrl("https://recipes.example.com/sheet-pan", { fetchImpl: fn, resolveHost: publicDns });
    expect(r.title).toBe("Sheet Pan Chicken & Veggies");
    expect(r.sourceUrl).toBe("https://recipes.example.com/sheet-pan");
    expect(calls[0]!.init?.redirect).toBe("manual");
    const v6 = okFetch();
    await expect(importRecipeFromUrl("https://v6.example.com/r", { fetchImpl: v6.fn, resolveHost: publicDns })).resolves.toBeTruthy();
  });

  it("validates each redirect hop and caps redirects", async () => {
    const toMetadata = mockFetch(() => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } }));
    await expect(importRecipeFromUrl("https://recipes.example.com/r", { fetchImpl: toMetadata.fn, resolveHost: publicDns })).rejects.toThrow(/not allowed/);
    expect(toMetadata.calls).toHaveLength(1);

    const good = mockFetch((url) =>
      url.endsWith("/old")
        ? new Response(null, { status: 301, headers: { location: "/new" } })
        : new Response(html, { status: 200, headers: { "content-type": "text/html" } }),
    );
    const r = await importRecipeFromUrl("https://recipes.example.com/old", { fetchImpl: good.fn, resolveHost: publicDns });
    expect(r.sourceUrl).toBe("https://recipes.example.com/new");

    const loop = mockFetch(() => new Response(null, { status: 302, headers: { location: "/again" } }));
    await expect(importRecipeFromUrl("https://recipes.example.com/loop", { fetchImpl: loop.fn, resolveHost: publicDns })).rejects.toThrow(/Too many redirects/);
    expect(loop.calls).toHaveLength(4); // original + 3 redirects
  });

  it("aborts bodies over 2 MB (streamed and declared)", async () => {
    const chunk = new Uint8Array(64 * 1024).fill(0x61);
    let pulled = 0;
    const streamed = mockFetch(
      () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              pulled += 1;
              if (pulled > 100) controller.close();
              else controller.enqueue(chunk);
            },
          }),
          { status: 200, headers: { "content-type": "text/html" } },
        ),
    );
    await expect(importRecipeFromUrl("https://recipes.example.com/big", { fetchImpl: streamed.fn, resolveHost: publicDns })).rejects.toThrow(/too large/);
    expect(pulled).toBeLessThan(40);

    const declared = mockFetch(() => new Response("x", { status: 200, headers: { "content-type": "text/html", "content-length": String(5 * 1024 * 1024) } }));
    await expect(importRecipeFromUrl("https://recipes.example.com/big2", { fetchImpl: declared.fn, resolveHost: publicDns })).rejects.toThrow(/too large/);
  });

  it("times out slow responses", async () => {
    const slow: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    await expect(importRecipeFromUrl("https://recipes.example.com/slow", { fetchImpl: slow, resolveHost: publicDns, timeoutMs: 50 })).rejects.toThrow(/too long/);
  });

  it("rejects non-HTML content and HTTP errors", async () => {
    const pdf = mockFetch(() => new Response("%PDF", { status: 200, headers: { "content-type": "application/pdf" } }));
    await expect(importRecipeFromUrl("https://recipes.example.com/a.pdf", { fetchImpl: pdf.fn, resolveHost: publicDns })).rejects.toThrow(/isn't a web page/);
    const e500 = mockFetch(() => new Response("", { status: 500 }));
    await expect(importRecipeFromUrl("https://recipes.example.com/x", { fetchImpl: e500.fn, resolveHost: publicDns })).rejects.toThrow(/HTTP 500/);
  });
});

describe("plain-text recipe parsing", () => {
  it("uses section headers, servings and times", () => {
    const r = parseRecipeText(fixture("recipes/pasted.txt"));
    expect(r.title).toBe("Lemon Garlic Salmon");
    expect(r.description).toBe("A quick bright dinner.");
    expect(r.servings).toBe(4);
    expect(r.prepMin).toBe(10);
    expect(r.cookMin).toBe(15);
    expect(r.ingredientLines).toEqual(["4 salmon fillets (6 oz each)", "2 tbsp olive oil", "3 cloves garlic, minced", "1 lemon, juiced"]);
    expect(r.ingredients.map((i) => i.ingredientKey)).toEqual(["salmon_fillet_raw", "olive_oil", "garlic", "lemon"]);
    expect(r.ingredients[2]).toMatchObject({ qty: 3, unit: "clove" });
    expect(r.steps).toHaveLength(3);
    expect(r.steps[0]).toBe("Heat the oven to 400°F.");
    expect(r.sourceUrl).toBe("");
  });

  it("falls back to heuristics without headers", () => {
    const r = parseRecipeText(fixture("recipes/pasted-noheaders.txt"));
    expect(r.title).toBe("Quick Oatmeal");
    expect(r.ingredientLines).toEqual(["1 cup rolled oats", "2 cups milk", "1 banana, sliced"]);
    expect(r.ingredients.map((i) => i.ingredientKey)).toEqual(["rolled_oats", "milk_1pct", "banana"]);
    expect(r.steps).toEqual(["Bring the milk to a simmer.", "Stir in the oats and cook 5 minutes.", "Top with banana."]);
    expect(r.servings).toBeNull();
  });
});

vi.setConfig({ testTimeout: 10_000 });
